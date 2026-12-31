/*
  Raetsel des Tages, Serie und Spielstaende - ohne Oberflaeche, im Browser
  (Tagesraetsel) und in Node nutzbar. Braucht zufall.js und je Raetselart
  deren Logik und Vorrat - aber nur fuer die Arten, die eine Seite zeigt.

  Alles folgt aus dem Datum (deutsche Zeit): kein Server, trotzdem haben alle
  dasselbe Raetsel. Tage sind Texte "JJJJ-MM-TT".

  Regel fuer spaetere Raetselarten: Vergangene Tage duerfen sich nie aendern.
  Neue Arten deshalb nur als neuen PLAN-Eintrag mit einem Datum in der Zukunft
  anhaengen und den Vorrat nicht neu erzeugen. Ein Test haelt einen Tag fest.
*/
(function () {
    "use strict";

    const imNode = typeof module !== "undefined" && module.exports;
    const Z = imNode ? require("./zufall.js") : globalThis.Zufall;
    const hole = function (datei, name) { return imNode ? require("./" + datei) : globalThis[name]; };

    const zahlOk = function (n) { return Number.isInteger(n) && n >= 0; };
    const masken = function (a) { return Array.isArray(a) && a.length === 81 && a.every(function (m) { return zahlOk(m) && m < 512; }); };

    // Eine neue Raetselart braucht hier einen Eintrag und unten im PLAN ein
    // Startdatum. Ihre Seite heisst wie der Schluessel (binaer.html), ihre
    // Spielstaende liegen in "<art>-frei" und "<art>-tag".
    const ARTEN = {
        sudoku: {
            name: "Sudoku",
            logik: function () { return hole("sudoku-logik.js", "SudokuLogik"); },
            vorrat: function () { return hole("sudoku-vorrat.js", "SUDOKU_VORRAT"); },
            leer: "0",
            zusatz: function () { return { notizen: new Array(81).fill(0), gestrichen: new Array(81).fill(0) }; },
            ok: function (s) {
                return /^\d{81}$/.test(s.stand) && /^[1-9]{81}$/.test(s.loesung) && /^\d{81}$/.test(s.eintraege)
                    && masken(s.notizen) && masken(s.gestrichen);
            },
        },
        binaer: {
            name: "Binär",
            logik: function () { return hole("binaer-logik.js", "BinaerLogik"); },
            vorrat: function () { return hole("binaer-vorrat.js", "BINAER_VORRAT"); },
            leer: ".",
            zusatz: function () { return {}; },
            ok: function (s) {
                const n = { leicht: 36, mittel: 64, schwer: 100 }[s.stufe];
                return [s.stand, s.loesung, s.eintraege].every(function (t) { return typeof t === "string" && t.length === n && /^[01.]+$/.test(t); })
                    && !s.loesung.includes(".");
            },
        },
        gatter: {
            name: "Gatter",
            logik: function () { return hole("gatter-logik.js", "GatterLogik"); },
            vorrat: function () { return hole("gatter-vorrat.js", "GATTER_VORRAT"); },
            leer: ".",
            zusatz: function (r) {
                return { plan: r.plan, notizen: new Array(r.stand.length).fill(0), gestrichen: new Array(r.stand.length).fill(0) };
            },
            ok: function (s) {
                const n = { leicht: 3, mittel: 5, schwer: 6 }[s.stufe], p = s.plan;
                const liste = function (a, laenge, max) { return Array.isArray(a) && a.length === laenge && a.every(function (x) { return zahlOk(x) && x < max; }); };
                return [s.stand, s.loesung, s.eintraege].every(function (t) { return typeof t === "string" && t.length === n && /^[1-5.]+$/.test(t); })
                    && !s.loesung.includes(".") && liste(s.notizen, n, 32) && liste(s.gestrichen, n, 32)
                    && !!p && zahlOk(p.ein) && zahlOk(p.arten) && Array.isArray(p.spalten) && Array.isArray(p.sicht)
                    && Array.isArray(p.g) && p.g.length === n && p.g.every(function (e, i) { return liste(e, 2, p.ein + i); })
                    && Array.isArray(p.mess) && p.mess.length > 0 && p.mess.every(function (m) {
                        return Array.isArray(m) && String(m[0]).length === p.ein && String(m[1]).length === p.sicht.length;
                    });
            },
        },
    };

    // Nonogramme haben nur 30 Motive je Stufe. Am Tag kommen sie der Reihe nach
    // dran, erst nach allen anderen ein zweites Mal. Diese Zahl nicht aendern,
    // auch wenn Motive dazukommen: sonst aendern sich vergangene Tage.
    const MOTIVE_AM_TAG = 30;
    const MOTIVE_AB = "2027-01-05";
    ARTEN.nonogramm = {
        name: "Nonogramm",
        wenige: true,
        logik: function () { return hole("nonogramm-logik.js", "NonogrammLogik"); },
        vorrat: function () {
            const v = hole("nonogramm-vorrat.js", "NONOGRAMM_VORRAT"), raus = {};
            Object.keys(v).forEach(function (stufe) {
                raus[stufe] = v[stufe].map(function (m) {
                    const bild = m[1].replace(/ /g, "").replace(/\./g, "0").replace(/#/g, "1");
                    return [bild.replace(/./g, "."), bild, m[0]];
                });
            });
            return raus;
        },
        leer: ".",
        zusatz: function (r) { return { motiv: r.plan }; },
        ok: function (s) {
            const n = { leicht: 64, mittel: 100, schwer: 144 }[s.stufe];
            return typeof s.motiv === "string" && [s.stand, s.loesung, s.eintraege].every(function (t) { return typeof t === "string" && t.length === n && /^[01.]+$/.test(t); })
                && !s.loesung.includes(".");
        },
    };

    const PLAN = [
        { ab: "2026-12-31", arten: ["sudoku"] },
        { ab: "2027-01-01", arten: ["sudoku", "binaer"] },
        { ab: "2027-01-02", arten: ["sudoku", "binaer", "gatter"] },
        { ab: "2027-01-05", arten: ["sudoku", "binaer", "gatter", "nonogramm"] },
    ];
    // Sonntag zuerst, wie getUTCDay()
    const WOCHE = ["schwer", "leicht", "leicht", "mittel", "mittel", "mittel", "schwer"];
    const STUFEN = { leicht: "Leicht", mittel: "Mittel", schwer: "Schwer" };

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

    // Art und Stufe eines Tages - geht auch ohne den Vorrat der Art.
    function artFuer(tag) {
        const n = nummer(tag);
        const plan = PLAN.filter(function (p) { return p.ab <= tag; }).pop() || PLAN[0];
        return { art: plan.arten[n % plan.arten.length], stufe: WOCHE[new Date(n * 86400000).getUTCDay()] };
    }

    function baue(art, stufe, nr, zufall) {
        const r = ARTEN[art].vorrat()[stufe][nr];
        const w = ARTEN[art].logik().wandle({ stand: r[0], loesung: r[1], plan: r[2] }, zufall);
        return Object.assign({ art: art, stufe: stufe }, w);
    }

    function platzImVorrat(tag, t) {
        // 37 ist teilerfremd zu 200: erst nach 200 Tagen kommt dasselbe
        // Grundraetsel wieder, und dann meist anders umgewandelt.
        if (!ARTEN[t.art].wenige) return (nummer(tag) * 37) % ARTEN[t.art].vorrat()[t.stufe].length;
        let k = 0;
        for (let d = MOTIVE_AB; d < tag; d = plusTage(d, 1)) {
            const x = artFuer(d);
            if (x.art === t.art && x.stufe === t.stufe) k++;
        }
        return (k * 7) % MOTIVE_AM_TAG;
    }

    function fuerTag(tag) {
        const t = artFuer(tag);
        return baue(t.art, t.stufe, platzImVorrat(tag, t), Z.zufallAus("tag-" + tag));
    }

    // `gesehen`: Nummern, die der Spieler schon hatte. Die Liste wird ergaenzt
    // und beginnt von vorn, wenn alles dran war.
    function frei(art, stufe, gesehen) {
        gesehen = gesehen || [];
        const alle = ARTEN[art].vorrat()[stufe].map(function (_, i) { return i; });
        if (alle.every(function (i) { return gesehen.includes(i); })) gesehen.splice(0, gesehen.length - 1);
        const neu = alle.filter(function (i) { return !gesehen.includes(i); });
        const nr = neu[Math.floor(Math.random() * neu.length)];
        gesehen.push(nr);
        return baue(art, stufe, nr, Math.random);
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

    // Staende vom 31.12.2026 haben noch keine Art, das waren alles Sudokus.
    function standOk(s, art) {
        return !!s && typeof s === "object" && !!STUFEN[s.stufe] && (s.art || "sudoku") === art && ARTEN[art].ok(s)
            && zahlOk(s.sekunden) && zahlOk(s.tipps)
            && (s.tag === null || istTag(s.tag)) && istTag(s.begonnenAm) && typeof s.fertig === "boolean";
    }

    function neuerStand(raetsel, tag, heuteTag) {
        return Object.assign({
            art: raetsel.art, tag: tag, stufe: raetsel.stufe, stand: raetsel.stand, loesung: raetsel.loesung,
            eintraege: raetsel.stand, sekunden: 0, tipps: 0, begonnenAm: heuteTag, fertig: false,
        }, ARTEN[raetsel.art].zusatz(raetsel));
    }

    function liesStand(text, art) {
        const s = parse(text);
        return standOk(s, art) ? s : null;
    }

    function liesTage(text, art) {
        const x = parse(text) || {}, raus = {};
        Object.keys(x).forEach(function (t) { if (istTag(t) && standOk(x[t], art)) raus[t] = x[t]; });
        return raus;
    }

    // Hat der Spieler schon etwas eingetragen?
    function angefangen(s) {
        return !!s && !s.fertig && (s.eintraege !== s.stand || (s.notizen || []).some(Boolean));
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
    function teilenText(art, tag, stufe, sekunden, tipps) {
        return ARTEN[art].name + " vom " + kurzesDatum(tag) + " (" + STUFEN[stufe] + ") in " + zeitText(sekunden) + ", " + tippText(tipps);
    }

    // Teilen-Menue am Handy, sonst Zwischenablage. meldung(text) zeigt an, was
    // passiert ist; wer das Menue schliesst, bekommt keine Meldung.
    function teile(art, tag, stufe, sekunden, tipps, meldung) {
        const text = teilenText(art, tag, stufe, sekunden, tipps);
        const link = location.origin + "/" + art + "?tag=" + tag;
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
        STUFEN: STUFEN, ARTEN: ARTEN, heute: heute, plusTage: plusTage, gueltigerTag: gueltigerTag, artFuer: artFuer, fuerTag: fuerTag, frei: frei,
        serieNachLoesen: serieNachLoesen, serieAnzeige: serieAnzeige, neuerStand: neuerStand,
        liesStand: liesStand, liesTage: liesTage, liesSerie: liesSerie, angefangen: angefangen,
        zeitText: zeitText, tippText: tippText, kurzesDatum: kurzesDatum, serienText: serienText, teilenText: teilenText, teile: teile,
    };
    globalThis.Tagesraetsel = Tagesraetsel;
    if (imNode) module.exports = Tagesraetsel;
})();
