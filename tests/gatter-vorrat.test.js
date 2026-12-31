const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../gatter-logik.js');
const Z = require('../zufall.js');
const V = require('../gatter-vorrat.js');

for (const [stufe, n, kette] of [['leicht', 3, 0], ['mittel', 5, 0], ['schwer', 6, 3]]) {
    test('Vorrat ' + stufe + ': 200, eindeutig, ohne Raten, auch umgewandelt', () => {
        assert.equal(V[stufe].length, 200);
        assert.equal(new Set(V[stufe].map(r => JSON.stringify(r))).size, 200);
        V[stufe].forEach(([stand, loesung, plan], i) => {
            const w = L.wandle({ stand, loesung, plan }, Z.zufallAus(stufe + i));
            for (const r of [{ stand, loesung, plan }, w]) {
                assert.equal(r.stand.length, n);
                assert.deepEqual(L.loesungen(r.plan, r.stand), [r.loesung]);
                const b = L.bewerte(r.plan, r.stand);
                assert.equal(b.stand, r.loesung);
                assert.ok(b.laengste >= kette);
            }
        });
    });
}

test('jeder Tipp stimmt, auch wenn schon Gatter gesetzt sind', () => {
    for (const [start, loesung, plan] of V.schwer.slice(0, 60)) {
        for (let k = 0; k < 6; k++) {
            const s = start.slice(0, k) + loesung[k] + start.slice(k + 1);
            if (!s.includes('.')) continue;
            const t = L.naechsterSchritt(plan, s, [0, 0, 0, 0, 0, 0]);
            if (t.setzt) assert.equal(String(t.setzt.zahl), loesung[t.setzt.feld]);
            else t.streicht.forEach(x => assert.notEqual(String(x.zahl), loesung[x.feld]));
        }
    }
});
