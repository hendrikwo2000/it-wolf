/*
  Zufall und Mischen fuer alle Raetsel, im Browser (Zufall) und in Node.
  Nicht aendern: Aus derselben Saat muss immer dasselbe Tagesraetsel werden.
*/
(function () {
    "use strict";

    // Zufall mit Saat: gleicher Text, gleiche Folge auf jedem Geraet.

    function zufallAus(saat) {
        let a = 2166136261;
        for (let i = 0; i < saat.length; i++) a = Math.imul(a ^ saat.charCodeAt(i), 16777619);
        return function () {
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function mische(liste, zufall) {
        const a = liste.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(zufall() * (i + 1));
            const t = a[i]; a[i] = a[j]; a[j] = t;
        }
        return a;
    }

    globalThis.Zufall = { zufallAus: zufallAus, mische: mische };
    if (typeof module !== "undefined" && module.exports) module.exports = globalThis.Zufall;
})();
