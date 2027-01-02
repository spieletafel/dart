import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODES,
  addTurn,
  analyze,
  canFinish,
  cleanName,
  createGame,
  dart,
  dartShort,
  dartValue,
  isFinished,
  previewTurn,
  suggestCheckout,
  threeDartAverage,
  undoLast,
  validateDart,
} from '../js/game.js';

const S = (n) => dart(n, 1);
const D = (n) => dart(n, 2);
const T = (n) => dart(n, 3);
const BULL = dart(25, 1);
const DB = dart(25, 2);
const MISS = dart(0, 1);

// Testspiele ohne Prüfung der Startwerte, damit kurze Szenarien (z. B. Rest 40) möglich sind.
// Die Prüfung selbst testen die Tests weiter unten mit createGame.
const x01 = (settings = {}, names = ['Anna', 'Ben']) => ({
  version: 1,
  mode: MODES.X01,
  players: names,
  settings: { start: 501, inRule: 'straight', outRule: 'double', legs: 1, ...settings },
  events: [],
});
const solo = (settings = {}) => x01(settings, ['Solo']);
const atc = (settings = {}, names = ['Anna', 'Ben']) =>
  createGame({ mode: MODES.ATC, names, settings });
const play = (game, ...turns) => turns.reduce((g, t) => addTurn(g, t), game);

// ---------- Pfeile ----------

test('Pfeilwerte: Feld, Doppel, Triple, Bull, Fehlwurf', () => {
  assert.equal(dartValue(S(20)), 20);
  assert.equal(dartValue(D(20)), 40);
  assert.equal(dartValue(T(20)), 60);
  assert.equal(dartValue(BULL), 25);
  assert.equal(dartValue(DB), 50);
  assert.equal(dartValue(MISS), 0);
});

test('Ungültige Pfeile werden abgelehnt', () => {
  assert.throws(() => validateDart({ n: 21, m: 1 }), RangeError);
  assert.throws(() => validateDart({ n: 0, m: 2 }), RangeError);
  assert.throws(() => validateDart({ n: 25, m: 3 }), RangeError); // kein Triple-Bull
  assert.throws(() => validateDart({ n: 5, m: 4 }), RangeError);
  assert.throws(() => validateDart(null), RangeError);
});

test('Kurzbezeichnungen für Chips', () => {
  assert.equal(dartShort(T(20)), 'T20');
  assert.equal(dartShort(D(16)), 'D16');
  assert.equal(dartShort(S(5)), 'S5');
  assert.equal(dartShort(BULL), 'Bull');
  assert.equal(dartShort(DB), 'DB');
  assert.equal(dartShort(MISS), '–');
});

test('Ausspielregeln', () => {
  assert.equal(canFinish(S(10), 'straight'), true);
  assert.equal(canFinish(S(10), 'double'), false);
  assert.equal(canFinish(D(10), 'double'), true);
  assert.equal(canFinish(DB, 'double'), true);
  assert.equal(canFinish(T(20), 'double'), false);
  assert.equal(canFinish(T(20), 'master'), true);
  assert.equal(canFinish(S(20), 'master'), false);
});

// ---------- Spiel anlegen ----------

test('createGame: 1 bis 6 Spieler, Namen werden bereinigt', () => {
  for (let n = 1; n <= 6; n++) {
    const names = Array.from({ length: n }, (_, i) => `P${i}`);
    assert.equal(createGame({ names }).players.length, n);
  }
  assert.throws(() => createGame({ names: [] }), RangeError);
  assert.throws(() => createGame({ names: Array(7).fill('x') }), RangeError);
  assert.deepEqual(createGame({ names: ['', '  ', 'Mia'] }).players, ['Spieler 1', 'Spieler 2', 'Mia']);
  assert.ok(cleanName('  Ein   sehr langer Name über zwanzig Zeichen  ').length <= 20);
});

test('createGame: ungültige Einstellungen werden abgelehnt', () => {
  const bad = (settings) => createGame({ mode: MODES.X01, names: ['A'], settings });
  assert.throws(() => bad({ start: 400 }), RangeError);
  assert.throws(() => bad({ legs: 6 }), RangeError);
  assert.throws(() => bad({ outRule: 'foo' }), RangeError);
  assert.throws(() => createGame({ mode: 'golf', names: ['a'] }), RangeError);
});

