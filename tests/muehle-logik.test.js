const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../muehle-logik.js');

function stellung(a, b, amZug = 0, hand = [0, 0]) {
    const sp = M.neuePartie(amZug);
    a.forEach(i => { sp.brett[i] = 0; });
    b.forEach(i => { sp.brett[i] = 1; });
    sp.hand = hand;
    return sp;
}

test('Brett: 16 Muehlen, jeder Punkt in zweien, Nachbarn gegenseitig', () => {
    assert.equal(M.MUEHLEN.length, 16);
    for (let i = 0; i < 24; i++) {
        assert.equal(M.MUEHLEN.filter(m => m.includes(i)).length, 2);
        for (const j of M.NACHBARN[i]) assert.ok(M.NACHBARN[j].includes(i));
    }
    assert.equal(M.NACHBARN.flat().length, 64);
    assert.deepEqual(M.NACHBARN[9].slice().sort((a, b) => a - b), [1, 8, 10, 17]);
});

test('Setzen, Muehle und Schlagen; Unerlaubtes aendert nichts', () => {
    const sp = M.neuePartie(0);
    assert.equal(M.ziehe(sp, 1, [-1, 0, -1]), null, 'nicht dran');
    assert.ok(M.ziehe(sp, 0, [-1, 0, -1]));
    for (const z of [[-1, 0, -1], [-1, 24, -1], [0, 1, -1], 5, null, [-1, 5], [-1, '5', -1], [-1, 5, 0]]) {
        const vorher = JSON.stringify(sp);
        assert.equal(M.ziehe(sp, 1, z), null);
        assert.equal(JSON.stringify(sp), vorher);
    }
    M.ziehe(sp, 1, [-1, 8, -1]); M.ziehe(sp, 0, [-1, 1, -1]); M.ziehe(sp, 1, [-1, 12, -1]);
    assert.equal(M.ziehe(sp, 0, [-1, 2, -1]), null, 'ohne Schlagen nicht erlaubt');
    assert.deepEqual(M.ziehe(sp, 0, [-1, 2, 12]), { ende: null });
    assert.deepEqual(sp.muehle, [0, 1, 2]);
    assert.equal(sp.brett[12], -1);
    assert.deepEqual(sp.hand, [6, 7]);
});

test('Steine in Muehlen sind geschuetzt, ausser alle stehen in Muehlen', () => {
    assert.deepEqual(M.schlagbar(stellung([], [0, 1, 2, 12]).brett, 1), [12]);
    assert.deepEqual(M.schlagbar(stellung([], [0, 1, 2]).brett, 1), [0, 1, 2]);
});

test('Zwei Muehlen auf einmal: nur ein Stein', () => {
    const sp = stellung([0, 2, 9, 17, 23], [12, 13, 20, 21], 0, [1, 0]);
    const z = M.zuege(sp.brett, sp.hand, 0).filter(x => x[1] === 1);
    assert.deepEqual(z.map(x => x[2]), [12, 13, 20, 21]);
    M.ziehe(sp, 0, z[0]);
    assert.equal(sp.muehle.length, 6);
    assert.equal(M.aufBrett(sp.brett, 1), 3);
});

test('Springen erst mit drei Steinen, nur ziehen auf Nachbarpunkte', () => {
    const drei = stellung([0, 4, 10], [6, 13, 20, 23]);
    assert.equal(M.zuege(drei.brett, drei.hand, 0).filter(z => z[0] === 0).length, 17);
    const vier = stellung([0, 4, 10, 17], [6, 13, 20, 23]);
    assert.deepEqual(M.zuege(vier.brett, vier.hand, 0).filter(z => z[0] === 0).map(z => z[1]), [7, 1]);
});

test('Ende: zwei Steine, eingesperrt, dritte Stellung, 60 Zuege Ruhe', () => {
    let sp = stellung([0, 1, 3, 20], [8, 12, 21]);
    assert.deepEqual(M.ziehe(sp, 0, [3, 2, 8]).ende, { sieger: 0, grund: 'steine' });
    // Ecken 0,2,4,6 von 1 eingeschlossen durch Mitten von 0
    sp = stellung([1, 3, 5, 15], [0, 2, 4, 6]);
    assert.deepEqual(M.ziehe(sp, 0, [15, 7, -1]).ende, { sieger: 0, grund: 'eingesperrt' });

    sp = stellung([0, 4, 10, 17], [6, 13, 20, 23]);
    const kreis = [[0, 7, -1], [23, 22, -1], [7, 0, -1], [22, 23, -1]];
    let e = null, n = 0;
    while (!e) { e = M.ziehe(sp, sp.amZug, kreis[n++ % 4]).ende; }
    assert.deepEqual(e, { sieger: -1, grund: 'stellung' });
    assert.equal(n, 9);

    sp = stellung([0, 4, 10, 17], [6, 13, 20, 23]);
    sp.ruhe = 59;
    assert.deepEqual(M.ziehe(sp, 0, [0, 7, -1]).ende, { sieger: -1, grund: 'ruhe' });
});

test('Computer: nimmt den Sieg, verhindert eine Muehle, laesst die Partie heil', () => {
    for (const stufe of ['mittel', 'schwer']) {
        let sp = stellung([0, 1, 3, 20], [8, 12, 21]);
        const z = M.besterZug(sp, stufe);
        assert.deepEqual(z.slice(0, 2), [3, 2]);
        sp = stellung([12], [0, 1], 0, [8, 7]);
        const vorher = JSON.stringify(sp);
        assert.equal(M.besterZug(sp, stufe)[1], 2);
        assert.equal(JSON.stringify(sp), vorher);
    }
});

test('Ganze Partien enden immer und nur mit erlaubten Zuegen', () => {
    for (let i = 0; i < 60; i++) {
        const sp = M.neuePartie(i % 2);
        let e = null, n = 0;
        while (!e) {
            const l = M.zuege(sp.brett, sp.hand, sp.amZug);
            const r = M.ziehe(sp, sp.amZug, i % 3 ? l[Math.floor(Math.random() * l.length)] : M.besterZug(sp, 'einfach'));
            assert.ok(r);
            e = r.ende;
            assert.ok(++n < 1200);
        }
    }
});

const server = path.join(__dirname, '../../spiele-server/src/muehle-logik.js');
test('Server hat dieselbe Datei', { skip: !fs.existsSync(server) }, () => {
    const lies = f => fs.readFileSync(f, 'utf8').replace(/\r/g, '');
    assert.equal(lies(server), lies(path.join(__dirname, '../muehle-logik.js')));
});
