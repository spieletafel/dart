import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODES, addTurn, analyze, createGame, dart } from '../js/game.js';

const S = (n) => dart(n, 1);
const D = (n) => dart(n, 2);
const T = (n) => dart(n, 3);
const BULL = dart(25, 1);
const DB = dart(25, 2);
const MISS = dart(0, 1);
const play = (g, ...turns) => turns.reduce((acc, t) => addTurn(acc, t), g);

// ---------- Cricket ----------

test('Cricket: Felder unter 15 und Fehlwürfe zählen nicht', () => {
  const g = play(createGame({ mode: MODES.CRICKET, names: ['A', 'B'] }), [S(1), T(7), MISS]);
  const a = analyze(g);
  assert.equal(a.players[0].closed, 0);
  assert.equal(a.players[0].score, 0);
});

test('Cricket: Triple schließt ein Feld mit drei Treffern, Double zwei', () => {
  const a = analyze(play(createGame({ mode: MODES.CRICKET, names: ['A', 'B'] }), [T(20), D(19), S(18)]));
  assert.equal(a.marks[0][0], 3); // 20 zu
  assert.equal(a.marks[0][1], 2); // 19 zwei Marken
  assert.equal(a.marks[0][2], 1); // 18 eine Marke
});

test('Cricket: offene Felder bringen Punkte, geschlossene nicht mehr', () => {
  // A schließt 20 (3 Marken), B hat 20 noch offen. Weitere 20er von A geben Punkte.
  const g = createGame({ mode: MODES.CRICKET, names: ['A', 'B'] });
  const a = analyze(play(g, [T(20), S(20), S(20)], [S(1)], [S(20)]));
  assert.equal(a.players[0].score, 60); // zwei Extra-Treffer in Aufnahme 1, einer in Aufnahme 3
});

test('Cricket: Bull mit Double zählt zwei Marken, Single eine', () => {
  const a = analyze(play(createGame({ mode: MODES.CRICKET, names: ['A', 'B'] }), [DB, BULL]));
  assert.equal(a.marks[0][6], 3);
});

test('Cricket: Cut-Throat gibt Punkte an die Gegner', () => {
  const g = createGame({ mode: MODES.CRICKET, names: ['A', 'B'], settings: { cutThroat: true } });
  // A schließt 20, B hat 20 offen. Der weitere 20er-Treffer von A geht an B.
  const a = analyze(play(g, [T(20), S(20)], [S(1)], [S(20)]));
  assert.equal(a.players[0].score, 0);
  assert.equal(a.players[1].score, 40); // beide Extra-Treffer gehen an B
});

test('Cricket: Gewinnen mit allen Feldern und den meisten Punkten', () => {
  // A schließt alle sieben Felder mit Tripeln, Bull mit DB und Single. B wirft daneben.
  const sweep = [[T(20), T(19), T(18)], [MISS, MISS, MISS], [T(17), T(16), T(15)], [MISS, MISS, MISS], [DB, BULL, MISS]];
  const before = analyze(play(createGame({ mode: MODES.CRICKET, names: ['A', 'B'] }), ...sweep.slice(0, 4)));
  assert.equal(before.finished, false, 'Bull fehlt noch');
  const a = analyze(play(createGame({ mode: MODES.CRICKET, names: ['A', 'B'] }), ...sweep));
  assert.equal(a.finished, true);
  assert.equal(a.winner, 0);
  assert.equal(a.players[0].closed, 7);
});

test('Cricket: Cut-Throat, wer die wenigsten Punkte hat, gewinnt', () => {
  const g = createGame({ mode: MODES.CRICKET, names: ['A', 'B'], settings: { cutThroat: true } });
  const sweep = [[T(20), T(19), T(18)], [MISS, MISS, MISS], [T(17), T(16), T(15)], [MISS, MISS, MISS], [DB, BULL, MISS]];
  const a = analyze(play(g, ...sweep));
  assert.equal(a.finished, true);
  assert.equal(a.winner, 0);
});

// ---------- Count-Up ----------

test('Count-Up: Punkte summieren sich, Gewinner nach allen Runden', () => {
  const g = createGame({ mode: MODES.COUNTUP, names: ['A', 'B'], settings: { rounds: 8 } });
  // 8 Runden x 2 Spieler = 16 Aufnahmen. A wirft immer T20 (180), B immer S1 (3).
  const turns = [];
  for (let r = 0; r < 8; r++) turns.push([T(20), T(20), T(20)], [S(1), S(1), S(1)]);
  const a = analyze(play(g, ...turns));
  assert.equal(a.finished, true);
  assert.equal(a.winner, 0);
  assert.equal(a.players[0].score, 8 * 180);
  assert.equal(a.players[1].score, 8 * 3);
});

