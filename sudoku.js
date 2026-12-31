/*
  Sudoku-Seite. Regeln und Tipps: sudoku-logik.js, alles Gemeinsame der
  Knobel-Seiten: raetsel-rahmen.js. Eigen sind hier die Zahlentasten und die
  Notizen (Bitmasken je Feld).
*/
(function () {
    "use strict";

    const L = SudokuLogik;
    const $ = function (id) { return document.getElementById(id); };
    const ZAHLEN = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    let notizModus = false;

    $("zahlen").innerHTML = ZAHLEN.map(function (z) {
        return '<button type="button" class="zahltaste" data-zahl="' + z + '"><span>' + z + "</span><small></small></button>";
    }).join("");
    const tasten = Array.from(document.querySelectorAll(".zahltaste"));

    const R = RaetselRahmen({
        art: "sudoku",
        start: "Tippe ein Feld an und dann eine Zahl.",
        merkt: ["notizen"],
        leer: "0",
        fehler: L.konflikte,
        zellenKlasse: function (i) {
            const c = i % 9, r = Math.floor(i / 9);
            return (c === 2 || c === 5 ? "kante-rechts " : "") + (r === 2 || r === 5 ? "kante-unten" : "");
        },
        inhalt: function (i) {
            const s = R.stand, notizen = ZAHLEN.filter(function (z) { return s.notizen[i] & L.bit(z); });
            return s.eintraege[i] !== "0" ? s.eintraege[i] : notizen.length ? "Notizen " + notizen.join(" ") : "leer";
        },
        zeichneFeld: function (el, i) {
            const s = R.stand, z = s.eintraege[i], m = s.notizen[i], w = s.eintraege[R.gewaehlt];
            if (z !== "0") el.textContent = z;
            else if (m) el.innerHTML = '<span class="notizen">' + ZAHLEN.map(function (x) { return "<span>" + (m & L.bit(x) ? x : "") + "</span>"; }).join("") + "</span>";
            else el.textContent = "";
            el.classList.toggle("sichtlinie", !s.fertig && L.NACHBARN[R.gewaehlt].includes(i));
            el.classList.toggle("gleiche-zahl", !s.fertig && i !== R.gewaehlt && w !== "0" && z === w);
        },
        zeichneRest: function () {
            tasten.forEach(function (el, i) {
                const rest = Math.max(0, 10 - R.stand.eintraege.split(String(i + 1)).length);
                el.lastChild.textContent = rest;
                el.classList.toggle("aufgebraucht", rest === 0);
                el.setAttribute("aria-label", (i + 1) + ", noch " + rest);
            });
            $("notiz").setAttribute("aria-pressed", String(notizModus));
        },
        taste: function (e) {
            if (/^[1-9]$/.test(e.key)) setze(+e.key);
            else if (e.key === "Delete" || e.key === "Backspace") loesche();
            else if (e.key === "n" || e.key === "N") schalteNotiz();
            else return false;
            return true;
        },
        denkschritt: function () {
            const s = R.stand;
            const v = L.naechsterSchritt(s.eintraege, L.kandidaten(s.eintraege).map(function (m, i) { return m & ~s.gestrichen[i]; }));
            if (!v.setzt) v.danach = streichtNotizen(v) ? "Noch einmal „Tipp“ streicht sie aus deinen Notizen." : "Noch einmal „Tipp“ zeigt den nächsten Schritt.";
            return v;
        },
        trageEin: trageEin,
        // Gestrichenes merkt sich der Tippgeber auch ohne Notizen, sonst kaeme
        // immer wieder derselbe Tipp.
        fuehreAus: function (v) {
            const s = R.stand, sichtbar = streichtNotizen(v);
            if (sichtbar) R.merke();
            v.streicht.forEach(function (x) {
                s.gestrichen[x.feld] |= L.bit(x.zahl);
                s.notizen[x.feld] &= ~L.bit(x.zahl);
            });
            return sichtbar ? "Gestrichen. Findest du jetzt den nächsten Schritt?" : null;
        },
    });
    if (!R) return;

    function streichtNotizen(v) {
        return v.streicht.some(function (x) { return R.stand.notizen[x.feld] & L.bit(x.zahl); });
    }

    function trageEin(i, z) {
        const s = R.stand;
        R.setzeZeichen(i, String(z));
        s.notizen[i] = 0;
        L.NACHBARN[i].forEach(function (j) { s.notizen[j] &= ~L.bit(z); });
    }

    function setze(z) {
        const s = R.stand, i = R.gewaehlt;
        if (R.gesperrt()) return;
        if (R.vorgabe(i)) { R.melde("Diese Zahl ist vorgegeben. Wähle ein anderes Feld."); return; }
        if (notizModus) {
            if (s.eintraege[i] !== "0") { R.melde("Lösche erst die Zahl, dann kannst du hier Notizen machen."); return; }
            R.merke();
            s.notizen[i] ^= L.bit(z);
        } else {
            R.merke();
            if (s.eintraege[i] === String(z)) R.setzeZeichen(i, "0");
            else trageEin(i, z);
        }
        R.nachZug();
    }

    function loesche() {
        const s = R.stand, i = R.gewaehlt;
        if (R.gesperrt() || R.vorgabe(i) || (s.eintraege[i] === "0" && !s.notizen[i])) return;
        R.merke();
        R.setzeZeichen(i, "0");
        s.notizen[i] = 0;
        R.nachZug();
    }

    function schalteNotiz() { notizModus = !notizModus; R.zeichne(); }

    $("zahlen").addEventListener("click", function (e) {
        const el = e.target.closest(".zahltaste");
        if (el) setze(+el.dataset.zahl);
    });
    $("notiz").addEventListener("click", schalteNotiz);
    $("loeschen").addEventListener("click", loesche);

    R.los();
})();
