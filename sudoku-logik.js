/*
  Sudoku ohne Oberflaeche: loesen, pruefen, Stufe bestimmen, naechsten
  Denkschritt finden und Raetsel umwandeln. Laeuft im Browser (SudokuLogik)
  und in Node (Tests, werkzeuge/sudoku-erzeugen.js).

  Ein Stand ist eine Zeichenkette mit 81 Zeichen, zeilenweise, 0 = leer.
  Kandidaten sind Bitmasken: Bit 0 steht fuer die 1, Bit 8 fuer die 9.
*/
(function () {
    "use strict";

    const ALLE = 511;
    const bit = function (z) { return 1 << (z - 1); };
    const anzahl = function (m) { let n = 0; while (m) { m &= m - 1; n++; } return n; };
    const zahlen = function (m) { const a = []; for (let z = 1; z <= 9; z++) if (m & bit(z)) a.push(z); return a; };
    const zeileVon = function (i) { return Math.floor(i / 9); };
    const spalteVon = function (i) { return i % 9; };
    const blockVon = function (i) { return Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3); };

    // Einheiten: 0-8 Zeilen, 9-17 Spalten, 18-26 Bloecke.
    const EINHEITEN = Array.from({ length: 27 }, function () { return []; });
    for (let i = 0; i < 81; i++) {
        EINHEITEN[zeileVon(i)].push(i);
        EINHEITEN[9 + spalteVon(i)].push(i);
        EINHEITEN[18 + blockVon(i)].push(i);
    }
    const einheitenVon = function (i) { return [zeileVon(i), 9 + spalteVon(i), 18 + blockVon(i)]; };
    const NACHBARN = Array.from({ length: 81 }, function (_, i) {
        const s = new Set();
        einheitenVon(i).forEach(function (e) { EINHEITEN[e].forEach(function (j) { if (j !== i) s.add(j); }); });
        return Array.from(s).sort(function (a, b) { return a - b; });
    });

    // Woerter je Einheitenart, damit die Tipps ganze Saetze bilden.
    function woerter(e) {
        if (e < 9) return { inDer: "In dieser Zeile", der: "der Zeile", dieser: "dieser Zeile" };
        if (e < 18) return { inDer: "In dieser Spalte", der: "der Spalte", dieser: "dieser Spalte" };
        return { inDer: "In diesem Block", der: "des Blocks", dieser: "dieses Blocks" };
    }
    const aufzaehlung = function (a) { return a.slice(0, -1).join(", ") + " und " + a[a.length - 1]; };

    function konflikte(stand) {
        const raus = [];
        for (let i = 0; i < 81; i++) {
            if (stand[i] !== "0" && NACHBARN[i].some(function (j) { return stand[j] === stand[i]; })) raus.push(i);
        }
        return raus;
    }

    function kandidaten(stand) {
        const k = new Array(81);
        for (let i = 0; i < 81; i++) {
            if (stand[i] !== "0") { k[i] = 0; continue; }
            let m = ALLE;
            NACHBARN[i].forEach(function (j) { if (stand[j] !== "0") m &= ~bit(+stand[j]); });
            k[i] = m;
        }
        return k;
    }

    // Hoechstens `max` Loesungen; probiert immer das engste Feld zuerst.
    function loesungen(stand, max) {
        max = max || 2;
        const raus = [], feld = Array.from(stand, Number);
        const belegt = new Array(27).fill(0);
        for (let i = 0; i < 81; i++) {
            if (!feld[i]) continue;
            for (const e of einheitenVon(i)) {
                if (belegt[e] & bit(feld[i])) return raus;
                belegt[e] |= bit(feld[i]);
            }
        }
        (function suche() {
            let bestes = -1, maske = 0, wenig = 10;
            for (let i = 0; i < 81; i++) {
                if (feld[i]) continue;
                const m = ALLE & ~(belegt[zeileVon(i)] | belegt[9 + spalteVon(i)] | belegt[18 + blockVon(i)]);
                const n = anzahl(m);
                if (n < wenig) { bestes = i; maske = m; wenig = n; if (n < 2) break; }
            }
            if (bestes < 0) { raus.push(feld.join("")); return; }
            const es = einheitenVon(bestes);
            for (const z of zahlen(maske)) {
                feld[bestes] = z;
                es.forEach(function (e) { belegt[e] |= bit(z); });
                suche();
                es.forEach(function (e) { belegt[e] &= ~bit(z); });
                feld[bestes] = 0;
                if (raus.length >= max) return;
            }
        })();
        return raus;
    }

    // ---------------------------------------------------------------
    // Denkschritte, vom einfachsten zum schwersten. Jeder liefert
    // {technik, felder, setzt?, streicht, text} oder null.

    const REIHENFOLGE = [
        ["einzig-in-einheit", "leicht"], ["einzig-im-feld", "leicht"],
        ["gebunden", "mittel"], ["paar-nackt", "mittel"], ["paar-versteckt", "mittel"],
        ["drilling-nackt", "schwer"], ["drilling-versteckt", "schwer"], ["x-wing", "schwer"],
    ];

    function streichungen(k, felder, maske) {
        const raus = [];
        felder.forEach(function (i) {
            zahlen(k[i] & maske).forEach(function (z) { raus.push({ feld: i, zahl: z }); });
        });
        return raus;
    }

    function auswahlen(liste, n) {
        if (n === 0) return [[]];
        const raus = [];
        liste.forEach(function (x, i) {
            auswahlen(liste.slice(i + 1), n - 1).forEach(function (r) { raus.push([x].concat(r)); });
        });
        return raus;
    }

    function einzigInEinheit(k) {
        // Bloecke zuerst: die sieht man am schnellsten.
        for (let n = 0; n < 27; n++) {
            const e = (n + 18) % 27;
            for (let z = 1; z <= 9; z++) {
                const orte = EINHEITEN[e].filter(function (i) { return k[i] & bit(z); });
                if (orte.length === 1) return {
                    felder: orte, setzt: { feld: orte[0], zahl: z }, streicht: [],
                    text: woerter(e).inDer + " passt die " + z + " nur noch in das markierte Feld.",
                };
            }
        }
        return null;
    }

    function einzigImFeld(k) {
        for (let i = 0; i < 81; i++) {
            if (anzahl(k[i]) !== 1) continue;
            const z = zahlen(k[i])[0];
            return {
                felder: [i], setzt: { feld: i, zahl: z }, streicht: [],
                text: "In das markierte Feld passt nur noch die " + z + ". Alle anderen Zahlen sind durch Zeile, Spalte und Block ausgeschlossen.",
            };
        }
        return null;
    }

    function gebunden(k) {
        for (let n = 0; n < 27; n++) {
            const e = (n + 18) % 27;
            for (let z = 1; z <= 9; z++) {
                const orte = EINHEITEN[e].filter(function (i) { return k[i] & bit(z); });
                if (orte.length < 2 || orte.length > 3) continue;
                for (const f of einheitenVon(orte[0])) {
                    if (f === e || !orte.every(function (i) { return EINHEITEN[f].includes(i); })) continue;
                    const weg = streichungen(k, EINHEITEN[f].filter(function (i) { return !orte.includes(i); }), bit(z));
                    if (!weg.length) continue;
                    const art = f < 9 ? "in derselben Zeile" : f < 18 ? "in derselben Spalte" : "im selben Block";
                    return {
                        felder: orte, streicht: weg,
                        text: woerter(e).inDer + " kann die " + z + " nur in den markierten Feldern stehen. Die liegen alle " + art
                            + ", also fällt die " + z + " in den übrigen Feldern " + woerter(f).dieser + " weg.",
                    };
                }
            }
        }
        return null;
    }

    const ANZAHLWORT = { 2: "zwei", 3: "drei" };

    function nackt(k, n) {
        for (let e = 0; e < 27; e++) {
            const offen = EINHEITEN[e].filter(function (i) { const a = anzahl(k[i]); return a >= 2 && a <= n; });
            for (const felder of auswahlen(offen, n)) {
                const m = felder.reduce(function (s, i) { return s | k[i]; }, 0);
                if (anzahl(m) !== n) continue;
                const weg = streichungen(k, EINHEITEN[e].filter(function (i) { return !felder.includes(i); }), m);
                if (weg.length) return {
                    felder: felder, streicht: weg,
                    text: "In die " + ANZAHLWORT[n] + " markierten Felder passen nur " + aufzaehlung(zahlen(m))
                        + ". Also fallen diese Zahlen in den übrigen Feldern " + woerter(e).dieser + " weg.",
                };
            }
        }
        return null;
    }

    function versteckt(k, n) {
        for (let e = 0; e < 27; e++) {
            const moeglich = [];
            for (let z = 1; z <= 9; z++) {
                const a = EINHEITEN[e].filter(function (i) { return k[i] & bit(z); }).length;
                if (a >= 2 && a <= n) moeglich.push(z);
            }
            for (const gruppe of auswahlen(moeglich, n)) {
                const m = gruppe.reduce(function (s, z) { return s | bit(z); }, 0);
                const felder = EINHEITEN[e].filter(function (i) { return k[i] & m; });
                if (felder.length !== n) continue;
                const weg = streichungen(k, felder, ALLE & ~m);
                if (weg.length) return {
                    felder: felder, streicht: weg,
                    text: woerter(e).inDer + " passen " + aufzaehlung(gruppe) + " nur in die " + ANZAHLWORT[n]
                        + " markierten Felder. Also fallen dort alle anderen Zahlen weg.",
                };
            }
        }
        return null;
    }

    function xWing(k) {
        for (const quer of [false, true]) {
            const feld = function (a, b) { return quer ? b * 9 + a : a * 9 + b; };
            for (let z = 1; z <= 9; z++) {
                const reihen = [];
                for (let a = 0; a < 9; a++) {
                    const orte = [];
                    for (let b = 0; b < 9; b++) if (k[feld(a, b)] & bit(z)) orte.push(b);
                    if (orte.length === 2) reihen.push({ a: a, orte: orte });
                }
                for (const [p, q] of auswahlen(reihen, 2)) {
                    if (p.orte[0] !== q.orte[0] || p.orte[1] !== q.orte[1]) continue;
                    const rest = [];
                    for (let a = 0; a < 9; a++) if (a !== p.a && a !== q.a) p.orte.forEach(function (b) { rest.push(feld(a, b)); });
                    const weg = streichungen(k, rest, bit(z));
                    if (weg.length) return {
                        felder: [feld(p.a, p.orte[0]), feld(p.a, p.orte[1]), feld(q.a, p.orte[0]), feld(q.a, p.orte[1])],
                        streicht: weg,
                        text: "Die " + z + " passt in zwei " + (quer ? "Spalten" : "Zeilen") + " jeweils nur in dieselben zwei "
                            + (quer ? "Zeilen" : "Spalten") + " (markiert). Also fällt sie in diesen "
                            + (quer ? "Zeilen" : "Spalten") + " überall sonst weg.",
                    };
                }
            }
        }
        return null;
    }

    const SUCHER = {
        "einzig-in-einheit": einzigInEinheit,
        "einzig-im-feld": einzigImFeld,
        "gebunden": gebunden,
        "paar-nackt": function (k) { return nackt(k, 2); },
        "paar-versteckt": function (k) { return versteckt(k, 2); },
        "drilling-nackt": function (k) { return nackt(k, 3); },
        "drilling-versteckt": function (k) { return versteckt(k, 3); },
        "x-wing": xWing,
    };

    function naechsterSchritt(stand, kand) {
        const k = kand || kandidaten(stand);
        for (const [technik] of REIHENFOLGE) {
            const s = SUCHER[technik](k);
            if (s) { s.technik = technik; return s; }
        }
        return null;
    }

    // Stufe = schwerster noetiger Schritt. null, wenn man raten muesste.
    function bewerte(stand) {
        const feld = Array.from(stand), k = kandidaten(stand), stufen = ["leicht", "mittel", "schwer"];
        let hoechste = 0;
        while (feld.includes("0")) {
            const s = naechsterSchritt("", k);
            if (!s) return null;
            const stufe = REIHENFOLGE.find(function (r) { return r[0] === s.technik; })[1];
            hoechste = Math.max(hoechste, stufen.indexOf(stufe));
            if (s.setzt) {
                const i = s.setzt.feld;
                feld[i] = String(s.setzt.zahl);
                k[i] = 0;
                NACHBARN[i].forEach(function (j) { k[j] &= ~bit(s.setzt.zahl); });
            }
            s.streicht.forEach(function (x) { k[x.feld] &= ~bit(x.zahl); });
        }
        return konflikte(feld.join("")).length ? null : stufen[hoechste];
    }

    // ---------------------------------------------------------------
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

    // Aendert nur das Aussehen: Zahlen tauschen, Reihen innerhalb der Bloecke
    // und ganze Blockreihen tauschen, spiegeln. Denkschritte bleiben gleich.
    function wandle(raetsel, zufall) {
        const ziffer = [0].concat(mische([1, 2, 3, 4, 5, 6, 7, 8, 9], zufall));
        const reihen = function () {
            return mische([0, 1, 2], zufall).flatMap(function (b) {
                return mische([0, 1, 2], zufall).map(function (r) { return b * 3 + r; });
            });
        };
        const z = reihen(), s = reihen(), kippen = zufall() < 0.5;
        const um = function (text) {
            let raus = "";
            for (let i = 0; i < 81; i++) {
                const a = z[zeileVon(i)], b = s[spalteVon(i)];
                raus += ziffer[+text[kippen ? b * 9 + a : a * 9 + b]];
            }
            return raus;
        };
        return { stand: um(raetsel.stand), loesung: um(raetsel.loesung) };
    }

    const SudokuLogik = {
        NACHBARN: NACHBARN, bit: bit, loesungen: loesungen, konflikte: konflikte, kandidaten: kandidaten,
        naechsterSchritt: naechsterSchritt, bewerte: bewerte, wandle: wandle, zufallAus: zufallAus, mische: mische,
    };
    globalThis.SudokuLogik = SudokuLogik;
    if (typeof module !== "undefined" && module.exports) module.exports = SudokuLogik;
})();
