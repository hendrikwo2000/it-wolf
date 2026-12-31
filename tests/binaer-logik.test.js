const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../binaer-logik.js');

const leer = n => '.'.repeat(n * n);
const mit = (n, werte) => { const f = leer(n).split(''); for (const [i, z] of Object.entries(werte)) f[i] = String(z); return f.join(''); };
const zeile = (n, r, text) => leer(n).slice(0, r * n) + text + leer(n).slice((r + 1) * n);

test('verstoesse: drei gleiche, zu viele, gleiche Reihen', () => {
    assert.deepEqual(L.verstoesse(mit(6, { 0: 1, 1: 1, 2: 1 })), [0, 1, 2]);
    assert.deepEqual(L.verstoesse(mit(6, { 0: 0, 6: 0, 12: 0 })), [0, 6, 12]);
    assert.deepEqual(L.verstoesse(mit(6, { 0: 1, 1: 1, 3: 1, 4: 1 })), [0, 1, 3, 4]);
    assert.deepEqual(L.verstoesse('010101' + '......' + '010101' + '.'.repeat(18)), [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17]);
    assert.deepEqual(L.verstoesse(mit(6, { 0: 1, 1: 1, 3: 1 })), []);
});

test('Denkschritte: Technik, Feld und Zahl', () => {
    const pruefe = (stand, technik, feld, zahl) => {
        const s = L.naechsterSchritt(stand);
        assert.equal(s.technik, technik);
        assert.deepEqual(s.setzt, { feld, zahl });
        assert.ok(s.text.includes('eine ' + zahl), s.text);
    };
    pruefe(mit(6, { 1: 0, 2: 0 }), 'paar', 0, 1);
    pruefe(mit(6, { 6: 1, 12: 1 }), 'paar', 0, 0);
    pruefe(mit(6, { 0: 1, 2: 1 }), 'luecke', 1, 0);
    pruefe(zeile(6, 0, '1.0..1'), 'zwang', 1, 0);
    pruefe(zeile(6, 0, '0..1.0'), 'zwang', 1, 1);
});

test('voll und vergleich', () => {
    const v = L.naechsterSchritt(zeile(6, 0, '101..1'), ['voll']);
    assert.deepEqual(v.setzt, { feld: 3, zahl: 0 });
    // Zeile 0 fertig, Zeile 2 bis auf zwei Felder gleich: muss anders enden
    const g = '011001' + '......' + '0110..' + '.'.repeat(18);
    const s = L.naechsterSchritt(g, ['vergleich']);
    assert.equal(s.technik, 'vergleich');
    assert.deepEqual(s.setzt, { feld: 16, zahl: 1 });
    assert.ok(s.text.includes('Zeile 1'), s.text);
});

test('loesungen: leer mehrdeutig, Widerspruch keine', () => {
    assert.equal(L.loesungen(leer(6), 2).length, 2);
    assert.equal(L.loesungen(mit(6, { 0: 1, 1: 1, 2: 1 })).length, 0);
    for (const l of L.loesungen(leer(8), 5)) assert.deepEqual(L.verstoesse(l), []);
});

test('bewerte: leer nicht loesbar', () => assert.equal(L.bewerte(leer(6)), null));
