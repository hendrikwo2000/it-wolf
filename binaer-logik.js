/*
  Binaer-Raetsel ohne Oberflaeche: pruefen, loesen, Stufe bestimmen, naechsten
  Denkschritt finden, umwandeln. Laeuft im Browser (BinaerLogik) und in Node.

  Ein Stand ist eine Zeichenkette mit n*n Zeichen, zeilenweise: 0, 1 oder
  "." fuer leer. Eine Reihe ist eine Zeile oder Spalte.
*/
(function () {
    "use strict";

    const imNode = typeof module !== "undefined" && module.exports;
    const Z = imNode ? require("./zufall.js") : globalThis.Zufall;

    const groesse = function (stand) { return Math.round(Math.sqrt(stand.length)); };

    // Alle Reihen: erst Zeilen, dann Spalten, je als Liste von Feldnummern.
    const reihenSpeicher = {};
    function reihen(n) {
        if (!reihenSpeicher[n]) {
            const a = [];
            for (let r = 0; r < n; r++) a.push(Array.from({ length: n }, function (_, i) { return r * n + i; }));
            for (let c = 0; c < n; c++) a.push(Array.from({ length: n }, function (_, i) { return i * n + c; }));
            reihenSpeicher[n] = a;
        }
        return reihenSpeicher[n];
    }

    // Alle erlaubten vollstaendigen Reihen als Text (Regel 2 und 3).
    const musterSpeicher = {};
    function muster(n) {
        if (!musterSpeicher[n]) {
            const raus = [];
            (function weiter(t, einsen) {
                if (einsen > n / 2 || t.length - einsen > n / 2 || /000|111/.test(t)) return;
                if (t.length === n) { raus.push(t); return; }
                weiter(t + "0", einsen);
                weiter(t + "1", einsen + 1);
            })("", 0);
            musterSpeicher[n] = raus;
        }
        return musterSpeicher[n];
    }

    function passende(n, text) {
        return muster(n).filter(function (m) {
            for (let i = 0; i < n; i++) if (text[i] !== "." && text[i] !== m[i]) return false;
            return true;
        });
    }

    const lies = function (stand, reihe) { let t = ""; for (const i of reihe) t += stand[i]; return t; };
    const zaehle = function (text, z) { return text.split(z).length - 1; };

    function verstoesse(stand) {
        const n = groesse(stand), alle = reihen(n), falsch = new Set();
        const texte = alle.map(function (r) { return lies(stand, r); });
        alle.forEach(function (r, nr) {
            const t = texte[nr];
            for (let i = 0; i + 2 < n; i++) {
                if (t[i] !== "." && t[i] === t[i + 1] && t[i] === t[i + 2]) [0, 1, 2].forEach(function (d) { falsch.add(r[i + d]); });
            }
            ["0", "1"].forEach(function (z) {
                if (zaehle(t, z) > n / 2) r.forEach(function (feld, i) { if (t[i] === z) falsch.add(feld); });
            });
            if (t.includes(".")) return;
            // Nur mit Reihen derselben Richtung vergleichen
            for (let k = nr < n ? 0 : n; k < (nr < n ? n : 2 * n); k++) {
                if (k !== nr && texte[k] === t) r.forEach(function (feld) { falsch.add(feld); });
            }
        });
        return Array.from(falsch).sort(function (a, b) { return a - b; });
    }

    // ---------------------------------------------------------------
    // Denkschritte, vom einfachsten zum schwersten.

    const REIHENFOLGE = [["paar", "leicht"], ["luecke", "leicht"], ["voll", "leicht"], ["zwang", "mittel"], ["vergleich", "schwer"]];
    const STUFEN = ["leicht", "mittel", "schwer"];
    const andere = function (z) { return z === "0" ? "1" : "0"; };
    const WORT = { 0: "Nullen", 1: "Einsen" };

    function schritt(reihe, i, z, grund, text) {
        return { felder: [reihe[i]], grund: grund, setzt: { feld: reihe[i], zahl: +z }, text: text };
    }

    function paar(t, r, quer) {
        for (let i = 0; i + 1 < t.length; i++) {
            if (t[i] === "." || t[i] !== t[i + 1]) continue;
            for (const j of [i - 1, i + 2]) {
                if (t[j] !== ".") continue;
                return schritt(r, j, andere(t[i]), [r[i], r[i + 1]],
                    "Hier stehen schon zwei gleiche Zahlen " + (quer ? "untereinander" : "nebeneinander") + ". Drei sind verboten, also gehört ins markierte Feld eine " + andere(t[i]) + ".");
            }
        }
        return null;
    }

    function luecke(t, r, quer) {
        for (let i = 0; i + 2 < t.length; i++) {
            if (t[i] === "." || t[i + 1] !== "." || t[i] !== t[i + 2]) continue;
            return schritt(r, i + 1, andere(t[i]), [r[i], r[i + 2]],
                (quer ? "Über und unter" : "Links und rechts von") + " dem markierten Feld steht eine " + t[i] + ". Dazwischen gehört eine " + andere(t[i]) + ", sonst wären es drei gleiche.");
        }
        return null;
    }

    function voll(t, r, quer) {
        if (!t.includes(".")) return null;
        for (const z of ["0", "1"]) {
            if (zaehle(t, z) !== t.length / 2) continue;
            return schritt(r, t.indexOf("."), andere(z), r.filter(function (_, i) { return t[i] === z; }),
                "Diese " + (quer ? "Spalte" : "Zeile") + " hat schon alle " + t.length / 2 + " " + WORT[z] + ". Also gehört ins markierte Feld eine " + andere(z) + ".");
        }
        return null;
    }

    // Feld, das in allen verbliebenen Mustern gleich ist.
    function festesFeld(t, liste) {
        if (!liste.length) return null;
        for (let i = 0; i < t.length; i++) {
            if (t[i] !== ".") continue;
            const z = liste[0][i];
            if (liste.every(function (m) { return m[i] === z; })) return { i: i, z: z };
        }
        return null;
    }

    function zwang(t, r, quer) {
        if (!t.includes(".")) return null;
        const f = festesFeld(t, passende(t.length, t));
        if (!f) return null;
        return schritt(r, f.i, f.z, r.filter(function (_, i) { return t[i] !== "."; }),
            "Stünde im markierten Feld die " + andere(f.z) + ", ließe sich diese " + (quer ? "Spalte" : "Zeile")
            + " nicht mehr auffüllen, ohne dass drei gleiche Zahlen " + (quer ? "untereinander" : "nebeneinander") + " landen. Also gehört dort eine " + f.z + " hin.");
    }

    function vergleich(t, r, quer, fertige) {
        if (!t.includes(".") || !fertige.length) return null;
        const liste = passende(t.length, t);
        const verboten = fertige.filter(function (x) { return liste.includes(x.text); });
        if (!verboten.length) return null;
        const f = festesFeld(t, liste.filter(function (m) { return !verboten.some(function (x) { return x.text === m; }); }));
        if (!f) return null;
        const gleich = verboten.filter(function (x) { return x.text[f.i] !== f.z; });
        const wort = quer ? "Spalte" : "Zeile";
        return schritt(r, f.i, f.z, gleich.flatMap(function (x) { return x.reihe; }),
            "Mit einer " + andere(f.z) + " im markierten Feld würde diese " + wort + " genau wie " + wort + " "
            + gleich.map(function (x) { return x.nr; }).join(" oder ") + " aussehen. Das ist verboten, also gehört dort eine " + f.z + " hin.");
    }

    const SUCHER = { paar: paar, luecke: luecke, voll: voll, zwang: zwang, vergleich: vergleich };

    function naechsterSchritt(stand, techniken) {
        const n = groesse(stand), alle = reihen(n);
        const texte = alle.map(function (r) { return lies(stand, r); });
        const fertige = [0, 1].map(function (q) {
            return alle.slice(q * n, q * n + n).map(function (r, i) { return { reihe: r, nr: i + 1, text: texte[q * n + i] }; })
                .filter(function (x) { return !x.text.includes("."); });
        });
        for (const [technik] of REIHENFOLGE) {
            if (techniken && !techniken.includes(technik)) continue;
            for (let nr = 0; nr < 2 * n; nr++) {
                const quer = nr >= n;
                const s = SUCHER[technik](texte[nr], alle[nr], quer, fertige[quer ? 1 : 0]);
                if (s) { s.technik = technik; return s; }
            }
        }
        return null;
    }

    const setze = function (stand, i, z) { return stand.slice(0, i) + z + stand.slice(i + 1); };

    // Stufe = schwerster noetiger Schritt. null, wenn man raten muesste. Jeder
    // Schritt ist zwingend - geht das Raetsel auf, ist die Loesung eindeutig.
    // `hoechstens` bricht frueh ab, das braucht nur die Erzeugung.
    function bewerte(stand, hoechstens) {
        const erlaubt = REIHENFOLGE.filter(function (r) { return !hoechstens || STUFEN.indexOf(r[1]) <= STUFEN.indexOf(hoechstens); })
            .map(function (r) { return r[0]; });
        let hoechste = 0;
        while (stand.includes(".")) {
            const s = naechsterSchritt(stand, erlaubt);
            if (!s) return null;
            hoechste = Math.max(hoechste, STUFEN.indexOf(REIHENFOLGE.find(function (r) { return r[0] === s.technik; })[1]));
            stand = setze(stand, s.setzt.feld, s.setzt.zahl);
        }
        return verstoesse(stand).length ? null : STUFEN[hoechste];
    }

    // Hoechstens `max` Loesungen. Engt alle Reihen ein und probiert dann an der
    // engsten weiter - unabhaengig von den Denkschritten oben, damit pruefen
    // die Tests die Eindeutigkeit gegen.
    function loesungen(stand, max) {
        max = max || 2;
        const n = groesse(stand), alle = reihen(n), raus = [];
        (function suche(s) {
            let engste = null, offen = true;
            while (offen) {
                offen = false;
                engste = null;
                for (const r of alle) {
                    const text = lies(s, r), liste = passende(n, text);
                    if (!liste.length) return;
                    if (!text.includes(".")) continue;
                    for (let i = 0; i < n; i++) {
                        const z = liste[0][i];
                        if (text[i] === "." && liste.every(function (m) { return m[i] === z; })) { s = setze(s, r[i], z); offen = true; }
                    }
                    if (!engste || liste.length < engste.liste.length) engste = { r: r, liste: liste };
                }
            }
            if (!s.includes(".")) { if (!verstoesse(s).length) raus.push(s); return; }
            for (const m of engste.liste) {
                let neu = s;
                engste.r.forEach(function (feld, i) { neu = setze(neu, feld, m[i]); });
                suche(neu);
                if (raus.length >= max) return;
            }
        })(stand);
        return raus;
    }

    // Drehen, spiegeln, 0 und 1 tauschen: sieht anders aus, denkt sich gleich.
    function wandle(raetsel, zufall) {
        const n = groesse(raetsel.stand);
        const a = zufall() < 0.5, b = zufall() < 0.5, kippen = zufall() < 0.5, tausch = zufall() < 0.5;
        const um = function (text) {
            let raus = "";
            for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
                const y = a ? n - 1 - r : r, x = b ? n - 1 - c : c;
                const z = text[kippen ? x * n + y : y * n + x];
                raus += z === "." || !tausch ? z : andere(z);
            }
            return raus;
        };
        return { stand: um(raetsel.stand), loesung: um(raetsel.loesung) };
    }

    const BinaerLogik = {
        groesse: groesse, muster: muster, verstoesse: verstoesse, naechsterSchritt: naechsterSchritt, bewerte: bewerte,
        loesungen: loesungen, wandle: wandle,
    };
    globalThis.BinaerLogik = BinaerLogik;
    if (imNode) module.exports = BinaerLogik;
})();
