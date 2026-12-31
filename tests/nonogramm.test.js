const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../nonogramm-logik.js');
const V = require('../nonogramm-vorrat.js');

const text = bild => bild.replace(/ /g, '').replace(/\./g, '0').replace(/#/g, '1');

test('hinweise und zustand', () => {
    assert.deepEqual(L.hinweise(text('#.. .## ...')), [[1], [2], [], [1], [1], [1]]);
    assert.equal(L.zustand([2], '..1..'), 'offen');
    assert.equal(L.zustand([2], '.11..'), 'passt');
    assert.equal(L.zustand([2], '111..'), 'falsch');
    assert.equal(L.zustand([2], '10...'), 'falsch');
    assert.equal(L.zustand([], '.....'), 'passt');
});

test('geloest: Kreuze sind egal', () => {
    assert.ok(L.geloest('1..0', '1000'));
    assert.ok(!L.geloest('....', '1000'));
    assert.ok(!L.geloest('11..', '1000'));
});

test('Denkschritte: Ueberlappung, volle Reihe, fertige Reihe', () => {
    const leer = '.'.repeat(100), z = Array.from({ length: 20 }, () => [1]);
    let s = L.naechsterSchritt(leer, [[8], ...z.slice(1)]);
    assert.deepEqual(s.felder, [2, 3, 4, 5, 6, 7]);
    assert.equal(s.werte, '111111');
    assert.match(s.text, /^Zeile 1: /);
    s = L.naechsterSchritt(leer, [...z.slice(0, 12), [4, 5], ...z.slice(13)]);
    assert.equal(s.reihe, 12);
    assert.equal(s.werte, '1111011111');
    s = L.naechsterSchritt('1' + '.'.repeat(99), z);
    assert.equal(s.werte, '000000000');
    assert.equal(L.naechsterSchritt(leer, z), null);
});

for (const [stufe, n] of [['leicht', 8], ['mittel', 10], ['schwer', 12]]) {
    test('Motive ' + stufe + ': 30, verschieden, ohne Raten loesbar, auch gespiegelt', () => {
        assert.equal(V[stufe].length, 30);
        assert.equal(new Set(V[stufe].map(m => m[0])).size, 30);
        assert.equal(new Set(V[stufe].map(m => m[1])).size, 30);
        for (const [name, bild] of V[stufe]) {
            const loesung = text(bild), stand = '.'.repeat(n * n);
            assert.equal(loesung.length, n * n, name);
            for (const zufall of [() => 0, () => 0.9]) {
                const w = L.wandle({ stand, loesung, name }, zufall);
                assert.equal(w.name, name);
                assert.equal(L.loese(L.hinweise(w.loesung), w.stand), w.loesung, name);
            }
            assert.ok(Math.max(...L.hinweise(loesung).map(h => h.length)) <= 5, name);
        }
    });
}
