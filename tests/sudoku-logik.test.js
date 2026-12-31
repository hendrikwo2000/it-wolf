const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../sudoku-logik.js');

const EINFACH = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const EINFACH_L = '534678912672195348198342567859761423426853791713924856961537284287419635345286179';
const LEER = '0'.repeat(81);
const alle = () => new Array(81).fill(511);
const m = (...z) => z.reduce((s, n) => s | (1 << (n - 1)), 0);

test('loesungen: eindeutig, mehrdeutig, widerspruechlich', () => {
    assert.deepEqual(L.loesungen(EINFACH), [EINFACH_L]);
    assert.equal(L.loesungen(LEER, 2).length, 2);
    assert.equal(L.loesungen('55' + '0'.repeat(79)).length, 0);
});

test('konflikte: Zeile, Spalte und Block', () => {
    const mit = (a, b) => { const f = LEER.split(''); f[a] = f[b] = '5'; return f.join(''); };
    assert.deepEqual(L.konflikte(mit(0, 8)), [0, 8]);
    assert.deepEqual(L.konflikte(mit(0, 72)), [0, 72]);
    assert.deepEqual(L.konflikte(mit(0, 20)), [0, 20]);
    assert.deepEqual(L.konflikte(mit(0, 40)), []);
});

test('techniken werden erkannt', () => {
    const pruefe = (technik, aendern) => {
        const k = alle(); aendern(k);
        const s = L.naechsterSchritt(LEER, k);
        assert.equal(s.technik, technik);
        assert.ok(s.text.length > 20);
        assert.ok(s.setzt || s.streicht.length > 0);
        return s;
    };
    assert.deepEqual(pruefe('einzig-im-feld', k => { k[40] = m(7); }).setzt, { feld: 40, zahl: 7 });
    assert.deepEqual(pruefe('einzig-in-einheit', k => { for (let i = 0; i < 8; i++) k[i] &= ~m(4); }).setzt, { feld: 8, zahl: 4 });
    const g = pruefe('gebunden', k => { [2, 9, 10, 11, 18, 19, 20].forEach(i => { k[i] &= ~m(1); }); });
    assert.deepEqual(g.streicht.map(x => x.feld), [3, 4, 5, 6, 7, 8]);
    const p = pruefe('paar-nackt', k => { k[0] = k[4] = m(1, 2); });
    assert.equal(p.streicht.length, 14);
    const rest = k => (...z) => { for (let i = 0; i < 9; i++) if (![0, 4, 8].slice(0, z.length).includes(i)) k[i] &= ~m(...z); };
    assert.equal(pruefe('paar-versteckt', k => rest(k)(1, 2)).streicht.length, 14);
    pruefe('drilling-nackt', k => { k[0] = m(1, 2); k[4] = m(2, 3); k[8] = m(1, 3); });
    pruefe('drilling-versteckt', k => rest(k)(1, 2, 3));
    const x = pruefe('x-wing', k => { for (const r of [0, 4]) for (let c = 0; c < 9; c++) if (c !== 1 && c !== 5) k[r * 9 + c] &= ~m(1); });
    assert.equal(x.streicht.length, 14);
});

test('schritte fuehren ohne mitgegebene Kandidaten zur Loesung', () => {
    let f = EINFACH;
    for (let n = 0; n < 60 && f.includes('0'); n++) {
        const s = L.naechsterSchritt(f);
        assert.ok(s && s.setzt);
        assert.equal(String(s.setzt.zahl), EINFACH_L[s.setzt.feld]);
        f = f.slice(0, s.setzt.feld) + s.setzt.zahl + f.slice(s.setzt.feld + 1);
    }
    assert.equal(f, EINFACH_L);
    assert.equal(L.naechsterSchritt(f), null);
});

test('bewerte: leicht, unloesbar und mehrdeutig', () => {
    assert.equal(L.bewerte(EINFACH), 'leicht');
    assert.equal(L.bewerte(LEER), null);
});

test('wandle erhaelt Loesung und Stufe, gleiche Saat gleiches Ergebnis', () => {
    const r = { stand: EINFACH, loesung: EINFACH_L }, gesehen = new Set();
    for (let i = 0; i < 50; i++) {
        const w = L.wandle(r, L.zufallAus('saat' + i));
        assert.deepEqual(L.loesungen(w.stand), [w.loesung]);
        assert.equal(L.bewerte(w.stand), 'leicht');
        gesehen.add(w.stand);
    }
    assert.equal(gesehen.size, 50);
    assert.deepEqual(L.wandle(r, L.zufallAus('a')), L.wandle(r, L.zufallAus('a')));
});
