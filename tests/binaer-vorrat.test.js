const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../binaer-logik.js');
const Z = require('../zufall.js');
const V = require('../binaer-vorrat.js');

for (const [stufe, n] of [['leicht', 6], ['mittel', 8], ['schwer', 10]]) {
    test('Vorrat ' + stufe + ': 200, eindeutig, richtig eingestuft, auch umgewandelt', () => {
        assert.equal(V[stufe].length, 200);
        assert.equal(new Set(V[stufe].map(r => r[0])).size, 200);
        V[stufe].forEach(([stand, loesung], i) => {
            assert.equal(stand.length, n * n);
            assert.deepEqual(L.verstoesse(loesung), []);
            assert.deepEqual(L.loesungen(stand), [loesung]);
            assert.equal(L.bewerte(stand), stufe);
            if (i % 4) return;
            const w = L.wandle({ stand, loesung }, Z.zufallAus(stufe + i));
            assert.deepEqual(L.loesungen(w.stand), [w.loesung]);
            assert.equal(L.bewerte(w.stand), stufe);
        });
    });
}

test('jeder Tipp im schweren Raetsel stimmt mit der Loesung ueberein', () => {
    const arten = new Set();
    for (const [start, loesung] of V.schwer.slice(0, 40)) {
        let s = start;
        while (s.includes('.')) {
            const t = L.naechsterSchritt(s);
            arten.add(t.technik);
            assert.equal(String(t.setzt.zahl), loesung[t.setzt.feld]);
            assert.ok(t.grund.length > 0);
            s = s.slice(0, t.setzt.feld) + t.setzt.zahl + s.slice(t.setzt.feld + 1);
        }
    }
    assert.equal(arten.size, 5);
});
