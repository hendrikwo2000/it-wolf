const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../sudoku-logik.js');
const T = require('../tagesraetsel.js');

test('heute: deutsche Zeit, egal wo das Geraet steht', () => {
    assert.equal(T.heute(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
    assert.equal(T.heute(new Date('2026-12-31T22:30:00Z')), '2026-12-31');
    assert.equal(T.heute(new Date('2027-07-01T22:30:00Z')), '2027-07-02');
    const alt = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    assert.equal(T.heute(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
    if (alt === undefined) delete process.env.TZ; else process.env.TZ = alt;
});

test('gueltigerTag: Unsinn, Zukunft und vor dem Start ergeben heute', () => {
    const h = '2027-03-10';
    assert.equal(T.gueltigerTag('2027-03-09', h), '2027-03-09');
    for (const x of [null, '', 'quatsch', '2027-02-30', '2027-3-9', '2027-03-11', '2020-01-01']) assert.equal(T.gueltigerTag(x, h), h);
});

test('fuerTag: fest, loesbar, Stufe nach Wochentag', () => {
    assert.deepEqual(T.fuerTag('2027-01-04'), T.fuerTag('2027-01-04'));
    const stufen = ['04', '05', '06', '07', '08', '09', '10'].map(t => T.fuerTag('2027-01-' + t).stufe);
    assert.deepEqual(stufen, ['leicht', 'leicht', 'mittel', 'mittel', 'mittel', 'schwer', 'schwer']);
    const gesehen = new Set();
    let tag = '2027-01-01';
    for (let i = 0; i < 400; i++) {
        const r = T.fuerTag(tag);
        assert.equal(r.art, 'sudoku');
        if (i % 20 === 0) assert.deepEqual(L.loesungen(r.stand), [r.loesung]);
        gesehen.add(r.stand);
        tag = T.plusTage(tag, 1);
    }
    assert.equal(gesehen.size, 400);
});

test('das Raetsel vom 04.01.2027 aendert sich nie', () => {
    assert.equal(T.fuerTag('2027-01-04').stand, '702046080048000070100730209800000307900203015023810060280590630009300000000080002');
});

const loese = (serie, tag, begonnen = tag, heute = tag) => T.serieNachLoesen(serie, tag, begonnen, heute, { sekunden: 60, tipps: 0 });

test('Serie: Monat, Jahr und Zeitumstellung', () => {
    for (const [start, n] of [['2026-12-30', 4], ['2027-02-27', 4], ['2027-03-26', 5], ['2027-10-29', 5]]) {
        let s = null, tag = start;
        for (let i = 0; i < n; i++) { s = loese(s, tag); tag = T.plusTage(tag, 1); }
        assert.equal(T.serieAnzeige(s, T.plusTage(tag, -1)), n);
        assert.equal(T.serieAnzeige(s, tag), n, 'heute noch offen');
        assert.equal(T.serieAnzeige(s, T.plusTage(tag, 1)), 0, 'ein Tag verpasst');
        assert.equal(s.laengste, n);
    }
});

test('Serie: Luecke, doppelt geloest, nachtraeglich', () => {
    let s = loese(loese(null, '2027-01-01'), '2027-01-02');
    s = loese(s, '2027-01-04');
    assert.equal(T.serieAnzeige(s, '2027-01-04'), 1);
    assert.equal(s.laengste, 2);
    assert.deepEqual(loese(s, '2027-01-04'), s);
    // alter Link: begonnen erst am 5., zaehlt nicht
    assert.deepEqual(loese(s, '2027-01-03', '2027-01-05', '2027-01-05'), s);
    // gestern begonnen, nach Mitternacht fertig: zaehlt fuer gestern
    assert.equal(T.serieAnzeige(loese(s, '2027-01-05', '2027-01-05', '2027-01-06'), '2027-01-06'), 2);
    // gestern begonnen, erst Tage spaeter fertig: zaehlt nicht
    assert.deepEqual(loese(s, '2027-01-05', '2027-01-05', '2027-01-08'), s);
    // heutiges zuerst geloest, dann das von gestern: Serie schliesst sich
    const spaet = loese(loese(s, '2027-01-06'), '2027-01-05', '2027-01-05', '2027-01-06');
    assert.equal(T.serieAnzeige(spaet, '2027-01-06'), 3);
});

test('kaputter Speicher wird verworfen', () => {
    for (const x of [null, '', '{kaputt', '[]', '5', '{"tage":5}', '{"stand":"12"}']) {
        assert.equal(T.liesStand(x), null);
        assert.deepEqual(T.liesSerie(x), { laengste: 0, tage: {} });
        assert.deepEqual(T.liesTage(x), {});
    }
    const r = T.fuerTag('2027-01-04');
    const s = T.neuerStand(r, '2027-01-04', '2027-01-04');
    assert.deepEqual(T.liesStand(JSON.stringify(s)), s);
    assert.deepEqual(T.liesTage(JSON.stringify({ '2027-01-04': s, x: 5 })), { '2027-01-04': s });
    assert.equal(T.liesStand(JSON.stringify({ ...s, notizen: [1] })), null);
});

test('Texte', () => {
    assert.equal(T.teilenText('2026-12-31', 'mittel', 402, 0), 'Sudoku vom 31.12. (Mittel) in 6:42, ohne Tipp');
    assert.equal(T.teilenText('2027-01-04', 'leicht', 3725, 1), 'Sudoku vom 04.01. (Leicht) in 1:02:05, mit 1 Tipp');
    assert.equal(T.teilenText('2027-01-04', 'schwer', 5, 2), 'Sudoku vom 04.01. (Schwer) in 0:05, mit 2 Tipps');
    assert.equal(T.serienText(0), '');
    assert.equal(T.serienText(1), '1 Tag in Folge');
    assert.equal(T.serienText(5), '5 Tage in Folge');
});
