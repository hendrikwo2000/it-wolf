const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../gatter-logik.js');

// Beispiel aus dem Entwurf: Gatter 1 ODER, 2 UND, 3 XOR
const plan = { ein: 3, spalten: [2, 1], arten: 3, g: [[0, 1], [1, 2], [3, 4]], sicht: [5], mess: [['100', '1'], ['001', '0'], ['111', '0']] };

test('jede Gatterart rechnet nach ihrer Wahrheitstabelle', () => {
    const tab = { 1: '0001', 2: '0111', 3: '0110', 4: '1110', 5: '1000' };
    for (const [z, soll] of Object.entries(tab)) {
        assert.equal([[0, 0], [0, 1], [1, 0], [1, 1]].map(([a, b]) => L.ARTEN[z].f(a, b)).join(''), soll);
    }
});

test('werte: leere Gatter lassen die Leitung offen, Gemessenes gilt', () => {
    assert.deepEqual(L.werte(plan, '...', 0), [1, 0, 0, null, null, 1]);
    assert.deepEqual(L.werte(plan, '21.', 0), [1, 0, 0, 1, 0, 1]);
});

test('verstoesse: erst wenn alle Gatter auf dem Weg gesetzt sind', () => {
    assert.deepEqual(L.verstoesse(plan, '1..'), []);
    assert.deepEqual(L.verstoesse(plan, '11.'), []);
    assert.deepEqual(L.verstoesse(plan, '112'), [0, 2]);
    assert.deepEqual(L.verstoesse(plan, '213'), []);
    // Pruefpunkt hinter Gatter 1: faellt schon ohne die uebrigen auf
    const p = { ...plan, sicht: [5, 3], mess: [['100', '11']] };
    assert.deepEqual(L.verstoesse(p, '1..'), [0]);
});

test('Beispiel: eindeutig, ohne Raten loesbar, Tipps stimmen', () => {
    assert.deepEqual(L.loesungen(plan, '...'), ['213']);
    const r = L.bewerte(plan, '...');
    assert.equal(r.stand, '213');
    const s = L.naechsterSchritt(plan, '.13', [0, 0, 0]);
    assert.equal(s.felder[0], 0);
    assert.match(s.text, /^Messung \d: .*Gatter 1 /);
});

test('mehrdeutig: mehrere Loesungen, kein Denkweg', () => {
    const p = { ...plan, mess: [['100', '1']] };
    assert.equal(L.loesungen(p, '...').length, 2);
    assert.equal(L.bewerte(p, '...'), null);
});

test('gestrichene Arten merkt sich der naechste Tipp', () => {
    const s = L.naechsterSchritt(plan, '...', [5, 0, 0]);
    assert.deepEqual(s.setzt, { feld: 0, zahl: 2 });
});
