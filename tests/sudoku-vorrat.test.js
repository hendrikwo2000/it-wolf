const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../sudoku-logik.js');
const V = require('../sudoku-vorrat.js');

test('Vorrat: je Stufe 200, eindeutig, richtig eingestuft, keine Doppelten', () => {
    const alle = new Set();
    for (const stufe of ['leicht', 'mittel', 'schwer']) {
        assert.equal(V[stufe].length, 200);
        for (const [stand, loesung] of V[stufe]) {
            assert.deepEqual(L.loesungen(stand), [loesung]);
            assert.equal(L.bewerte(stand), stufe);
            alle.add(stand);
        }
    }
    assert.equal(alle.size, 600);
});

test('Umwandeln erhaelt die Stufe auch bei mittel und schwer', () => {
    for (const stufe of ['mittel', 'schwer']) for (let i = 0; i < 60; i++) {
        const [stand, loesung] = V[stufe][i];
        const w = L.wandle({ stand, loesung }, L.zufallAus(stufe + i));
        assert.deepEqual(L.loesungen(w.stand), [w.loesung]);
        assert.equal(L.bewerte(w.stand), stufe);
    }
});
