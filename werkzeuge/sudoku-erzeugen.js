/*
  Erzeugt sudoku-vorrat.js: je Stufe 200 eigene Raetsel mit genau einer
  Loesung, ohne Raten loesbar. Aufruf: node werkzeuge/sudoku-erzeugen.js
  Zum Messen: node werkzeuge/sudoku-erzeugen.js schwer 5

  Achtung: Ein neuer Vorrat aendert auch vergangene Tagesraetsel. Nach dem
  Livegang deshalb nicht mehr einfach neu erzeugen (siehe tagesraetsel.js).
*/
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const L = require('../sudoku-logik.js');

const JE_STUFE = 200;
// So viele Zahlen bleiben mindestens stehen - ein leichtes Raetsel soll sich
// auch leicht anfuehlen.
const VORGABEN = { leicht: 36, mittel: 27, schwer: 22 };
const PLAETZE = Array.from({ length: 81 }, (_, i) => i);

function vollesGitter(zufall) {
    // Drei unabhaengige Bloecke auf der Diagonale fuellen, Rest ergaenzen,
    // danach Reihen und Zahlen mischen, sonst gleichen sich die Gitter.
    const f = new Array(81).fill('0');
    for (const start of [0, 30, 60]) {
        L.mische([1, 2, 3, 4, 5, 6, 7, 8, 9], zufall).forEach((z, n) => {
            f[start + Math.floor(n / 3) * 9 + n % 3] = String(z);
        });
    }
    const loesung = L.loesungen(f.join(''), 1)[0];
    return L.wandle({ stand: loesung, loesung }, zufall).loesung;
}

function erzeuge(ziel, menge, teil) {
    const zufall = L.zufallAus('it-wolf-sudoku-1-' + ziel + '-' + teil);
    const raus = [], gesehen = new Set(), arten = {}, start = Date.now();
    while (raus.length < menge) {
        const loesung = vollesGitter(zufall), f = loesung.split('');
        let uebrig = 81;
        // Punktsymmetrisch ausduennen, solange die Loesung eindeutig bleibt.
        for (const i of L.mische(PLAETZE, zufall)) {
            const j = 80 - i, paar = i === j ? [i] : [i, j];
            if (f[i] === '0' || uebrig - paar.length < VORGABEN[ziel]) continue;
            paar.forEach(p => { f[p] = '0'; });
            if (L.loesungen(f.join('')).length === 1) uebrig -= paar.length;
            else paar.forEach(p => { f[p] = loesung[p]; });
        }
        const stand = f.join(''), stufe = L.bewerte(stand);
        arten[stufe] = (arten[stufe] || 0) + 1;
        if (stufe !== ziel || gesehen.has(stand)) continue;
        gesehen.add(stand);
        raus.push([stand, loesung]);
    }
    console.error(ziel + ': ' + raus.length + ' Raetsel in ' + ((Date.now() - start) / 1000).toFixed(1) + ' s, geprueft ' + JSON.stringify(arten));
    return raus;
}

function schreibe(vorrat) {
    const text = '/* Erzeugt von werkzeuge/sudoku-erzeugen.js - nicht von Hand aendern. */\n'
        + 'globalThis.SUDOKU_VORRAT = {\n'
        + Object.entries(vorrat).map(([s, v]) => s + ': [\n' + v.map(r => JSON.stringify(r)).join(',\n') + '\n]').join(',\n')
        + '\n};\nif (typeof module !== "undefined" && module.exports) module.exports = globalThis.SUDOKU_VORRAT;\n';
    fs.writeFileSync(path.join(__dirname, '..', 'sudoku-vorrat.js'), text);
    console.log(text.length + ' Zeichen geschrieben');
}

if (process.argv[2]) {
    process.stdout.write(JSON.stringify(erzeuge(process.argv[2], +process.argv[3] || JE_STUFE, process.argv[4] || 0)));
} else {
    // Schwere Raetsel sind selten (etwa eins von 270 Versuchen), deshalb
    // teilen sich mehrere Prozesse die Arbeit, jeder mit eigener Saat.
    const TEILE = { leicht: 1, mittel: 1, schwer: 5 };
    const lauf = (stufe, menge, teil) => new Promise((ja, nein) => {
        execFile(process.execPath, [__filename, stufe, menge, teil], { maxBuffer: 1e8 }, (fehler, aus, meldung) => {
            process.stderr.write(meldung);
            if (fehler) nein(fehler); else ja(JSON.parse(aus));
        });
    });
    Promise.all(Object.keys(VORGABEN).map(async s => {
        const listen = await Promise.all(Array.from({ length: TEILE[s] }, (_, i) => lauf(s, JE_STUFE / TEILE[s], i)));
        return [s, listen.flat()];
    })).then(paare => schreibe(Object.fromEntries(paare)));
}
