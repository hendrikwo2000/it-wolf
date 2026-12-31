/*
  Erzeugt gatter-vorrat.js: je Stufe 200 eigene Gatter-Raetsel, eindeutig und
  mit Denkschritten loesbar. Aufruf: node werkzeuge/gatter-erzeugen.js
  Zum Messen: node werkzeuge/gatter-erzeugen.js schwer 5

  Achtung: Ein neuer Vorrat aendert auch vergangene Tagesraetsel. Nach dem
  Livegang deshalb nicht mehr einfach neu erzeugen (siehe tagesraetsel.js).
*/
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const L = require('../gatter-logik.js');
const Z = require('../zufall.js');

const JE_STUFE = 200;
// kette: so viele Zwischenschritte braucht mindestens ein Schluss
const BAU = {
    leicht: { ein: 3, spalten: [2, 1], arten: 3, fest: 0, pruef: 0, kette: 0, mess: 5 },
    mittel: { ein: 3, spalten: [3, 2], arten: 4, fest: 1, pruef: 1, kette: 0, mess: 5 },
    schwer: { ein: 4, spalten: [3, 2, 1], arten: 5, fest: 1, pruef: 1, kette: 3, mess: 7 },
};
const TEILE = { leicht: 1, mittel: 1, schwer: 6 };

function schaltung(b, zufall) {
    const wahl = l => l[Math.floor(zufall() * l.length)], g = [];
    let vor = Array.from({ length: b.ein }, (_, i) => i), nr = b.ein;
    for (const n of b.spalten) {
        const paare = [];
        for (let i = 0; i < n; i++) {
            const a = wahl(vor), c = wahl(vor.filter(x => x !== a));
            paare.push([Math.min(a, c), Math.max(a, c)]);
        }
        // Jede Leitung wird gebraucht, keine zwei Gatter haengen gleich
        if (vor.some(v => !paare.flat().includes(v)) || (n > 1 && vor.length > 2 && new Set(paare.map(String)).size < n)) return null;
        g.push(...paare);
        vor = paare.map(() => nr++);
    }
    return { g, lampen: vor };
}

function erzeuge(stufe, menge, teil) {
    const b = BAU[stufe], zufall = Z.zufallAus('it-wolf-gatter-1-' + stufe + '-' + teil);
    const raus = [], gesehen = new Set(), start = Date.now();
    let versuche = 0, messungen = 0;
    while (raus.length < menge) {
        versuche++;
        const s = schaltung(b, zufall);
        if (!s) continue;
        const nr = s.g.map((_, i) => i);
        const loesung = nr.map(() => 1 + Math.floor(zufall() * b.arten)).join('');
        // Mindestens zwei verschiedene Arten, sonst wirkt es wie ein Versehen
        if (new Set(loesung).size < 2) continue;
        const fest = Z.mische(nr, zufall).slice(0, b.fest);
        const stand = nr.map(i => fest.includes(i) ? loesung[i] : '.').join('');
        const innen = nr.map(i => b.ein + i).filter(l => !s.lampen.includes(l));
        const sicht = s.lampen.concat(Z.mische(innen, zufall).slice(0, b.pruef).sort((x, y) => x - y));
        const plan = { ein: b.ein, spalten: b.spalten, arten: b.arten, g: s.g, sicht, mess: [] };
        for (let i = 0; i < 1 << b.ein; i++) {
            const w = Array.from({ length: b.ein }, (_, k) => i >> k & 1);
            const bits = w.join('');
            s.g.forEach((e, k) => w.push(L.ARTEN[loesung[k]].f(w[e[0]], w[e[1]])));
            plan.mess.push([bits, sicht.map(l => w[l]).join('')]);
        }
        const passt = p => L.bewerte(p, stand);
        if (!passt(plan)) continue;
        for (const m of Z.mische(plan.mess, zufall)) {
            const weniger = { ...plan, mess: plan.mess.filter(x => x !== m) };
            if (passt(weniger)) plan.mess = weniger.mess;
        }
        const r = passt(plan);
        if (r.laengste < b.kette || plan.mess.length > b.mess || r.stand !== loesung) continue;
        const name = JSON.stringify([stand, plan]);
        if (gesehen.has(name)) continue;
        gesehen.add(name);
        messungen += plan.mess.length;
        raus.push([stand, loesung, plan]);
    }
    console.error(`${stufe} ${teil}: ${menge} aus ${versuche} Versuchen, ${(messungen / menge).toFixed(1)} Messungen, ${((Date.now() - start) / 1000).toFixed(1)} s`);
    return raus;
}

if (process.argv[2]) {
    process.stdout.write(JSON.stringify(erzeuge(process.argv[2], +process.argv[3] || JE_STUFE, process.argv[4] || 0)));
} else {
    const lauf = (stufe, menge, teil) => new Promise((ja, nein) => {
        execFile(process.execPath, [__filename, stufe, menge, teil], { maxBuffer: 1e8 }, (fehler, aus, meldung) => {
            process.stderr.write(meldung);
            if (fehler) nein(fehler); else ja(JSON.parse(aus));
        });
    });
    Promise.all(Object.keys(BAU).map(async s => {
        const n = TEILE[s], menge = i => Math.floor(JE_STUFE * (i + 1) / n) - Math.floor(JE_STUFE * i / n);
        const listen = await Promise.all(Array.from({ length: n }, (_, i) => lauf(s, menge(i), i)));
        return s + ': [\n' + listen.flat().map(r => JSON.stringify(r)).join(',\n') + '\n]';
    })).then(teile => {
        const text = '/* Erzeugt von werkzeuge/gatter-erzeugen.js - nicht von Hand aendern. */\n'
            + 'globalThis.GATTER_VORRAT = {\n' + teile.join(',\n')
            + '\n};\nif (typeof module !== "undefined" && module.exports) module.exports = globalThis.GATTER_VORRAT;\n';
        fs.writeFileSync(path.join(__dirname, '..', 'gatter-vorrat.js'), text);
        console.log(text.length + ' Zeichen geschrieben');
    });
}
