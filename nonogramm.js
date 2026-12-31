/*
  Nonogramm-Seite: Zahlen am Rand, Felder ausmalen oder ankreuzen. Regeln und
  Tipps: nonogramm-logik.js, Bilder: nonogramm-vorrat.js, alles Gemeinsame der
  Knobel-Seiten: raetsel-rahmen.js. Eigen sind der Zahlenrand, die beiden
  Werkzeuge und das Ziehen ueber mehrere Felder.
*/
(function () {
    "use strict";

    const L = NonogrammLogik;
    const $ = function (id) { return document.getElementById(id); };
    let n = 0;
    let zahlen = [];                // Zahlen am Rand, erst Zeilen, dann Spalten
    let rand = [];                  // ihre Elemente, gleiche Reihenfolge
    let werkzeug = "1";             // 1 ausmalen, 0 Kreuz

    // Wie viel hoeher als breit das Brett ist (Zahlenrand oben gegen links),
    // damit vollbild.css es genau einpassen kann
    new ResizeObserver(function () {
        const b = $("brett");
        b.style.setProperty("--zu", b.offsetHeight - b.offsetWidth + "px");
    }).observe($("brett"));

    function baue(s) {
        n = Math.round(Math.sqrt(s.stand.length));
        zahlen = L.hinweise(s.loesung);
        const teiler = n % 5 ? 4 : 5;
        const kante = function (r, c) {
            return (c % teiler === teiler - 1 && c < n - 1 ? " kante-rechts" : "") + (r % teiler === teiler - 1 && r < n - 1 ? " kante-unten" : "");
        };
        const hinweis = function (nr) {
            const l = zahlen[nr].length ? zahlen[nr] : [0];
            return '<div class="rand ' + (nr < n ? "rand-zeile" + kante(nr, -1) : "rand-spalte" + kante(-1, nr - n)) + '" data-reihe="' + nr + '">'
                + l.map(function (z) { return "<span>" + z + "</span>"; }).join("") + "</div>";
        };
        let html = '<div class="rand"></div>';
        for (let c = 0; c < n; c++) html += hinweis(n + c);
        for (let r = 0; r < n; r++) {
            html += hinweis(r);
            for (let c = 0; c < n; c++) html += '<button type="button" class="zelle' + kante(r, c) + '" data-feld="' + (r * n + c) + '"></button>';
        }
        const brett = $("brett");
        brett.style.setProperty("--n", n);
        brett.setAttribute("aria-label", "Nonogramm, " + n + " mal " + n + " Felder");
        brett.innerHTML = html;
        rand = zahlen.map(function (_, nr) { return brett.querySelector('[data-reihe="' + nr + '"]'); });
        return Array.from(brett.querySelectorAll(".zelle"));
    }

    function zeichneRest() {
        const s = R.stand, z = Math.floor(R.gewaehlt / n), c = R.gewaehlt % n;
        rand.forEach(function (el, nr) {
            const zustand = L.zustand(zahlen[nr], L.reihe(n, nr).map(function (f) { return s.eintraege[f]; }).join(""));
            el.classList.toggle("passt", zustand === "passt");
            el.classList.toggle("falsch", zustand === "falsch");
            el.classList.toggle("aktiv", !s.fertig && (nr === z || nr === n + c));
        });
        $("brett").classList.toggle("bild", s.fertig);
        $("malen").setAttribute("aria-pressed", String(werkzeug === "1"));
        $("kreuz").setAttribute("aria-pressed", String(werkzeug === "0"));
    }

    const R = RaetselRahmen({
        art: "nonogramm",
        start: "Die Zahlen nennen die Blöcke in jeder Reihe. Tippe oder ziehe über die Felder.",
        leer: ".",
        baue: baue,
        fehler: function () { return []; },
        inhalt: function (i) { return { 1: "ausgemalt", 0: "Kreuz", ".": "leer" }[R.stand.eintraege[i]]; },
        zeichneFeld: function (el, i) {
            const z = R.stand.eintraege[i], g = R.gewaehlt;
            el.classList.toggle("voll", z === "1");
            el.classList.toggle("kreuz", z === "0");
            el.classList.toggle("sichtlinie", !R.stand.fertig && (Math.floor(i / n) === Math.floor(g / n) || i % n === g % n));
        },
        zeichneRest: zeichneRest,
        taste: function (e) {
            const k = e.key.toLowerCase();
            // Leertaste auf einem anderen Knopf soll diesen ausloesen
            if (k === " " && e.target.closest && e.target.closest("a, button:not(.zelle)")) return false;
            if (k === " ") setze(R.gewaehlt, "1");
            else if (k === "x") setze(R.gewaehlt, "0");
            else if (k === "delete" || k === "backspace") { if (R.stand.eintraege[R.gewaehlt] !== ".") setze(R.gewaehlt, R.stand.eintraege[R.gewaehlt]); }
            else return false;
            return true;
        },
        geloest: function (s) { return L.geloest(s.eintraege, s.loesung); },
        fund: function (s) { return s.motiv; },
        falsch: function (z) {
            return (z === "1" ? "Das markierte Feld bleibt frei." : "Am markierten Feld gehört kein Kreuz hin.") + " Noch einmal „Tipp“ leert es.";
        },
        denkschritt: function () {
            const v = L.naechsterSchritt(R.stand.eintraege, zahlen);
            v.danach = "Noch einmal „Tipp“ trägt das ein.";
            return v;
        },
        fuehreAus: function (v) {
            R.merke();
            v.felder.forEach(function (f, i) { R.setzeZeichen(f, v.werte[i]); });
            return "Eingetragen. Findest du die nächste Reihe?";
        },
    });
    if (!R) return;

    function setze(i, z) {
        if (R.gesperrt()) return;
        R.merke();
        R.setzeZeichen(i, R.stand.eintraege[i] === z ? "." : z);
        R.nachZug();
    }

    // ---------------------------------------------------------------
    // Tippen und Ziehen. Das erste Feld bestimmt, was passiert: Es wird gesetzt
    // oder geleert, und beim Ziehen folgen nur Felder, die vorher gleich waren.
    // Der Zug bleibt in der Zeile oder Spalte, in die man zuerst zieht.

    let zug = null;

    $("brett").addEventListener("pointerdown", function (e) {
        const el = e.target.closest(".zelle");
        if (!el || zug || R.gesperrt() || (e.button !== 0 && e.button !== 2)) return;
        const i = +el.dataset.feld, z = e.button === 2 ? "0" : werkzeug, vorher = R.stand.eintraege[i];
        R.merke();
        zug = { finger: e.pointerId, start: i, ende: i, quer: null, vorher: vorher, neu: vorher === z ? "." : z };
        R.setzeZeichen(i, zug.neu);
        R.waehle(i);
        R.zeichne();
    });

    document.addEventListener("pointermove", function (e) {
        if (!zug || e.pointerId !== zug.finger) return;
        const a = $("brett").querySelector(".zelle").getBoundingClientRect();
        const grenze = function (x) { return Math.max(0, Math.min(n - 1, Math.floor(x))); };
        const r0 = Math.floor(zug.start / n), c0 = zug.start % n;
        let r = grenze((e.clientY - a.top) / a.height), c = grenze((e.clientX - a.left) / a.width);
        if (zug.quer === null) {
            if (r === r0 && c === c0) return;
            zug.quer = Math.abs(c - c0) >= Math.abs(r - r0);
        }
        if (zug.quer) r = r0; else c = c0;
        const ziel = r * n + c, schritt = zug.quer ? 1 : n;
        if (ziel === zug.ende) return;
        // Von der letzten Stelle bis hierher, schnelle Zuege ueberspringen Felder
        for (let i = Math.min(ziel, zug.ende); i <= Math.max(ziel, zug.ende); i += schritt) {
            if (R.stand.eintraege[i] === zug.vorher) R.setzeZeichen(i, zug.neu);
        }
        zug.ende = ziel;
        R.waehle(ziel);
        R.zeichne();
    });

    function beendeZug(e) {
        if (!zug || e.pointerId !== zug.finger) return;
        zug = null;
        R.nachZug();
    }
    document.addEventListener("pointerup", beendeZug);
    document.addEventListener("pointercancel", beendeZug);
    $("brett").addEventListener("contextmenu", function (e) { e.preventDefault(); });

    $("malen").addEventListener("click", function () { werkzeug = "1"; R.zeichne(); });
    $("kreuz").addEventListener("click", function () { werkzeug = "0"; R.zeichne(); });

    R.los();
})();