test('Count-Up: Gleichstand wird angezeigt', () => {
  const g = createGame({ mode: MODES.COUNTUP, names: ['A', 'B'], settings: { rounds: 8 } });
  const turns = [];
  for (let r = 0; r < 8; r++) turns.push([S(20)], [S(20)]);
  const a = analyze(play(g, ...turns));
  assert.equal(a.tie, true);
});

test('Count-Up: Runde wird fortlaufend gezählt', () => {
  const a = analyze(play(createGame({ mode: MODES.COUNTUP, names: ['A', 'B'], settings: { rounds: 8 } }), [S(1)], [S(1)], [S(1)]));
  assert.equal(a.round, 2);
});

// ---------- Shanghai ----------

test('Shanghai: Single, Double und Triple des Rundenfeldes in einer Aufnahme gewinnt sofort', () => {
  const g = createGame({ mode: MODES.SHANGHAI, names: ['A', 'B'], settings: { rounds: 7 } });
  // Runde 1: Ziel 1
  const a = analyze(play(g, [S(1), D(1), T(1)]));
  assert.equal(a.finished, true);
  assert.equal(a.winner, 0);
  assert.equal(a.shanghai, true);
});

test('Shanghai: Rundenpunkte zählen nur das Rundenfeld', () => {
  const g = createGame({ mode: MODES.SHANGHAI, names: ['A', 'B'], settings: { rounds: 7 } });
  // Runde 1 (Ziel 1): A trifft S1 (1) und S5 (ignoriert). B trifft T1 (3).
  const a = analyze(play(g, [S(1), S(5), MISS], [T(1), MISS, MISS]));
  assert.equal(a.players[0].score, 1);
  assert.equal(a.players[1].score, 3);
  assert.equal(a.round, 2);
});

test('Shanghai: nach allen Runden gewinnt die höchste Summe', () => {
  const g = createGame({ mode: MODES.SHANGHAI, names: ['A', 'B'], settings: { rounds: 7 } });
  const turns = [];
  for (let r = 1; r <= 7; r++) turns.push([S(r)], [MISS]);
  const a = analyze(play(g, ...turns));
  assert.equal(a.finished, true);
  assert.equal(a.winner, 0);
  assert.equal(a.players[0].score, 28);
});

// ---------- Killer ----------

test('Killer: Wer das Doppel der eigenen Zahl trifft, wird Killer, Doppel der Gegner kosten Leben', () => {
  const g = createGame({ mode: MODES.KILLER, names: ['A', 'B', 'C'], settings: { lives: 3, numbers: [5, 10, 15] } });
  // A wird Killer (D5). B, C verfehlen. A wirft D10 → B verliert ein Leben.
  const a = analyze(play(g, [D(5)], [MISS], [MISS], [D(10)]));
  assert.equal(a.players[0].killer, true);
  assert.equal(a.players[1].alive, true);
  assert.equal(a.players[1].score, '♥♥');
  assert.equal(a.players[2].score, '♥♥♥');
});

test('Killer: Ausscheiden und letzter Überlebender gewinnt', () => {
  const g = createGame({ mode: MODES.KILLER, names: ['A', 'B'], settings: { lives: 3, numbers: [5, 10] } });
  // A wird Killer. B ist kein Killer, A killt B dreimal mit D10.
  const turns = [[D(5)], [MISS], [D(10)], [MISS], [D(10)], [MISS], [D(10)]];
  const a = analyze(play(g, ...turns));
  assert.equal(a.finished, true);
  assert.equal(a.winner, 0);
  assert.equal(a.players[1].alive, false);
});

test('Killer: ausgeschiedene Spieler sind nicht mehr dran', () => {
  const g = createGame({ mode: MODES.KILLER, names: ['A', 'B', 'C'], settings: { lives: 3, numbers: [5, 10, 15] } });
  const a = analyze(play(g, [D(5)], [MISS], [MISS]));
  assert.equal(a.current, 0, 'nach C wieder A');
});

test('Killer: Zufallszahlen sind eindeutig', () => {
  for (let i = 0; i < 20; i++) {
    const g = createGame({ mode: MODES.KILLER, names: ['A', 'B', 'C', 'D', 'E', 'F'] });
    assert.equal(new Set(g.settings.numbers).size, 6);
    assert.ok(g.settings.numbers.every((x) => x >= 1 && x <= 20));
  }
});

test('Modi-Optionen werden geprüft', () => {
  assert.throws(() => createGame({ mode: MODES.COUNTUP, names: ['A'], settings: { rounds: 5 } }), RangeError);
  assert.throws(() => createGame({ mode: MODES.KILLER, names: ['A'], settings: { lives: 1 } }), RangeError);
  assert.throws(() => createGame({ mode: MODES.SHANGHAI, names: ['A'], settings: { rounds: 3 } }), RangeError);
});
