const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../sudoku-logik.js');
const B = require('../binaer-logik.js');
const G = require('../gatter-logik.js');
const N = require('../nonogramm-logik.js');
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
        assert.equal(r.art, i > 3 ? ['nonogramm', 'sudoku', 'binaer', 'gatter'][i % 4] : ['binaer', 'sudoku', 'binaer', 'gatter'][i]);
        assert.equal(r.stufe, T.artFuer(tag).stufe);
        if (i % 20 < 4 && r.art === 'nonogramm') assert.equal(N.loese(N.hinweise(r.loesung), r.stand), r.loesung);
        else if (i % 20 < 4) assert.deepEqual(r.art === 'gatter' ? G.loesungen(r.plan, r.stand) : (r.art === 'sudoku' ? L : B).loesungen(r.stand), [r.loesung]);
        if (i > 0 && i < 200) assert.ok(!gesehen.has(JSON.stringify(r)), 'Wiederholung am ' + tag);
        gesehen.add(JSON.stringify(r));
        tag = T.plusTage(tag, 1);
    }
});

test('vergangene Tage aendern sich nie', () => {
    // Vor dem ersten Binaer-Tag gab es nur Sudoku.
    assert.equal(T.fuerTag('2026-12-31').stand, '109000000520000000068014790080700304000400020030090800003107009007002030000050006');
    assert.equal(T.fuerTag('2027-01-01').stand, '.0...1.0........1.......1......1...0..1.0.....11.1..1....0.0....');
    assert.equal(T.fuerTag('2027-01-02').stand, '600009080000060001728010000010200000000900317800001050060700400080005006007030005');
});

test('Spielstaende je Art: alter Sudoku-Stand bleibt lesbar, Arten mischen sich nicht', () => {
    const s = T.neuerStand(T.fuerTag('2026-12-31'), '2026-12-31', '2026-12-31');
    const alt = { ...s };
    delete alt.art;
    assert.equal(T.liesStand(JSON.stringify(alt), 'sudoku').stand, s.stand);
    const b = T.neuerStand(T.frei('binaer', 'schwer'), null, '2027-01-01');
    assert.equal(b.stand.length, 100);
    assert.deepEqual(T.liesStand(JSON.stringify(b), 'binaer'), b);
    assert.equal(T.liesStand(JSON.stringify(b), 'sudoku'), null);
    assert.equal(T.liesStand(JSON.stringify(s), 'binaer'), null);
    assert.equal(T.liesStand(JSON.stringify({ ...b, eintraege: b.stand.slice(1) }), 'binaer'), null);
    assert.equal(T.angefangen(b), false);
    assert.equal(T.angefangen({ ...b, eintraege: b.loesung }), true);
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
        assert.equal(T.liesStand(x, 'sudoku'), null);
        assert.deepEqual(T.liesSerie(x), { laengste: 0, tage: {} });
        assert.deepEqual(T.liesTage(x, 'sudoku'), {});
    }
    const r = T.fuerTag('2027-01-02');
    assert.equal(r.art, 'sudoku');
    const s = T.neuerStand(r, '2027-01-04', '2027-01-04');
    assert.deepEqual(T.liesStand(JSON.stringify(s), 'sudoku'), s);
    assert.deepEqual(T.liesTage(JSON.stringify({ '2027-01-04': s, x: 5 }), 'sudoku'), { '2027-01-04': s });
    assert.equal(T.liesStand(JSON.stringify({ ...s, notizen: [1] }), 'sudoku'), null);
});

test('Texte', () => {
    assert.equal(T.teilenText('sudoku', '2026-12-31', 'mittel', 402, 0), 'Sudoku vom 31.12. (Mittel) in 6:42, ohne Tipp');
    assert.equal(T.teilenText('sudoku', '2027-01-04', 'leicht', 3725, 1), 'Sudoku vom 04.01. (Leicht) in 1:02:05, mit 1 Tipp');
    assert.equal(T.teilenText('sudoku', '2027-01-04', 'schwer', 5, 2), 'Sudoku vom 04.01. (Schwer) in 0:05, mit 2 Tipps');
    assert.equal(T.teilenText('binaer', '2027-01-01', 'mittel', 61, 0), 'Binär vom 01.01. (Mittel) in 1:01, ohne Tipp');
    assert.equal(T.serienText(0), '');
    assert.equal(T.serienText(1), '1 Tag in Folge');
    assert.equal(T.serienText(5), '5 Tage in Folge');
});

test('Gatter: Spielstand uebersteht das Speichern, Kaputtes wird verworfen', () => {
    for (const stufe of ['leicht', 'mittel', 'schwer']) {
        const s = T.neuerStand(T.frei('gatter', stufe), null, '2027-01-04');
        assert.deepEqual(T.liesStand(JSON.stringify(s), 'gatter'), s);
        assert.equal(T.angefangen(s), false);
        for (const kaputt of [{ plan: null }, { plan: { ...s.plan, g: [] } }, { plan: { ...s.plan, mess: [] } }, { notizen: [1] }, { eintraege: '9' }]) {
            assert.equal(T.liesStand(JSON.stringify({ ...s, ...kaputt }), 'gatter'), null);
        }
    }
});

test('Nonogramm: kein Motiv zweimal am Tag dran, bevor alle dran waren', () => {
    const reihe = { leicht: [], mittel: [], schwer: [] };
    for (let i = 0, tag = '2027-01-05'; i < 900; i++, tag = T.plusTage(tag, 1)) {
        if (T.artFuer(tag).art === 'nonogramm') reihe[T.artFuer(tag).stufe].push(T.fuerTag(tag).plan);
    }
    for (const namen of Object.values(reihe)) {
        assert.ok(namen.length > 30);
        assert.equal(new Set(namen.slice(0, 30)).size, 30);
    }
});

test('Nonogramm: freies Spiel meidet Gesehenes, Stand uebersteht das Speichern', () => {
    const gesehen = [], namen = [];
    for (let i = 0; i < 60; i++) namen.push(T.frei('nonogramm', 'leicht', gesehen).plan);
    assert.equal(new Set(namen.slice(0, 30)).size, 30);
    for (let i = 1; i < 60; i++) assert.notEqual(namen[i], namen[i - 1]);
    const s = T.neuerStand(T.frei('nonogramm', 'schwer'), null, '2027-01-05');
    assert.deepEqual(T.liesStand(JSON.stringify(s), 'nonogramm'), s);
    assert.equal(T.liesStand(JSON.stringify({ ...s, motiv: 5 }), 'nonogramm'), null);
});
