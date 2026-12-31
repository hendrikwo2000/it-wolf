/*
  Muehle ohne Oberflaeche: Regeln und Computergegner.

  Diese Datei liegt zweimal, Zeichen fuer Zeichen gleich: hier und als
  spiele-server/src/muehle-logik.js (der Server ist Schiedsrichter). Nach einer
  Aenderung kopieren und beides veroeffentlichen; ein Test vergleicht sie.

  Punkte: drei Ringe zu acht, aussen zuerst. Nummer = ring * 8 + stelle, die
  Stelle laeuft im Uhrzeigersinn ab der Ecke oben links (gerade = Ecke,
  ungerade = Kantenmitte; nur die Mitten sind mit dem Nachbarring verbunden).

  Partie: { brett: 24 x (-1 leer | 0 | 1), hand: [n, n], amZug, ruhe, gesehen,
  letzter, muehle }. Zug: [von, nach, schlag], von -1 beim Setzen, schlag -1
  ohne Muehle.
*/
(function () {
    "use strict";

    const RUHE_GRENZE = 60;         // Zuege beider zusammen ohne Muehle

    const NACHBARN = [], MUEHLEN = [];
    for (let i = 0; i < 24; i++) {
        const ring = i >> 3, s = i & 7, n = [ring * 8 + (s + 7) % 8, ring * 8 + (s + 1) % 8];
        if (s % 2 && ring > 0) n.push(i - 8);
        if (s % 2 && ring < 2) n.push(i + 8);
        NACHBARN.push(n);
        if (s % 2 === 0) MUEHLEN.push([i, i + 1, ring * 8 + (s + 2) % 8]);
        else if (ring === 0) MUEHLEN.push([i, i + 8, i + 16]);
    }
    const DURCH = NACHBARN.map(function (_, i) { return MUEHLEN.filter(function (m) { return m.includes(i); }); });

    function neuePartie(starter) {
        return { brett: new Array(24).fill(-1), hand: [9, 9], amZug: starter || 0, ruhe: 0, gesehen: [], letzter: null, muehle: [] };
    }

    function aufBrett(brett, p) {
        let n = 0;
        for (let i = 0; i < 24; i++) if (brett[i] === p) n++;
        return n;
    }

    // Steht auf Punkt i ein Stein von p in einer Muehle?
    function inMuehle(brett, i, p) {
        for (const m of DURCH[i]) if (brett[m[0]] === p && brett[m[1]] === p && brett[m[2]] === p) return true;
        return false;
    }

    // Steine von p, die der andere nehmen darf
    function schlagbar(brett, p) {
        const alle = [], frei = [];
        for (let i = 0; i < 24; i++) {
            if (brett[i] !== p) continue;
            alle.push(i);
            if (!inMuehle(brett, i, p)) frei.push(i);
        }
        return frei.length ? frei : alle;
    }

    function zuege(brett, hand, p) {
        const liste = [];
        let beute = null;
        const dazu = function (von, nach) {
            if (von >= 0) brett[von] = -1;
            brett[nach] = p;
            const zu = inMuehle(brett, nach, p);
            brett[nach] = -1;
            if (von >= 0) brett[von] = p;
            if (zu && !beute) beute = schlagbar(brett, 1 - p);
            if (zu && beute.length) for (const x of beute) liste.push([von, nach, x]);
            else liste.push([von, nach, -1]);
        };
        if (hand[p] > 0) {
            for (let i = 0; i < 24; i++) if (brett[i] === -1) dazu(-1, i);
            return liste;
        }
        const springt = aufBrett(brett, p) === 3;
        for (let i = 0; i < 24; i++) {
            if (brett[i] !== p) continue;
            if (springt) { for (let j = 0; j < 24; j++) if (brett[j] === -1) dazu(i, j); }
            else for (const j of NACHBARN[i]) if (brett[j] === -1) dazu(i, j);
        }
        return liste;
    }

    // Fuehrt den Zug aus. null, wenn er nicht erlaubt ist, sonst { ende }:
    // null oder { sieger: 0 | 1 | -1, grund: steine | eingesperrt | stellung | ruhe }.
    function ziehe(sp, p, zug) {
        if (p !== sp.amZug || !Array.isArray(zug) || zug.length !== 3) return null;
        if (!zuege(sp.brett, sp.hand, p).some(function (z) { return z[0] === zug[0] && z[1] === zug[1] && z[2] === zug[2]; })) return null;
        const g = 1 - p, brett = sp.brett;
        if (zug[0] >= 0) brett[zug[0]] = -1; else sp.hand[p]--;
        brett[zug[1]] = p;
        sp.muehle = [];
        DURCH[zug[1]].forEach(function (m) {
            if (m.every(function (i) { return brett[i] === p; })) sp.muehle = sp.muehle.concat(m);
        });
        if (zug[2] >= 0) brett[zug[2]] = -1;
        sp.letzter = zug.slice();
        sp.amZug = g;
        // Nach Setzen oder Schlagen kann keine alte Stellung wiederkommen
        if (zug[0] < 0 || zug[2] >= 0) sp.gesehen = [];
        sp.ruhe = zug[0] < 0 || sp.muehle.length ? 0 : sp.ruhe + 1;
        const stellung = brett.map(function (x) { return x + 1; }).join("") + g;
        sp.gesehen.push(stellung);

        if (sp.hand[g] + aufBrett(brett, g) < 3) return { ende: { sieger: p, grund: "steine" } };
        if (!zuege(brett, sp.hand, g).length) return { ende: { sieger: p, grund: "eingesperrt" } };
        if (sp.gesehen.filter(function (x) { return x === stellung; }).length >= 3) return { ende: { sieger: -1, grund: "stellung" } };
        if (sp.ruhe >= RUHE_GRENZE) return { ende: { sieger: -1, grund: "ruhe" } };
        return { ende: null };
    }

    // ---------------------------------------------------------------
    // Computer: Alpha-Beta-Suche, Zug fuer Zug tiefer, bis Tiefe oder Zeit
    // erreicht ist. Schwer merkt sich schon berechnete Stellungen.

    const STUFEN = {
        einfach: { tiefe: 1, patzer: 0.25 },
        mittel: { tiefe: 3 },
        schwer: { tiefe: 30, zeit: 200 },
    };
    const SIEG = 10000;
    const UM = {};                  // Zeichen fuer "Zeit ist um"
    const PLAETZE = 1 << 17;
    let merk = null, ende = 0, knoten = 0;

    function legeMerkAn() {
        const wuerfel = function () { return (Math.random() * 4294967296) | 0; };
        const reihe = function (n) { return Int32Array.from({ length: n }, wuerfel); };
        merk = { a: reihe(48), b: reihe(48), hand: reihe(20), handB: reihe(20), schl: new Int32Array(PLAETZE), wert: new Int32Array(PLAETZE), info: new Int32Array(PLAETZE), zug: new Int32Array(PLAETZE) };
    }

    // Aus Sicht von p, der am Zug ist
    function bewerte(brett, hand, p) {
        let summe = 0;
        for (let q = 0; q < 2; q++) {
            const setzt = hand[q] > 0;
            let steine = hand[q], frei = 0, fest = 0, wert = 0;
            for (let i = 0; i < 24; i++) {
                if (brett[i] !== q) continue;
                steine++;
                let luft = 0;
                for (const j of NACHBARN[i]) if (brett[j] === -1) luft++;
                frei += luft;
                if (!luft) fest++;
                wert += NACHBARN[i].length;
            }
            const springt = !setzt && steine === 3;
            let droht = 0;
            for (const m of MUEHLEN) {
                let eigen = 0, loch = -1, zu = false;
                for (const i of m) { if (brett[i] === q) eigen++; else if (brett[i] === -1) loch = i; else zu = true; }
                if (zu) continue;
                if (eigen === 3) {
                    wert += 18;
                    // Zwickmuehle: ein Stein kann raus, wieder rein oder in eine zweite
                    for (const i of m) for (const j of NACHBARN[i]) if (brett[j] === -1) { wert += 9; if (kannSchliessen(brett, q, j, i)) wert += 90; }
                } else if (eigen === 2) {
                    wert += 8;
                    if (setzt || springt || kannSchliessen(brett, q, loch, -1, m)) droht++;
                }
            }
            // Wer dran ist, schliesst sofort; sonst zaehlen erst zwei Drohungen
            if (droht) wert += q === p ? 95 : droht > 1 ? 70 : 12;
            if (!springt) wert += frei * (setzt ? 3 : 6) - fest * (setzt ? 8 : 14);
            wert += steine * 110;
            summe += q === p ? wert : -wert;
        }
        return summe;
    }

    // Kommt ein Stein von q auf den leeren Punkt "ziel" und schliesst dort eine
    // Muehle? Mit "von": genau dieser Stein. Mit "reihe": diese Muehle.
    function kannSchliessen(brett, q, ziel, von, reihe) {
        for (const m of DURCH[ziel]) {
            if (reihe && m !== reihe) continue;
            let andere = 0;
            for (const i of m) if (i !== ziel && i !== von && brett[i] === q) andere++;
            if (andere < 2) continue;
            if (von >= 0) return true;
            for (const j of NACHBARN[ziel]) if (brett[j] === q && !m.includes(j)) return true;
        }
        return false;
    }

    function suche(brett, hand, p, tiefe, alpha, beta, weg) {
        if ((++knoten & 255) === 0 && performance.now() > ende) throw UM;
        if (hand[p] + aufBrett(brett, p) < 3) return weg - SIEG;
        const liste = zuege(brett, hand, p);
        if (!liste.length) return weg - SIEG;
        if (tiefe <= 0) return bewerte(brett, hand, p);

        // Bekannte Stellung?
        let h = merk.hand[hand[0]] ^ merk.hand[10 + hand[1]] ^ p, h2 = merk.handB[hand[0]] ^ merk.handB[10 + hand[1]] ^ p;
        for (let i = 0; i < 24; i++) if (brett[i] >= 0) { h ^= merk.a[i * 2 + brett[i]]; h2 ^= merk.b[i * 2 + brett[i]]; }
        const platz = h & (PLAETZE - 1), alt = alpha;
        let zuerst = -1;
        if (merk.schl[platz] === h2 && merk.info[platz]) {
            zuerst = merk.zug[platz];
            const art = merk.info[platz] & 3, w = merk.wert[platz];
            if (merk.info[platz] >> 2 >= tiefe && Math.abs(w) < SIEG - 100
                && (art === 1 || (art === 2 && w >= beta) || (art === 3 && w <= alpha))) return w;
        }
        const nummer = function (z) { return (z[0] + 1) * 625 + z[1] * 25 + z[2] + 1; };
        const rang = function (z) { return nummer(z) === zuerst ? 100 : (z[2] >= 0 ? 10 : 0) + NACHBARN[z[1]].length; };
        if (tiefe > 1 || zuerst >= 0) liste.sort(function (x, y) { return rang(y) - rang(x); });

        let best = -Infinity, bester = null;
        for (const z of liste) {
            const wert = -probiere(brett, hand, p, z, tiefe - 1, -beta, -alpha, weg + 1);
            if (wert > best) { best = wert; bester = z; }
            if (best > alpha) alpha = best;
            if (alpha >= beta) break;
        }
        merk.schl[platz] = h2;
        merk.wert[platz] = best;
        merk.info[platz] = tiefe * 4 + (best >= beta ? 2 : best <= alt ? 3 : 1);
        merk.zug[platz] = nummer(bester);
        return best;
    }

    // Zug ausfuehren, dahinter suchen, zuruecknehmen (auch wenn die Zeit um ist)
    function probiere(brett, hand, p, z, tiefe, alpha, beta, weg) {
        if (z[0] >= 0) brett[z[0]] = -1; else hand[p]--;
        brett[z[1]] = p;
        if (z[2] >= 0) brett[z[2]] = -1;
        try {
            return suche(brett, hand, 1 - p, tiefe, alpha, beta, weg);
        } finally {
            if (z[2] >= 0) brett[z[2]] = 1 - p;
            brett[z[1]] = -1;
            if (z[0] >= 0) brett[z[0]] = p; else hand[p]++;
        }
    }

    // Bester Zug fuer den, der dran ist. "zeit" (ms) nur zum Testen.
    function besterZug(sp, stufe, zeit) {
        const s = STUFEN[stufe], p = sp.amZug, brett = sp.brett.slice(), hand = sp.hand.slice();
        let liste = zuege(brett, hand, p);
        for (let i = liste.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const t = liste[i]; liste[i] = liste[j]; liste[j] = t;
        }
        if (s.patzer && Math.random() < s.patzer) return liste[0];
        if (!merk) legeMerkAn();
        merk.info.fill(0);
        ende = performance.now() + (zeit || s.zeit || 1500);
        // Wie oft stand diese Stellung schon da? Wiederholen heisst Remis.
        const schon = liste.map(function (z) {
            if (z[0] < 0 || z[2] >= 0) return 0;
            const b = brett.slice();
            b[z[0]] = -1; b[z[1]] = p;
            const stellung = b.map(function (x) { return x + 1; }).join("") + (1 - p);
            return sp.gesehen.filter(function (x) { return x === stellung; }).length;
        });
        let folge = liste.map(function (z, i) { return { z: z, schon: schon[i], wert: 0 }; });
        try {
            for (let t = 1; t <= s.tiefe; t++) {
                let alpha = -Infinity;
                const runde = [];
                for (const k of folge) {
                    let wert = k.schon >= 2 ? 0 : -probiere(brett, hand, p, k.z, t - 1, -Infinity, -alpha, 1);
                    if (k.schon === 1 && wert > 0) wert = Math.floor(wert / 2);
                    runde.push({ z: k.z, schon: k.schon, wert: wert });
                    if (wert > alpha) alpha = wert;
                }
                runde.sort(function (x, y) { return y.wert - x.wert; });
                folge = runde;
                besterZug.tiefe = t;
                if (Math.abs(alpha) > SIEG - 100) break;
            }
        } catch (e) {
            if (e !== UM) throw e;
        }
        return folge[0].z;
    }

    const MuehleLogik = {
        NACHBARN: NACHBARN, MUEHLEN: MUEHLEN, RUHE_GRENZE: RUHE_GRENZE, STUFEN: STUFEN,
        neuePartie: neuePartie, aufBrett: aufBrett, schlagbar: schlagbar, zuege: zuege, ziehe: ziehe, besterZug: besterZug,
    };
    globalThis.MuehleLogik = MuehleLogik;
    if (typeof module !== "undefined" && module.exports) module.exports = MuehleLogik;
})();