test('X01-Standardwerte: 501, Single-in, Double-out, 1 Leg', () => {
  assert.deepEqual(solo().settings, { start: 501, inRule: 'straight', outRule: 'double', legs: 1 });
});

// ---------- X01: Grundlagen ----------

test('X01: Punkte werden abgezogen und der Anwurf wechselt', () => {
  const a = analyze(play(x01({ start: 501 }), [T(20), T(20), S(20)]));
  assert.equal(a.players[0].score, 501 - 140);
  assert.equal(a.players[1].score, 501);
  assert.equal(a.current, 1);
});

test('X01: Rest unter 0 ist überworfen, Punkte bleiben wie am Anfang der Aufnahme', () => {
  const a = analyze(play(solo({ start: 100, outRule: 'straight' }), [T(20)], [T(20)]));
  assert.equal(a.players[0].score, 40);
  assert.equal(a.log[1].bust, true);
  assert.equal(a.log[1].points, 0);
});

test('Double-out: Rest 0 mit einfachem Feld ist überworfen, Anwurf wechselt', () => {
  // 40 Rest: S20 → 20, dann S20 → 0 ohne Doppel → Bust
  const a = analyze(play(x01({ start: 40 }), [S(20), S(20)]));
  assert.equal(a.log[0].bust, true);
  assert.equal(a.players[0].score, 40);
  assert.equal(a.current, 1);
});

test('Double-out: Doppel beendet das Leg und das Spiel', () => {
  const a = analyze(play(x01({ start: 40 }), [D(20)]));
  assert.equal(a.log[0].finished, true);
  assert.equal(a.finished, true);
  assert.equal(a.winner, 0);
});

test('Double-out: Rest 1 ist überworfen', () => {
  const a = analyze(play(x01({ start: 21 }), [S(20)]));
  assert.equal(a.log[0].bust, true);
  assert.equal(a.players[0].score, 21);
});

test('Single-out: Rest 1 ist erlaubt, ein Einzelfeld beendet', () => {
  const g = x01({ start: 21, outRule: 'straight' });
  assert.equal(analyze(play(g, [S(20)])).players[0].score, 1);
  assert.equal(analyze(play(g, [S(20), S(1)])).finished, true);
});

test('Master-out: Triple beendet das Leg', () => {
  assert.equal(analyze(play(x01({ start: 60, outRule: 'master' }), [T(20)])).finished, true);
});

test('Double-out: Triple beendet das Leg nicht', () => {
  assert.equal(analyze(play(x01({ start: 60, outRule: 'double' }), [T(20)])).log[0].bust, true);
});

test('Double-in: Pfeile vor dem ersten Doppel zählen nicht', () => {
  const g = x01({ start: 501, inRule: 'double', outRule: 'straight' });
  const a = analyze(play(g, [S(20), S(20), D(10)]));
  assert.equal(a.players[0].score, 501 - 20, 'nur D10 zählt');
  assert.equal(a.players[0].opened, true);
});

test('Double-in: Pfeile vor dem Öffnen zählen nicht, Ende mit Single-out ist möglich', () => {
  const g = solo({ start: 40, inRule: 'double', outRule: 'straight' });
  const a = analyze(play(g, [S(10), S(10), D(10)], [S(20)]));
  assert.equal(a.finished, true);
});

test('Double-in: Überwurf setzt auch das Öffnen zurück', () => {
  const g = x01({ start: 30, inRule: 'double', outRule: 'straight' });
  const a = analyze(play(g, [D(10), T(20), S(1)]));
  // D10 öffnet, dann 10 Rest, T20 → Bust
  assert.equal(a.log[0].bust, true);
  assert.equal(a.players[0].score, 30);
  assert.equal(a.players[0].opened, false);
});

test('Double-in: Spieler ist am Anfang „noch nicht offen“', () => {
  const a = analyze(play(x01({ inRule: 'double' }), [S(20)]));
  assert.equal(a.players[0].opened, false);
  assert.equal(a.players[0].score, 501);
});

