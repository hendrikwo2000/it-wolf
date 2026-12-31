/*
  Erzeugt binaer-vorrat.js: je Stufe 200 eigene Binaer-Raetsel, ohne Raten
  loesbar und damit eindeutig. Aufruf: node werkzeuge/binaer-erzeugen.js
  Zum Messen: node werkzeuge/binaer-erzeugen.js schwer 5

  Achtung: Ein neuer Vorrat aendert auch vergangene Tagesraetsel. Nach dem
  Livegang deshalb nicht mehr einfach neu erzeugen (siehe tagesraetsel.js).
*/
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const L = require('../binaer-logik.js');
const Z = require('../zufall.js');

const JE_STUFE = 200;
const GROESSE = { leicht: 6, mittel: 8, schwer: 10 };
const TEILE = { leicht: 1, mittel: 2, schwer: 8 };

// Fuellt Zeile fuer Zeile zufaellig; jede Spalte muss sich noch zu einem
// erlaubten Muster ergaenzen lassen.
function vollesGitter(n, zufall) {
    const muster = L.muster(n);
    return (function weiter(zeilen, spalten) {
        if (zeilen.length === n) return new Set(spalten).size === n ? zeilen.join('') : null;
        for (const z of Z.mische(muster, zufall)) {
            if (zeilen.includes(z)) continue;
            const neu = spalten.map((s, c) => s + z[c]);
            if (!neu.every(s => muster.some(m => m.startsWith(s)))) continue;
            const fertig = weiter(zeilen.concat(z), neu);
            if (fertig) return fertig;
        }
        return null;
    })([], new Array(n).fill(''));
}

function erzeuge(ziel, menge, teil) {
    const n = GROESSE[ziel], zufall = Z.zufallAus('it-wolf-binaer-1-' + ziel + '-' + teil);
    const raus = [], gesehen = new Set(), start = Date.now();
    let versuche = 0;
    while (raus.length < menge) {
        versuche++;
        const loesung = vollesGitter(n, zufall);
        let stand = loesung;
        // Zahl fuer Zahl wegnehmen, solange die erlaubten Denkschritte reichen.
        for (const i of Z.mische(Array.from({ length: n * n }, (_, i) => i), zufall)) {
            const neu = stand.slice(0, i) + '.' + stand.slice(i + 1);
            if (L.bewerte(neu, ziel)) stand = neu;
        }
        if (L.bewerte(stand) !== ziel || gesehen.has(stand)) continue;
        gesehen.add(stand);
        raus.push([stand, loesung]);
    }
    const vorgaben = raus.reduce((s, r) => s + r[0].replace(/\./g, '').length, 0) / raus.length;
    console.error(ziel + ' ' + teil + ': ' + raus.length + ' aus ' + versuche + ' Versuchen, ' + vorgaben.toFixed(1) + ' Vorgaben, ' + ((Date.now() - start) / 1000).toFixed(1) + ' s');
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
    Promise.all(Object.keys(GROESSE).map(async s => {
        const listen = await Promise.all(Array.from({ length: TEILE[s] }, (_, i) => lauf(s, JE_STUFE / TEILE[s], i)));
        return s + ': [\n' + listen.flat().map(r => JSON.stringify(r)).join(',\n') + '\n]';
    })).then(teile => {
        const text = '/* Erzeugt von werkzeuge/binaer-erzeugen.js - nicht von Hand aendern. */\n'
            + 'globalThis.BINAER_VORRAT = {\n' + teile.join(',\n')
            + '\n};\nif (typeof module !== "undefined" && module.exports) module.exports = globalThis.BINAER_VORRAT;\n';
        fs.writeFileSync(path.join(__dirname, '..', 'binaer-vorrat.js'), text);
        console.log(text.length + ' Zeichen geschrieben');
    });
}
