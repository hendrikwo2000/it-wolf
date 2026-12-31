/*
  Nonogramm ohne Oberflaeche: Zahlen am Rand, Reihen pruefen, naechsten
  Denkschritt finden, spiegeln. Laeuft im Browser (NonogrammLogik) und in Node.

  Ein Stand ist eine Zeichenkette mit n*n Zeichen, zeilenweise: 1 ausgemalt,
  0 sicher frei (Kreuz), "." offen. Die Loesung besteht nur aus 1 und 0.
  Reihen werden durchgezaehlt: erst die n Zeilen, dann die n Spalten.
*/
(function () {
    "use strict";

    const groesse = function (stand) { return Math.round(Math.sqrt(stand.length)); };
    const summe = function (l) { return l.reduce(function (a, b) { return a + b; }, 0); };

    // Feldnummern einer Reihe
    function reihe(n, nr) {
        return Array.from({ length: n }, function (_, i) { return nr < n ? nr * n + i : i * n + nr - n; });
    }
    const lies = function (stand, felder) { return felder.map(function (f) { return stand[f]; }).join(""); };
    const bloecke = function (text) { return (text.match(/1+/g) || []).map(function (b) { return b.length; }); };

    // Zahlen am Rand, aus der Loesung abgelesen
    function hinweise(loesung) {
        const n = groesse(loesung);
        return Array.from({ length: 2 * n }, function (_, nr) { return bloecke(lies(loesung, reihe(n, nr))); });
    }

    // Alle Lagen der Bloecke in einer Reihe der Laenge n, als Text aus 1 und 0
    const lagenSpeicher = {};
    function lagen(zahlen, n) {
        const k = n + ":" + zahlen;
        if (!lagenSpeicher[k]) {
            const raus = [];
            (function weiter(text, i) {
                if (i === zahlen.length) { raus.push(text.padEnd(n, "0")); return; }
                const rest = summe(zahlen.slice(i)) + zahlen.length - i - 1;
                for (let s = text.length; s + rest <= n; s++) {
                    weiter(text.padEnd(s, "0") + "1".repeat(zahlen[i]) + (i < zahlen.length - 1 ? "0" : ""), i + 1);
                }
            })("", 0);
            lagenSpeicher[k] = raus;
        }
        return lagenSpeicher[k];
    }
    function passende(zahlen, text) {
        return lagen(zahlen, text.length).filter(function (l) {
            for (let i = 0; i < l.length; i++) if (text[i] !== "." && text[i] !== l[i]) return false;
            return true;
        });
    }

    // "passt": die ausgemalten Felder ergeben genau die Zahlen. "falsch": so kann
    // die Reihe nicht mehr aufgehen. Sonst "offen".
    function zustand(zahlen, text) {
        if (!passende(zahlen, text).length) return "falsch";
        return String(bloecke(text)) === String(zahlen) ? "passt" : "offen";
    }

    const geloest = function (stand, loesung) { return stand.replace(/\./g, "0") === loesung; };

    // ---------------------------------------------------------------

    function nenne(zahlen) {
        return zahlen.length < 2 ? "Block " + zahlen[0]
            : "Blöcke " + zahlen.slice(0, -1).join(", ") + " und " + zahlen[zahlen.length - 1];
    }

    // Was folgt allein aus dieser Reihe? {werte, note, text} oder null. Je
    // kleiner die Note, desto leichter ist der Schritt zu sehen.
    function folgere(zahlen, text, name) {
        const n = text.length, alle = passende(zahlen, text), werte = {};
        if (!text.includes(".") || !alle.length) return null;
        for (let i = 0; i < n; i++) {
            if (text[i] === "." && alle.every(function (l) { return l[i] === alle[0][i]; })) werte[i] = alle[0][i];
        }
        const plaetze = Object.keys(werte);
        if (!plaetze.length) return null;
        const mass = summe(zahlen) + zahlen.length - 1, luft = n - mass, leer = /^\.+$/.test(text);
        const fertig = function (note, satz) { return { werte: werte, note: note, text: satz }; };
        if (!zahlen.length) return fertig(0, name + " hat keinen Block, also bleibt alles frei.");
        if (String(bloecke(text)) === String(zahlen)) return fertig(1, "In " + name + " sind alle Blöcke fertig. Der Rest bleibt frei.");
        if (luft === 0) {
            return fertig(2, name + ": " + (zahlen.length > 1 ? "Die " + nenne(zahlen) + " füllen mit je einem Feld Abstand" : "Der " + nenne(zahlen) + " füllt")
                + " genau alle " + n + " Felder. Damit steht die ganze Reihe fest.");
        }
        if (leer) {
            return fertig(3, name + ": " + (zahlen.length > 1 ? "Die " + nenne(zahlen) + " brauchen mit Abständen mindestens " + mass + " von " + n + " Feldern. Sie lassen"
                : "Der " + nenne(zahlen) + " hat in " + n + " Feldern wenig Platz. Er lässt") + " sich nur um " + luft
                + (luft === 1 ? " Feld" : " Felder") + " verschieben, und die markierten Felder sind dabei immer ausgemalt.");
        }
        // Nur einen Sinn auf einmal: erst Ausgemaltes, sonst Freies
        const malen = plaetze.filter(function (i) { return werte[i] === "1"; });
        if (malen.length && malen.length < plaetze.length) plaetze.forEach(function (i) { if (werte[i] === "0") delete werte[i]; });
        const wo = alle.length === 1 ? "gibt es für " + (zahlen.length > 1 ? "die " : "den ") + nenne(zahlen) + " nur noch eine Lage. "
            : "gibt es für " + (zahlen.length > 1 ? "die " : "den ") + nenne(zahlen) + " noch " + alle.length + " mögliche Lagen. ";
        return fertig(4 + alle.length / 100, name + ": Mit dem, was schon dasteht, " + wo
            + (malen.length ? "Die markierten Felder sind " + (alle.length === 1 ? "" : "in jeder davon ") + "ausgemalt."
                : "Die markierten Felder " + (alle.length === 1 ? "bleiben" : "bleiben in jeder davon") + " frei."));
    }

    function naechsterSchritt(stand, zahlen) {
        const n = groesse(stand);
        let beste = null;
        zahlen.forEach(function (z, nr) {
            const felder = reihe(n, nr);
            const f = folgere(z, lies(stand, felder), (nr < n ? "Zeile " : "Spalte ") + (nr % n + 1));
            if (!f || (beste && beste.note <= f.note)) return;
            const plaetze = Object.keys(f.werte);
            beste = {
                note: f.note, text: f.text, reihe: nr,
                felder: plaetze.map(function (i) { return felder[i]; }),
                werte: plaetze.map(function (i) { return f.werte[i]; }).join(""),
            };
        });
        return beste;
    }

    function trageEin(stand, schritt) {
        const s = stand.split("");
        schritt.felder.forEach(function (f, i) { s[f] = schritt.werte[i]; });
        return s.join("");
    }

    // Loest nur mit Denkschritten. Jeder ist zwingend - geht es auf, ist die
    // Loesung eindeutig. null, wenn man raten muesste.
    function loese(zahlen, stand) {
        while (stand.includes(".")) {
            const s = naechsterSchritt(stand, zahlen);
            if (!s) return null;
            stand = trageEin(stand, s);
        }
        return stand;
    }

    // Seitlich spiegeln, mehr vertraegt ein Bild nicht.
    function wandle(raetsel, zufall) {
        if (zufall() < 0.5) return raetsel;
        const n = groesse(raetsel.stand);
        const um = function (t) { return t.match(new RegExp(".{" + n + "}", "g")).map(function (z) { return z.split("").reverse().join(""); }).join(""); };
        return Object.assign({}, raetsel, { stand: um(raetsel.stand), loesung: um(raetsel.loesung) });
    }

    const NonogrammLogik = {
        reihe: reihe, hinweise: hinweise, zustand: zustand, geloest: geloest,
        naechsterSchritt: naechsterSchritt, trageEin: trageEin, loese: loese, wandle: wandle,
    };
    globalThis.NonogrammLogik = NonogrammLogik;
    if (typeof module !== "undefined" && module.exports) module.exports = NonogrammLogik;
})();