test('Legs: nach einem Leg wechseln Punkte und der Anwurf', () => {
  const a = analyze(play(x01({ start: 40, legs: 3 }), [D(20)]));
  assert.equal(a.finished, false, 'es läuft noch weiter');
  assert.equal(a.leg, 2);
  assert.equal(a.legStarter, 1);
  assert.equal(a.current, 1);
  assert.equal(a.players[0].score, 40, 'Punkte zurückgesetzt');
  assert.equal(a.players[0].legs, 1);
});

test('Legs: wer zuerst die nötige Zahl erreicht, gewinnt das Spiel', () => {
  // Leg 1: Anna. Leg 2 beginnt Ben (Anwurf wandert). Leg 2: Ben. Leg 3 beginnt Anna: Anna gewinnt das Match mit 2 Legs.
  const a = analyze(play(x01({ start: 40, legs: 2 }), [D(20)], [D(20)], [D(20)]));
  assert.equal(a.finished, true);
  assert.equal(a.winner, 0);
  assert.equal(a.players[0].legs, 2);
  assert.equal(a.players[1].legs, 1);
});

test('isFinished und addTurn nach Spielende', () => {
  const g = play(x01({ start: 40 }), [D(20)]);
  assert.equal(isFinished(g), true);
  assert.throws(() => addTurn(g, [S(1)]), /beendet/);
});

test('addTurn prüft die Pfeile', () => {
  const g = x01();
  assert.throws(() => addTurn(g, []), RangeError);
  assert.throws(() => addTurn(g, [S(1), S(1), S(1), S(1)]), RangeError);
  assert.throws(() => addTurn(g, [{ n: 99, m: 1 }]), RangeError);
});

test('undoLast nimmt die letzte Aufnahme zurück', () => {
  const g = play(x01(), [T(20)], [S(20)]);
  const u = undoLast(g);
  assert.equal(u.events.length, 1);
  assert.equal(analyze(u).players[0].score, 501 - 60);
  assert.equal(undoLast(x01()).events.length, 0);
});

test('previewTurn zeigt überworfen und Ende, ohne etwas zu speichern', () => {
  const g = play(x01({ start: 40 }), [S(10)]); // Ben ist am Wurf mit 40
  assert.equal(previewTurn(g, [S(20), S(20)]).bust, true);
  assert.equal(previewTurn(g, [D(20)]).finished, true);
  assert.equal(g.events.length, 1, 'Originalspiel unverändert');
});

test('Statistik: Durchschnitt, Höchstwert, 180er, Überworfen', () => {
  const a = analyze(play(x01({ start: 501 }), [T(20), T(20), T(20)], [S(1), S(1), S(1)]));
  const st = a.players[0].stats;
  assert.equal(st.points, 180);
  assert.equal(st.ton80, 1);
  assert.equal(st.highest, 180);
  assert.equal(threeDartAverage(st), 180);
  const b = analyze(play(x01({ start: 40 }), [S(20), S(20)]));
  assert.equal(b.players[0].stats.busts, 1);
});

// ---------- Around the Clock ----------

test('Around the Clock: Ziel rückt je Treffer vor, mehrere pro Aufnahme möglich', () => {
  const a = analyze(play(atc(), [S(1), S(2), S(3)]));
  assert.equal(a.players[0].progress, 3);
  assert.equal(a.players[0].target, '4');
});

test('Around the Clock: Ring-Regel „nur Double“', () => {
  const a = analyze(play(atc({ ring: 'double' }), [S(1), D(1), S(2)]));
  assert.equal(a.players[0].progress, 1, 'nur D1 zählt, S2 nicht');
  assert.equal(a.players[0].target, '2');
});

test('Around the Clock: Ring-Regeln „nur Triple“ und „nur Single“', () => {
  assert.equal(analyze(play(atc({ ring: 'triple' }), [S(1), D(1), T(1)])).players[0].progress, 1);
  assert.equal(analyze(play(atc({ ring: 'single' }), [D(1), S(1)])).players[0].progress, 1);
});

