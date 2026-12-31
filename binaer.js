/*
  Binaer-Seite: Gitter mit 0 und 1. Regeln und Tipps: binaer-logik.js, alles
  Gemeinsame der Knobel-Seiten: raetsel-rahmen.js. Eingegeben wird direkt auf
  dem Feld: leer, 0, 1, wieder leer.
*/
(function () {
    "use strict";

    const L = BinaerLogik;
    const NAECHSTES = { ".": "0", 0: "1", 1: "." };

    const R = RaetselRahmen({
        art: "binaer",
        start: "Tippe auf ein Feld: erst 0, dann 1, dann wieder leer.",
        leer: ".",
        fehler: L.verstoesse,
        zellenKlasse: function () { return ""; },
        inhalt: function (i) { const z = R.stand.eintraege[i]; return z === "." ? "leer" : z; },
        zeichneFeld: function (el, i) {
            const z = R.stand.eintraege[i];
            el.textContent = z === "." ? "" : z;
            el.classList.toggle("eins", z === "1");
        },
        tippeFeld: function (i) { setze(i, NAECHSTES[R.stand.eintraege[i]]); },
        taste: function (e) {
            if (e.key === "0" || e.key === "1") setze(R.gewaehlt, e.key);
            else if (e.key === "Delete" || e.key === "Backspace") setze(R.gewaehlt, ".");
            else return false;
            return true;
        },
        denkschritt: function () { return L.naechsterSchritt(R.stand.eintraege); },
        trageEin: function (i, z) { R.setzeZeichen(i, String(z)); },
    });
    if (!R) return;

    function setze(i, z) {
        if (R.gesperrt()) return;
        if (R.vorgabe(i)) { R.melde("Diese Zahl ist vorgegeben. Wähle ein anderes Feld."); return; }
        if (R.stand.eintraege[i] === z) return;
        R.merke();
        R.setzeZeichen(i, z);
        R.nachZug();
    }

    R.los();
})();
