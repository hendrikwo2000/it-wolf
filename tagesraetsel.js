/*
  Raetsel des Tages, Serie und Spielstaende - ohne Oberflaeche, im Browser
  (Tagesraetsel) und in Node nutzbar. Braucht sudoku-logik.js und
  sudoku-vorrat.js.

  Alles folgt aus dem Datum (deutsche Zeit): kein Server, trotzdem haben alle
  dasselbe Raetsel. Tage sind Texte "JJJJ-MM-TT".

  Regel fuer spaetere Raetselarten: Vergangene Tage duerfen sich nie aendern.
  Neue Arten deshalb nur als neuen PLAN-Eintrag mit einem Datum in der Zukunft
  anhaengen und den Vorrat nicht neu erzeugen. Ein Test haelt einen Tag fest.
*/
(function () {
    "use strict";

    const imNode = typeof module !== "undefined" && module.exports;
    const L = imNode ? require("./sudoku-logik.js") : globalThis.SudokuLogik;
    const VORRAT = imNode ? require("./sudoku-vorrat.js") : globalThis.SUDOKU_VORRAT;

    const PLAN = [{ ab: "2026-12-31", arten: ["sudoku"] }];
    // Sonntag zuerst, wie getUTCDay()
    const WOCHE = ["schwer", "leicht", "leicht", "mittel", "mittel", "mittel", "schwer"];
    const STUFEN = { leicht: "Leicht", mittel: "Mittel", schwer: "Schwer" };
    const ARTEN = { sudoku: "Sudoku" };

    // ---------------------------------------------------------------
    // Tage. Gerechnet wird in UTC, damit die Zeitumstellung nicht stoert.

    const nummer = function (tag) { return Math.round(Date.parse(tag + "T00:00:00Z") / 86400000); };
    const ausNummer = function (n) { return new Date(n * 86400000).toISOString().slice(0, 10); };
    function plusTage(tag, n) { return ausNummer(nummer(tag) + n); }

    function heute(jetzt) {
        const t = {};
        new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" })
            .formatToParts(jetzt || new Date()).forEach(function (p) { t[p.type] = p.value; });
        return t.year + "-" + t.month + "-" + t.day;
    }

    const istTag = function (text) {
        return typeof text === "string" && /^\d{4}-\d\d-\d\d$/.test(text)
            && !isNaN(nummer(text)) && ausNummer(nummer(text)) === text;
    };

    function gueltigerTag(text, heuteTag) {
        return istTag(text) && text >= PLAN[0].ab && text <= heuteTag ? text : heuteTag;
    }

    function fuerTag(tag) {
        const n = nummer(tag);
        const plan = PLAN.filter(function (p) { return p.ab <= tag; }).pop() || PLAN[0];
        const art = plan.arten[n % plan.arten.length];
        const stufe = WOCHE[new Date(n * 86400000).getUTCDay()];
        const liste = VORRAT[stufe];
        // 37 ist teilerfremd zu 200: erst nach 200 Tagen kommt dasselbe
        // Grundraetsel wieder, und dann anders umgewandelt.
        const r = liste[(n * 37) % liste.length];
        const w = L.wandle({ stand: r[0], loesung: r[1] }, L.zufallAus("tag-" + tag));
        return { art: art, stufe: stufe, stand: w.stand, loesung: w.loesung };
    }

    function frei(stufe) {
        const r = VORRAT[stufe][Math.floor(Math.random() * VORRAT[stufe].length)];
        const w = L.wandle({ stand: r[0], loesung: r[1] }, Math.random);
        return { art: "sudoku", stufe: stufe, stand: w.stand, loesung: w.loesung };
    }

    // ---------------------------------------------------------------
    // Serie = {laengste, tage: {tag: {sekunden, tipps}}}. Die Laenge wird aus
    // den Tagen gezaehlt - so ist egal, in welcher Reihenfolge oder in welchem
    // Tab geloest wurde.

    function laengeBis(tage, tag) {
        let n = 0;
        while (tage[tag]) { n++; tag = plusTage(tag, -1); }
        return n;
    }

    // Zaehlt nur, wer am Tag selbst begonnen hat und spaetestens am Tag
    // danach fertig ist (ueber Mitternacht hinweg).
    function serieNachLoesen(serie, tag, begonnenAm, heuteTag, ergebnis) {
        serie = serie || { laengste: 0, tage: {} };
        if (begonnenAm !== tag || heuteTag > plusTage(tag, 1) || serie.tage[tag]) return serie;
        const tage = Object.assign({}, serie.tage);
        tage[tag] = { sekunden: ergebnis.sekunden, tipps: ergebnis.tipps };
        let ende = tag;
        while (tage[plusTage(ende, 1)]) ende = plusTage(ende, 1);
        return { laengste: Math.max(serie.laengste, laengeBis(tage, ende)), tage: tage };
    }

    function serieAnzeige(serie, heuteTag) {
        if (!serie) return 0;
        return laengeBis(serie.tage, heuteTag) || laengeBis(serie.tage, plusTage(heuteTag, -1));
    }

    // ---------------------------------------------------------------
    // Spielstaende: lesen heisst pruefen. Was nicht passt, gilt als nicht da.

    function parse(text) {
        try {
            const x = JSON.parse(text);
            return x && typeof x === "object" && !Array.isArray(x) ? x : null;
        } catch (e) { return null; }
    }

    const zahlOk = function (n) { return Number.isInteger(n) && n >= 0; };
    const masken = function (a) { return Array.isArray(a) && a.length === 81 && a.every(function (m) { return zahlOk(m) && m < 512; }); };

    function standOk(s) {
        return !!s && typeof s === "object" && !!STUFEN[s.stufe]
            && /^\d{81}$/.test(s.stand) && /^[1-9]{81}$/.test(s.loesung) && /^\d{81}$/.test(s.eintraege)
            && masken(s.notizen) && masken(s.gestrichen) && zahlOk(s.sekunden) && zahlOk(s.tipps)
            && (s.tag === null || istTag(s.tag)) && istTag(s.begonnenAm) && typeof s.fertig === "boolean";
    }

    function neuerStand(raetsel, tag, heuteTag) {
        const leer = new Array(81).fill(0);
        return {
            tag: tag, stufe: raetsel.stufe, stand: raetsel.stand, loesung: raetsel.loesung,
            eintraege: raetsel.stand, notizen: leer.slice(), gestrichen: leer.slice(),
            sekunden: 0, tipps: 0, begonnenAm: heuteTag, fertig: false,
        };
    }

    function liesStand(text) {
        const s = parse(text);
        return standOk(s) ? s : null;
    }

    function liesTage(text) {
        const x = parse(text) || {}, raus = {};
        Object.keys(x).forEach(function (t) { if (istTag(t) && standOk(x[t])) raus[t] = x[t]; });
        return raus;
    }

    function liesSerie(text) {
        const x = parse(text), raus = { laengste: 0, tage: {} };
        if (!x || !x.tage || typeof x.tage !== "object") return raus;
        Object.keys(x.tage).forEach(function (t) {
            const e = x.tage[t];
            if (istTag(t) && e && zahlOk(e.sekunden) && zahlOk(e.tipps)) raus.tage[t] = e;
        });
        if (zahlOk(x.laengste)) raus.laengste = x.laengste;
        return raus;
    }

    // ---------------------------------------------------------------
    // Texte

    function zeitText(sekunden) {
        const zwei = function (n) { return String(n).padStart(2, "0"); };
        const h = Math.floor(sekunden / 3600), m = Math.floor(sekunden / 60) % 60, s = sekunden % 60;
        return (h ? h + ":" + zwei(m) : m) + ":" + zwei(s);
    }
    function tippText(n) { return n === 0 ? "ohne Tipp" : "mit " + n + (n === 1 ? " Tipp" : " Tipps"); }
    function kurzesDatum(tag) { return tag.slice(8) + "." + tag.slice(5, 7) + "."; }
    function serienText(n) { return n ? n + (n === 1 ? " Tag" : " Tage") + " in Folge" : ""; }
    function teilenText(tag, stufe, sekunden, tipps) {
        return "Sudoku vom " + kurzesDatum(tag) + " (" + STUFEN[stufe] + ") in " + zeitText(sekunden) + ", " + tippText(tipps);
    }

    // Teilen-Menue am Handy, sonst Zwischenablage. meldung(text) zeigt an, was
    // passiert ist; wer das Menue schliesst, bekommt keine Meldung.
    function teile(tag, stufe, sekunden, tipps, meldung) {
        const text = teilenText(tag, stufe, sekunden, tipps);
        const link = location.origin + "/sudoku?tag=" + tag;
        const kopiere = function () {
            const fehler = function () { meldung(text + " " + link); };
            if (!navigator.clipboard) { fehler(); return; }
            navigator.clipboard.writeText(text + "\n" + link).then(function () { meldung("Kopiert"); }, fehler);
        };
        if (navigator.share && matchMedia("(pointer: coarse)").matches) {
            navigator.share({ text: text, url: link }).catch(function (e) { if (e.name !== "AbortError") kopiere(); });
        } else kopiere();
    }

    const Tagesraetsel = {
        STUFEN: STUFEN, ARTEN: ARTEN, heute: heute, plusTage: plusTage, gueltigerTag: gueltigerTag, fuerTag: fuerTag, frei: frei,
        serieNachLoesen: serieNachLoesen, serieAnzeige: serieAnzeige, neuerStand: neuerStand,
        liesStand: liesStand, liesTage: liesTage, liesSerie: liesSerie,
        zeitText: zeitText, tippText: tippText, kurzesDatum: kurzesDatum, serienText: serienText, teilenText: teilenText, teile: teile,
    };
    globalThis.Tagesraetsel = Tagesraetsel;
    if (imNode) module.exports = Tagesraetsel;
})();
