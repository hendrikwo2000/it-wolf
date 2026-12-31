/*
  Gatter-Raetsel ohne Oberflaeche: Schaltung rechnen, Messungen pruefen,
  loesen, naechsten Denkschritt finden, umwandeln. Laeuft im Browser
  (GatterLogik) und in Node.

  Ein Stand ist eine Zeichenkette mit einem Zeichen je Gatter: 1 bis 5 fuer die
  Gatterart (siehe ARTEN), "." fuer leer. Der Plan dazu bleibt fest:
    ein      Anzahl Eingaenge; Leitung 0 bis ein-1 sind die Eingaenge,
             Leitung ein+i ist der Ausgang von Gatter i
    spalten  Gatter je Spalte, von links nach rechts
    g        je Gatter die beiden Leitungen am Eingang
    sicht    gemessene Leitungen: erst die Lampen, dann die Pruefpunkte
    arten    es kommen die Arten 1 bis `arten` vor
    mess     je Messung [Werte der Eingaenge, Werte der gemessenen Leitungen]
*/
(function () {
    "use strict";

    const imNode = typeof module !== "undefined" && module.exports;
    const Z = imNode ? require("./zufall.js") : globalThis.Zufall;

    const ARTEN = {
        1: { name: "UND", symbol: "&", kreis: false, f: function (a, b) { return a & b; }, satz: "1, wenn beide Eingänge 1 sind" },
        2: { name: "ODER", symbol: "≥1", kreis: false, f: function (a, b) { return a | b; }, satz: "1, wenn mindestens ein Eingang 1 ist" },
        3: { name: "XOR", symbol: "=1", kreis: false, f: function (a, b) { return a ^ b; }, satz: "1, wenn genau ein Eingang 1 ist" },
        4: { name: "NAND", symbol: "&", kreis: true, f: function (a, b) { return 1 - (a & b); }, satz: "umgekehrtes UND: 0, wenn beide Eingänge 1 sind" },
        5: { name: "NOR", symbol: "≥1", kreis: true, f: function (a, b) { return 1 - (a | b); }, satz: "umgekehrtes ODER: 1, wenn beide Eingänge 0 sind" },
    };
    const bit = function (z) { return 1 << (z - 1); };
    const ausMaske = function (m) { return [1, 2, 3, 4, 5].filter(function (z) { return m & bit(z); }); };
    const einzeln = function (m) { return m !== 0 && (m & (m - 1)) === 0; };
    const namen = function (m) { return ausMaske(m).map(function (z) { return ARTEN[z].name; }); };
    const reihe = function (l, wort) { return l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " " + wort + " " + l[l.length - 1]; };

    function leitungName(plan, l) {
        if (l < plan.ein) return "Eingang " + "ABCD"[l];
        return "Gatter " + (l - plan.ein + 1);
    }

    // Wert jeder Leitung bei einer Messung, null = noch unbekannt. Gemessene
    // Leitungen gelten immer, auch wenn das Gatter davor noch leer ist.
    function werte(plan, stand, m) {
        const w = Array.from(plan.mess[m][0], Number);
        plan.g.forEach(function (e, i) {
            const s = plan.sicht.indexOf(plan.ein + i);
            w.push(s >= 0 ? +plan.mess[m][1][s] : gerechnet(stand[i], w[e[0]], w[e[1]]));
        });
        return w;
    }
    function gerechnet(z, a, b) { return z === "." || a === null || b === null ? null : ARTEN[z].f(a, b); }

    // Messungen, denen die gesetzten Gatter sicher widersprechen.
    function verstoesse(plan, stand) {
        return plan.mess.map(function (_, m) { return m; }).filter(function (m) {
            const w = werte(plan, stand, m);
            return plan.g.some(function (e, i) {
                const r = gerechnet(stand[i], w[e[0]], w[e[1]]);
                return r !== null && r !== w[plan.ein + i];
            });
        });
    }

    // Probiert alle Belegungen durch: unabhaengig von den Denkschritten unten,
    // damit pruefen Erzeugung und Tests die Eindeutigkeit gegen.
    function loesungen(plan, stand, max) {
        const raus = [];
        (function weiter(s, i) {
            if (raus.length >= (max || 2)) return;
            if (i === s.length) { if (!verstoesse(plan, s).length) raus.push(s); return; }
            if (s[i] !== ".") { weiter(s, i + 1); return; }
            for (let z = 1; z <= plan.arten; z++) weiter(s.slice(0, i) + z + s.slice(i + 1), i + 1);
        })(stand, 0);
        return raus;
    }

    // ---------------------------------------------------------------
    // Denkschritte. Werte sind hier Masken: 1 = kann 0 sein, 2 = kann 1 sein.

    // Was ist an einem Gatter moeglich, wenn die drei Leitungen so stehen?
    function moeglich(kand, a, b, o) {
        const r = { arten: 0, a: 0, b: 0, o: 0 };
        ausMaske(kand).forEach(function (z) {
            [0, 1].forEach(function (x) {
                [0, 1].forEach(function (y) {
                    const e = ARTEN[z].f(x, y);
                    if (!(a >> x & 1) || !(b >> y & 1) || !(o >> e & 1)) return;
                    r.arten |= bit(z);
                    r.a |= 1 << x;
                    r.b |= 1 << y;
                    r.o |= 1 << e;
                });
            });
        });
        return r;
    }

    // Laesst bekannte Leitungen weg, die fuer eine Folgerung nicht noetig sind.
    function noetig(kand, w, leitungen, gilt) {
        const m = leitungen.map(function (l) { return w[l]; });
        leitungen.forEach(function (_, k) {
            if (m[k] === 3) return;
            const alt = m[k];
            m[k] = 3;
            if (!gilt(moeglich(kand, m[0], m[1], m[2]))) m[k] = alt;
        });
        return leitungen.filter(function (_, k) { return m[k] !== 3; });
    }

    // Verfolgt die Werte einer Messung durch den Plan. `grund[l]` sagt, an
    // welchem Gatter und woraus der Wert von Leitung l folgt. null, wenn sich
    // die Gatter widersprechen.
    function verfolge(plan, kand, m) {
        const w = new Array(plan.ein + plan.g.length).fill(3), grund = {};
        Array.from(plan.mess[m][0]).forEach(function (z, l) { w[l] = 1 << z; });
        plan.sicht.forEach(function (l, s) { w[l] = 1 << plan.mess[m][1][s]; });
        for (;;) {
            const neu = [];
            for (let i = 0; i < plan.g.length; i++) {
                const l = [plan.g[i][0], plan.g[i][1], plan.ein + i];
                const r = moeglich(kand[i], w[l[0]], w[l[1]], w[l[2]]);
                if (!r.arten) return null;
                ["a", "b", "o"].forEach(function (k, n) {
                    if (r[k] === w[l[n]] || neu.some(function (x) { return x.l === l[n]; })) return;
                    neu.push({ l: l[n], wert: r[k], g: { gatter: i, aus: noetig(kand[i], w, l, function (x) { return x[k] === r[k]; }) } });
                });
            }
            if (!neu.length) return { w: w, grund: grund };
            neu.forEach(function (x) { w[x.l] = x.wert; grund[x.l] = x.g; });
        }
    }

    // Alle Zwischenschritte zu den genannten Leitungen, in lesbarer Folge.
    function kette(v, leitungen) {
        const raus = [];
        (function geh(liste) {
            liste.forEach(function (l) {
                if (!v.grund[l] || raus.includes(l)) return;
                geh(v.grund[l].aus);
                raus.push(l);
            });
        })(leitungen);
        return raus;
    }

    function beschreibe(plan, kand, v, l) {
        const g = v.grund[l], i = g.gatter, e = plan.g[i], aus = plan.ein + i;
        const wert = function (x) { return g.aus.includes(x) ? String(v.w[x] >> 1) : null; };
        const arten = kand[i] !== (1 << plan.arten) - 1 ? " (" + reihe(namen(kand[i]), "oder") + ")" : "";
        const gatter = "Gatter " + (i + 1) + arten;
        const a = wert(e[0]), b = wert(e[1]), z = v.w[l] >> 1;
        const rein = a !== null && b !== null ? a + " und " + b : a !== null || b !== null ? "eine " + (a !== null ? a : b) : null;
        if (l === aus) return rein ? gatter + " bekommt " + rein + " und liefert dann sicher " + z + "." : gatter + " liefert " + z + ".";
        const teile = [];
        if (wert(aus) !== null) teile.push("liefert " + wert(aus));
        if (rein) teile.push("bekommt " + rein);
        return gatter + " " + teile.join(" und ") + ". Also muss von " + leitungName(plan, l) + " eine " + z + " kommen.";
    }

    // Beschreibt, was an einem Gatter anliegt: "bekommt 0 und 1 und liefert 1".
    function lage(plan, w, i, aus) {
        const e = plan.g[i].filter(function (l) { return aus.includes(l); }).map(function (l) { return w[l] >> 1; });
        const teile = [];
        if (e.length) teile.push("bekommt " + (e.length === 2 ? e.join(" und ") : "eine " + e[0]));
        if (aus.includes(plan.ein + i)) teile.push("soll " + (w[plan.ein + i] >> 1) + " liefern");
        return "Gatter " + (i + 1) + " " + teile.join(" und ");
    }

    function kandidaten(plan, stand, gestrichen) {
        return Array.from(stand, function (z, i) {
            return z !== "." ? bit(z) : ((1 << plan.arten) - 1) & ~(gestrichen ? gestrichen[i] : 0);
        });
    }

    function naechsterSchritt(plan, stand, gestrichen) {
        const kand = kandidaten(plan, stand, gestrichen);
        for (let i = 0; i < kand.length; i++) {
            if (stand[i] !== "." || !einzeln(kand[i])) continue;
            return { felder: [i], grund: [], setzt: { feld: i, zahl: ausMaske(kand[i])[0] },
                text: "Für Gatter " + (i + 1) + " bleibt nur noch " + namen(kand[i])[0] + " übrig." };
        }
        const verfolgt = plan.mess.map(function (_, m) { return verfolge(plan, kand, m); });
        let beste = null;
        verfolgt.forEach(function (v, m) {
            if (!v) return;
            plan.g.forEach(function (e, i) {
                if (einzeln(kand[i])) return;
                const l = [e[0], e[1], plan.ein + i];
                const rest = moeglich(kand[i], v.w[l[0]], v.w[l[1]], v.w[l[2]]).arten;
                if (rest === kand[i]) return;
                const aus = noetig(kand[i], v.w, l, function (x) { return x.arten === rest; });
                const k = kette(v, aus), note = k.length + (einzeln(rest) ? 0 : 0.5);
                if (!beste || note < beste.note) beste = { note: note, v: v, m: m, i: i, rest: rest, aus: aus, k: k };
            });
        });
        if (!beste) return null;
        const weg = kand[beste.i] & ~beste.rest;
        const saetze = beste.k.map(function (l) { return beschreibe(plan, kand, beste.v, l); });
        const i = beste.i, s = {
            felder: [i], messung: beste.m, laenge: beste.k.length,
            grund: Array.from(new Set(beste.k.map(function (l) { return beste.v.grund[l].gatter; }))).filter(function (x) { return x !== i; }),
        };
        let ende;
        if (einzeln(beste.rest)) {
            s.setzt = { feld: i, zahl: ausMaske(beste.rest)[0] };
            ende = "Also ist Gatter " + (i + 1) + " ein " + namen(beste.rest)[0] + ".";
        } else {
            s.streicht = ausMaske(weg).map(function (z) { return { feld: i, zahl: z }; });
            ende = "Übrig bleiben " + reihe(namen(beste.rest), "und") + ".";
        }
        s.text = "Messung " + (beste.m + 1) + ": " + saetze.concat(lage(plan, beste.v.w, i, beste.aus)).join(" ")
            + ". Das kann kein " + reihe(namen(weg), "oder") + ". " + ende;
        return s;
    }

    // Loest nur mit Denkschritten. null, wenn man raten muesste; sonst die
    // Loesung und die laengste Kette von Zwischenschritten vor einem Schluss.
    function bewerte(plan, stand) {
        const weg = Array.from(stand, function () { return 0; }), r = { laengste: 0, stand: stand };
        while (r.stand.includes(".")) {
            const s = naechsterSchritt(plan, r.stand, weg);
            if (!s) return null;
            r.laengste = Math.max(r.laengste, s.laenge || 0);
            if (s.setzt) r.stand = r.stand.slice(0, s.setzt.feld) + s.setzt.zahl + r.stand.slice(s.setzt.feld + 1);
            else s.streicht.forEach(function (x) { weg[x.feld] |= bit(x.zahl); });
        }
        return r;
    }

    // Eingaenge, Gatter einer Spalte und Messungen vertauschen: sieht anders
    // aus, denkt sich gleich.
    function wandle(raetsel, zufall) {
        const p = raetsel.plan, folge = function (n) { return Z.mische(Array.from({ length: n }, function (_, i) { return i; }), zufall); };
        const rein = folge(p.ein), gatter = [];
        p.spalten.forEach(function (n) {
            const ab = gatter.length;
            folge(n).forEach(function (i) { gatter.push(ab + i); });
        });
        // alt[neu] = vorher; neueNr dreht das um
        const alt = rein.concat(gatter.map(function (i) { return p.ein + i; }));
        const neueNr = function (l) { return alt.indexOf(l); };
        const lampen = p.spalten[p.spalten.length - 1];
        const s = p.sicht.map(function (l, i) { return { l: neueNr(l), i: i, pruef: i >= lampen }; })
            .sort(function (a, b) { return a.pruef - b.pruef || a.l - b.l; });
        const um = function (t) { return gatter.map(function (i) { return t[i]; }).join(""); };
        return {
            stand: um(raetsel.stand), loesung: um(raetsel.loesung),
            plan: {
                ein: p.ein, spalten: p.spalten, arten: p.arten,
                g: gatter.map(function (i) { return p.g[i].map(neueNr).sort(function (a, b) { return a - b; }); }),
                sicht: s.map(function (x) { return x.l; }),
                mess: Z.mische(p.mess, zufall).map(function (m) {
                    return [rein.map(function (i) { return m[0][i]; }).join(""), s.map(function (x) { return m[1][x.i]; }).join("")];
                }),
            },
        };
    }

    const GatterLogik = {
        ARTEN: ARTEN, bit: bit, werte: werte, verstoesse: verstoesse, loesungen: loesungen,
        naechsterSchritt: naechsterSchritt, bewerte: bewerte, wandle: wandle,
    };
    globalThis.GatterLogik = GatterLogik;
    if (imNode) module.exports = GatterLogik;
})();