test('Around the Clock: Bull als letztes Ziel, Gewinner beim Abschluss', () => {
  const sequence = [];
  for (let i = 1; i <= 20; i++) sequence.push([S(i)], [MISS]); // Anna trifft, Ben verfehlt
  sequence.push([BULL]);
  const a = analyze(play(atc({ bull: true }), ...sequence));
  assert.equal(a.finished, true);
  assert.equal(a.winner, 0);
});

test('Around the Clock: ohne Bull endet es bei 20', () => {
  const sequence = [];
  for (let i = 1; i <= 19; i++) sequence.push([S(i)], [MISS]);
  sequence.push([S(20)]); // Anna beendet das Spiel, danach kommt kein Zug mehr
  const a = analyze(play(atc({ bull: false }), ...sequence));
  assert.equal(a.finished, true);
  assert.equal(a.total, 20);
});

test('Around the Clock: nach dem Ziel werden restliche Pfeile ignoriert', () => {
  const g = atc({ bull: false }, ['Solo']);
  const darts = Array.from({ length: 20 }, (_, i) => S(i + 1));
  const turns = [darts.slice(0, 3), darts.slice(3, 6), darts.slice(6, 9), darts.slice(9, 12), darts.slice(12, 15), darts.slice(15, 18), [darts[18], darts[19], S(5)]];
  const a = analyze(play(g, ...turns));
  assert.equal(a.finished, true);
  assert.equal(a.players[0].stats.hits, 20);
});

test('Around the Clock: Fehlwurf zählt nie', () => {
  assert.equal(analyze(play(atc(), [MISS, MISS, MISS])).players[0].progress, 0);
});

// ---------- Checkout-Vorschläge ----------

test('Checkout: bekannte Wege', () => {
  assert.deepEqual(suggestCheckout(40).map(dartShort), ['D20']);
  assert.deepEqual(suggestCheckout(170).map(dartShort), ['T20', 'T20', 'DB']);
  assert.deepEqual(suggestCheckout(2).map(dartShort), ['D1']);
  const three = suggestCheckout(3, 'double');
  assert.equal(three.length, 2);
  assert.equal(three.at(-1).m, 2, 'endet auf Doppel');
});

test('Checkout: Bogey-Zahlen und Werte über 170 haben keinen Weg', () => {
  assert.equal(suggestCheckout(169), null);
  assert.equal(suggestCheckout(1), null);
  assert.equal(suggestCheckout(171), null);
});

test('Checkout: Summe stimmt, und mit Double-out endet der Weg auf einem Doppel', () => {
  for (let s = 2; s <= 170; s++) {
    const res = suggestCheckout(s, 'double');
    if (!res) continue;
    assert.equal(res.reduce((acc, d) => acc + dartValue(d), 0), s, `Summe für ${s}`);
    assert.equal(canFinish(res.at(-1), 'double'), true, `Ausgang für ${s}`);
  }
});

test('Checkout: übliche Wege statt beliebiger', () => {
  const weg = (s, out) => suggestCheckout(s, out).map(dartShort).join(' ');
  assert.equal(weg(60), 'S20 D20');
  assert.equal(weg(100), 'T20 D20');
  assert.equal(weg(120), 'T20 S20 D20');
  assert.equal(weg(167), 'T20 T19 DB');
  assert.equal(weg(20, 'straight'), 'S20');
  assert.equal(weg(1, 'straight'), 'S1');
  assert.equal(weg(180, 'straight'), 'T20 T20 T20');
  assert.equal(weg(180, 'master'), 'T20 T20 T20');
});

test('Checkout: genau die bekannten Zahlen sind mit Double-out nicht zu schaffen', () => {
  const ohne = [];
  for (let s = 2; s <= 180; s++) if (!suggestCheckout(s)) ohne.push(s);
  assert.deepEqual(ohne, [159, 162, 163, 165, 166, 168, 169, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180]);
});

test('Killer braucht mindestens zwei Spieler', () => {
  assert.throws(() => createGame({ mode: 'killer', names: ['Anna'] }), /mindestens 2 Spieler/);
});

test('Checkout bei Single-out: einzelne Felder sind erlaubt', () => {
  const res = suggestCheckout(20, 'straight');
  assert.equal(res.length, 1);
  assert.equal(dartValue(res[0]), 20);
});
