// Spiellogik des Darts-Zählers. Keine Abhängigkeit zum DOM.
//
// Ein Spiel ist eine Liste von Aufnahmen (`events`). Jede Aufnahme enthält 1 bis 3 Pfeile.
// Der Zustand (Punkte, Legs, Ziel, Statistik) wird bei jeder Anzeige aus der Liste berechnet
// (`analyze`). „Rückgängig“ entfernt die letzte Aufnahme.
//
// Pfeil: { n, m }
//   n = 0            Fehlwurf (m = 1)
//   n = 1 bis 20     Feld, m = 1 Einfach, 2 Doppel, 3 Triple
//   n = 25           Bull, m = 1 Einfach-Bull (25), m = 2 Doppel-Bull (50)

export const MODES = {
  X01: 'x01',
  ATC: 'atc',
  CRICKET: 'cricket',
  COUNTUP: 'countup',
  KILLER: 'killer',
  SHANGHAI: 'shanghai',
};
export const COUNTUP_ROUNDS = [8, 10, 12];
export const KILLER_LIVES = [3, 5];
export const SHANGHAI_ROUNDS = [7, 20];
export const CRICKET_NUMBERS = [20, 19, 18, 17, 16, 15, 25];
export const X01_STARTS = [301, 501, 701];
export const IN_RULES = ['straight', 'double'];
export const OUT_RULES = ['straight', 'double', 'master'];
export const LEG_OPTIONS = [1, 2, 3, 4, 5];
export const ATC_RINGS = ['any', 'single', 'double', 'triple'];
export const MAX_PLAYERS = 6;
export const MAX_NAME_LENGTH = 20;
export const MAX_DARTS = 3;

const NUMBERS = Array.from({ length: 20 }, (_, i) => i + 1);

// Reihenfolge der Felder auf der Scheibe, im Uhrzeigersinn, beginnend oben.
export const BOARD_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

export const MISS = Object.freeze({ n: 0, m: 1 });

// ---------- Pfeile ----------

export function validateDart(d) {
  if (!d || typeof d !== 'object') throw new RangeError('Ungültiger Pfeil');
  const { n, m } = d;
  if (n === 0 && m === 1) return d;
  if (n === 25 && (m === 1 || m === 2)) return d;
  if (Number.isInteger(n) && n >= 1 && n <= 20 && (m === 1 || m === 2 || m === 3)) return d;
  throw new RangeError(`Ungültiger Pfeil: ${n} × ${m}`);
}

export function dart(n, m = 1) {
  return validateDart({ n, m });
}

export function dartValue(d) {
  if (d.n === 0) return 0;
  if (d.n === 25) return d.m === 2 ? 50 : 25;
  return d.n * d.m;
}

export function isDouble(d) {
  return d.m === 2 && (d.n === 25 || (d.n >= 1 && d.n <= 20));
}

export function isTriple(d) {
  return d.m === 3 && d.n >= 1 && d.n <= 20;
}

/** Kurzbezeichnung für Chips und Knöpfe: „T20“, „D16“, „S5“, „Bull“, „DB“, „–“. */
export function dartShort(d) {
  if (d.n === 0) return '–';
  if (d.n === 25) return d.m === 2 ? 'DB' : 'Bull';
  const prefix = d.m === 1 ? 'S' : d.m === 2 ? 'D' : 'T';
  return `${prefix}${d.n}`;
}

/** Erfüllt der Pfeil die Ausspielregel (Single-, Double- oder Master-out)? */
export function canFinish(d, outRule) {
  if (outRule === 'straight') return true;
  if (outRule === 'double') return isDouble(d);
  if (outRule === 'master') return isDouble(d) || isTriple(d);
  return false;
}

function ringMatches(rule, d) {
  if (d.n === 0) return false;
  if (rule === 'any') return true;
  if (rule === 'single') return d.m === 1;
  if (rule === 'double') return d.m === 2;
  if (rule === 'triple') return d.m === 3;
  return false;
}

// ---------- Spiel anlegen ----------

export function cleanName(raw, index = 0) {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
  return s || `Spieler ${index + 1}`;
}

function normalizeX01(o = {}) {
  const start = o.start ?? 501;
  if (!X01_STARTS.includes(start)) throw new RangeError('Ungültiger Startwert');
  const inRule = o.inRule ?? 'straight';
  if (!IN_RULES.includes(inRule)) throw new RangeError('Ungültige Einstiegsregel');
  const outRule = o.outRule ?? 'double';
  if (!OUT_RULES.includes(outRule)) throw new RangeError('Ungültige Ausstiegsregel');
  const legs = o.legs ?? 1;
  if (!LEG_OPTIONS.includes(legs)) throw new RangeError('Ungültige Legs-Anzahl');
  return { start, inRule, outRule, legs };
}

function normalizeAtc(o = {}) {
  const bull = o.bull ?? true;
  if (typeof bull !== 'boolean') throw new RangeError('Ungültige Bull-Option');
  const ring = o.ring ?? 'any';
  if (!ATC_RINGS.includes(ring)) throw new RangeError('Ungültige Ring-Regel');
  return { bull, ring };
}

function pickNumbers(count, rnd = Math.random) {
  const pool = Array.from({ length: 20 }, (_, i) => i + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

function normalizeSettings(mode, o, n) {
  switch (mode) {
    case MODES.X01:
      return normalizeX01(o);
    case MODES.ATC:
      return normalizeAtc(o);
    case MODES.CRICKET:
      return { cutThroat: o.cutThroat === true };
    case MODES.COUNTUP: {
      const rounds = o.rounds ?? 8;
      if (!COUNTUP_ROUNDS.includes(rounds)) throw new RangeError('Ungültige Rundenzahl');
      return { rounds };
    }
    case MODES.KILLER: {
      const lives = o.lives ?? 3;
      if (!KILLER_LIVES.includes(lives)) throw new RangeError('Ungültige Lebenszahl');
      // Zahlen werden zufällig verteilt, außer man übergibt sie (z. B. für Tests oder Rückspiele)
      let numbers = o.numbers;
      if (!Array.isArray(numbers) || numbers.length !== n || new Set(numbers).size !== n
          || numbers.some((x) => !Number.isInteger(x) || x < 1 || x > 20)) {
        numbers = pickNumbers(n);
      }
      return { lives, numbers };
    }
    case MODES.SHANGHAI: {
      const rounds = o.rounds ?? 7;
      if (!SHANGHAI_ROUNDS.includes(rounds)) throw new RangeError('Ungültige Rundenzahl');
      return { rounds };
    }
    default:
      throw new RangeError('Unbekannter Spielmodus');
  }
}

export function createGame({ mode = MODES.X01, names = [], settings = {} } = {}) {
  if (!Object.values(MODES).includes(mode)) throw new RangeError('Unbekannter Spielmodus');
  if (!Array.isArray(names) || names.length < 1 || names.length > MAX_PLAYERS) {
    throw new RangeError('Es sind 1 bis 6 Spieler möglich');
  }
  if (mode === MODES.KILLER && names.length < 2) throw new RangeError('Killer braucht mindestens 2 Spieler');
  const players = names.map((n, i) => cleanName(n, i));
  const s = normalizeSettings(mode, settings, players.length);
  return { version: 1, mode, players, settings: s, events: [] };
}

// ---------- Aufnahmen ----------

export function addTurn(game, darts) {
  if (analyze(game).finished) throw new Error('Das Spiel ist bereits beendet.');
  if (!Array.isArray(darts) || darts.length < 1 || darts.length > MAX_DARTS) {
    throw new RangeError('Eine Aufnahme hat 1 bis 3 Pfeile');
  }
  const clean = darts.map((d) => {
    validateDart(d);
    return { n: d.n, m: d.m };
  });
  return { ...game, events: [...game.events, { darts: clean }] };
}

export function undoLast(game) {
  if (!game.events.length) return game;
  return { ...game, events: game.events.slice(0, -1) };
}

/** Auswertung einer noch nicht gespeicherten Aufnahme, z. B. für Vorschau „Überworfen“. */
export function previewTurn(game, darts) {
  if (!darts.length) return null;
  const a = analyze({ ...game, events: [...game.events, { darts }] });
  return a.log[a.log.length - 1] ?? null;
}

// ---------- Auswertung ----------

function emptyStats() {
  return { darts: 0, turns: 0, points: 0, busts: 0, highest: 0, ton80: 0, hits: 0 };
}

export function analyze(game) {
  switch (game.mode) {
    case MODES.X01: return analyzeX01(game);
    case MODES.ATC: return analyzeAtc(game);
    case MODES.CRICKET: return analyzeCricket(game);
    case MODES.COUNTUP: return analyzeCountUp(game);
    case MODES.KILLER: return analyzeKiller(game);
    case MODES.SHANGHAI: return analyzeShanghai(game);
    default: throw new RangeError('Unbekannter Spielmodus');
  }
}

export function isFinished(game) {
  return analyze(game).finished;
}

/**
 * Eine Aufnahme bei X01. Gibt Restpunkte, Bust und Ende zurück.
 * Ein Bust setzt die Punkte der Aufnahme zurück und beendet sie.
 */
function applyX01Turn(darts, start, openedStart, s) {
  const bustResult = { score: start, opened: openedStart, points: 0, bust: true, finished: false };
  let score = start;
  let opened = openedStart;
  for (const d of darts) {
    if (s.inRule === 'double' && !opened) {
      if (!isDouble(d)) continue; // Zählt als Pfeil, bringt aber nichts
      opened = true;
    }
    const rest = score - dartValue(d);
    if (rest < 0) return bustResult;
    if (s.outRule !== 'straight' && rest === 1) return bustResult; // Mit 1 Punkt nicht zu beenden
    if (rest === 0) {
      if (!canFinish(d, s.outRule)) return bustResult;
      return { score: 0, opened: true, points: start, bust: false, finished: true };
    }
    score = rest;
  }
  return { score, opened, points: start - score, bust: false, finished: false };
}

function analyzeX01(game) {
  const { players, settings, events } = game;
  const n = players.length;
  const score = Array(n).fill(settings.start);
  const opened = Array(n).fill(false);
  const legs = Array(n).fill(0);
  const stats = players.map(emptyStats);
  const log = [];
  let leg = 1;
  let legStarter = 0;
  let current = 0;
  let winner = null;

  for (const ev of events) {
    if (winner !== null) break;
    const p = current;
    const before = score[p];
    const r = applyX01Turn(ev.darts, before, opened[p], settings);
    const st = stats[p];
    st.turns++;
    st.darts += ev.darts.length;
    st.points += r.points;
    if (r.bust) st.busts++;
    else if (r.points > st.highest) st.highest = r.points;
    if (!r.bust && r.points === 180 && ev.darts.length === 3) st.ton80++;

    score[p] = r.score;
    opened[p] = r.opened;
    log.push({ player: p, leg, darts: ev.darts, before, points: r.points, bust: r.bust, finished: r.finished });

    if (r.finished) {
      legs[p]++;
      if (legs[p] >= settings.legs) {
        winner = p;
        current = null;
      } else {
        // Neues Leg: Punkte zurücksetzen, der Anwurf wandert eins weiter
        leg++;
        legStarter = (legStarter + 1) % n;
        score.fill(settings.start);
        opened.fill(false);
        current = legStarter;
      }
    } else {
      current = (p + 1) % n;
    }
  }

  return {
    mode: MODES.X01,
    settings,
    leg,
    legStarter,
    current,
    winner,
    finished: winner !== null,
    log,
    players: players.map((name, i) => ({
      name,
      score: score[i],
      opened: opened[i],
      legs: legs[i],
      stats: { ...stats[i], legs: legs[i] },
    })),
  };
}

function targetLabel(v) {
  return v === 25 ? 'Bull' : String(v);
}

function analyzeAtc(game) {
  const { players, settings, events } = game;
  const n = players.length;
  const targets = settings.bull ? [...NUMBERS, 25] : [...NUMBERS];
  const progress = Array(n).fill(0);
  const stats = players.map(emptyStats);
  const log = [];
  let current = 0;
  let winner = null;

  for (const ev of events) {
    if (winner !== null) break;
    const p = current;
    let i = progress[p];
    let hits = 0;
    for (const d of ev.darts) {
      if (i >= targets.length) break;
      if (d.n === targets[i] && ringMatches(settings.ring, d)) {
        i++;
        hits++;
      }
    }
    progress[p] = i;
    const st = stats[p];
    st.turns++;
    st.darts += ev.darts.length;
    st.hits += hits;
    const finished = i >= targets.length;
    log.push({ player: p, leg: 1, darts: ev.darts, hits, finished });
    if (finished) {
      winner = p;
      current = null;
    } else {
      current = (p + 1) % n;
    }
  }

  const total = targets.length;
  return {
    mode: MODES.ATC,
    settings,
    leg: 1,
    current,
    winner,
    finished: winner !== null,
    log,
    total,
    players: players.map((name, i) => ({
      name,
      progress: progress[i],
      target: progress[i] < total ? targetLabel(targets[progress[i]]) : null,
      legs: 0,
      stats: stats[i],
    })),
  };
}

// ---------- Cricket ----------
// Felder 15 bis 20 und Bull. Ein Feld ist mit 3 Treffern geschlossen. Weitere Treffer
// bringen Punkte, solange ein Gegner das Feld noch offen hat. Cut-Throat: Die Punkte
// gehen an die Gegner, und wer die wenigsten hat, gewinnt.

function analyzeCricket(game) {
  const { players, settings, events } = game;
  const n = players.length;
  const K = CRICKET_NUMBERS.length;
  const marks = players.map(() => Array(K).fill(0));
  const points = Array(n).fill(0);
  const stats = players.map(emptyStats);
  const log = [];
  let current = 0;
  let winner = null;

  for (const ev of events) {
    if (winner !== null) break;
    const p = current;
    const others = players.map((_, i) => i).filter((i) => i !== p);
    const st = stats[p];
    let gained = 0;
    let scored = 0;
    st.turns++;
    st.darts += ev.darts.length;
    for (const d of ev.darts) {
      const k = CRICKET_NUMBERS.indexOf(d.n); // Fehlwurf und Felder unter 15 zählen nicht
      if (k < 0) continue;
      const value = d.n === 25 ? 25 : d.n;
      for (let i = 0; i < d.m; i++) {
        if (marks[p][k] < 3) {
          marks[p][k]++;
          continue;
        }
        const open = others.filter((o) => marks[o][k] < 3);
        if (!open.length) continue; // Feld bei allen geschlossen, keine Punkte mehr
        scored += value;
        if (settings.cutThroat) {
          for (const o of open) points[o] += value;
        } else {
          points[p] += value;
          gained += value;
        }
      }
    }
    st.points += gained;
    const closedAll = marks[p].every((m) => m >= 3);
    const won = closedAll && (settings.cutThroat
      ? others.every((o) => points[p] <= points[o])
      : others.every((o) => points[p] >= points[o]));
    if (won) {
      winner = p;
      current = null;
    } else {
      current = (p + 1) % n;
    }
    const sub = !scored ? 'keine Punkte' : settings.cutThroat ? `an Gegner +${scored}` : `+${scored}`;
    log.push({ player: p, leg: 1, darts: ev.darts, points: gained, finished: won, shown: points[p], sub });
  }

  return {
    mode: MODES.CRICKET,
    settings,
    leg: 1,
    current,
    winner,
    finished: winner !== null,
    log,
    total: K,
    marks,
    players: players.map((name, i) => {
      const closed = marks[i].filter((m) => m >= 3).length;
      return {
        name,
        legs: 0,
        score: points[i],
        meta: `${closed}/${K} zu · ${stats[i].darts} Pf.`,
        summary: `${points[i]} Punkte · ${closed} von ${K} Feldern zu`,
        closed,
        stats: stats[i],
      };
    }),
  };
}

// ---------- Count-Up ----------
// Alle Pfeile zählen. Nach der festgelegten Rundenzahl gewinnt die höchste Summe.

function analyzeCountUp(game) {
  const { players, settings, events } = game;
  const n = players.length;
  const total = Array(n).fill(0);
  const stats = players.map(emptyStats);
  const log = [];
  const totalTurns = settings.rounds * n;
  let t = 0;
  let finished = false;

  for (const ev of events) {
    if (finished) break;
    const p = t % n;
    const pts = ev.darts.reduce((acc, d) => acc + dartValue(d), 0);
    const round = Math.floor(t / n) + 1;
    total[p] += pts;
    stats[p].turns++;
    stats[p].darts += ev.darts.length;
    stats[p].points += pts;
    t++;
    const done = t >= totalTurns;
    log.push({ player: p, leg: 1, darts: ev.darts, points: pts, finished: done, round, shown: total[p], sub: `+${pts}` });
    if (done) finished = true;
  }

  const best = finished ? Math.max(...total) : null;
  const winner = finished ? total.indexOf(best) : null;
  const tie = finished && total.filter((x) => x === best).length > 1;
  const round = Math.min(Math.floor(t / n) + 1, settings.rounds);
  return {
    mode: MODES.COUNTUP,
    settings,
    leg: 1,
    current: finished ? null : t % n,
    winner,
    tie,
    finished,
    log,
    round,
    rounds: settings.rounds,
    players: players.map((name, i) => ({
      name,
      legs: 0,
      score: total[i],
      meta: `${stats[i].darts} Pf.`,
      summary: `${total[i]} Punkte`,
      stats: stats[i],
    })),
  };
}

// ---------- Shanghai ----------
// Runde r zählt das Feld r (1 bis Rundenzahl). Single, Doppel und Triple desselben Feldes
// in einer Aufnahme ist ein Shanghai und gewinnt sofort.

function analyzeShanghai(game) {
  const { players, settings, events } = game;
  const n = players.length;
  const total = Array(n).fill(0);
  const stats = players.map(emptyStats);
  const log = [];
  const totalTurns = settings.rounds * n;
  let t = 0;
  let finished = false;
  let shanghaiWinner = null;

  for (const ev of events) {
    if (finished) break;
    const p = t % n;
    const target = Math.floor(t / n) + 1;
    let pts = 0;
    const mults = new Set();
    for (const d of ev.darts) {
      if (d.n === target) {
        pts += dartValue(d);
        mults.add(d.m);
      }
    }
    const shanghai = mults.has(1) && mults.has(2) && mults.has(3);
    total[p] += pts;
    stats[p].turns++;
    stats[p].darts += ev.darts.length;
    stats[p].points += pts;
    t++;
    const done = shanghai || t >= totalTurns;
    if (shanghai) shanghaiWinner = p;
    log.push({ player: p, leg: 1, darts: ev.darts, points: pts, finished: done, round: target, shanghai, shown: total[p], sub: `+${pts}` });
    if (done) finished = true;
  }

  const best = finished ? Math.max(...total) : null;
  const winner = !finished ? null : shanghaiWinner ?? total.indexOf(best);
  const tie = finished && shanghaiWinner === null && total.filter((x) => x === best).length > 1;
  const round = Math.min(Math.floor(t / n) + 1, settings.rounds);
  return {
    mode: MODES.SHANGHAI,
    settings,
    leg: 1,
    current: finished ? null : t % n,
    winner,
    tie,
    finished,
    shanghai: shanghaiWinner !== null,
    log,
    round,
    rounds: settings.rounds,
    players: players.map((name, i) => ({
      name,
      legs: 0,
      score: total[i],
      meta: finished ? `${stats[i].darts} Pf.` : `Ziel ${round}`,
      summary: `${total[i]} Punkte`,
      stats: stats[i],
    })),
  };
}

// ---------- Killer ----------
// Jeder hat eine Zahl. Wer das Doppel seiner Zahl trifft, wird Killer. Als Killer kosten
// Doppel der Zahlen der Gegner je ein Leben. Wer keine Leben mehr hat, scheidet aus.

function analyzeKiller(game) {
  const { players, settings, events } = game;
  const n = players.length;
  const lives = Array(n).fill(settings.lives);
  const killer = Array(n).fill(false);
  const stats = players.map(emptyStats);
  const log = [];
  const alive = (q) => lives[q] > 0;
  const nextAlive = (from) => {
    for (let i = 1; i <= n; i++) {
      const q = (from + i) % n;
      if (alive(q)) return q;
    }
    return null;
  };
  let current = 0;
  let winner = null;

  for (const ev of events) {
    if (winner !== null) break;
    const p = current;
    const st = stats[p];
    st.turns++;
    st.darts += ev.darts.length;
    for (const d of ev.darts) {
      if (d.m !== 2 || d.n < 1 || d.n > 20) continue; // nur Doppel zählen
      if (!killer[p]) {
        if (d.n === settings.numbers[p]) killer[p] = true;
        continue;
      }
      for (let q = 0; q < n; q++) {
        if (q !== p && alive(q) && settings.numbers[q] === d.n) lives[q] = Math.max(0, lives[q] - 1);
      }
    }
    const aliveCount = lives.filter((l) => l > 0).length;
    const done = aliveCount <= 1;
    if (done) winner = lives.findIndex((l) => l > 0);
    log.push({
      player: p,
      leg: 1,
      darts: ev.darts,
      finished: done,
      shown: lives[p] > 0 ? '♥'.repeat(lives[p]) : '✕',
      sub: killer[p] ? 'Killer' : `Zahl ${settings.numbers[p]}`,
    });
    current = done ? null : nextAlive(p);
  }

  return {
    mode: MODES.KILLER,
    settings,
    leg: 1,
    current: winner !== null ? null : current,
    winner,
    finished: winner !== null,
    log,
    players: players.map((name, i) => ({
      name,
      legs: 0,
      score: lives[i] > 0 ? '♥'.repeat(lives[i]) : '✕',
      meta: `Zahl ${settings.numbers[i]}${killer[i] ? ' · Killer' : ''}`,
      summary: lives[i] > 0 ? `${lives[i]} Leben${killer[i] ? ', Killer' : ''}` : 'ausgeschieden',
      alive: lives[i] > 0,
      killer: killer[i],
      number: settings.numbers[i],
      stats: stats[i],
    })),
  };
}

/** Durchschnitt pro 3 Pfeile (X01). */
export function threeDartAverage(stats) {
  return stats.darts > 0 ? (stats.points / stats.darts) * 3 : 0;
}

// ---------- Checkout-Vorschläge ----------

const ALL_DARTS = (() => {
  const list = [];
  for (let n = 1; n <= 20; n++) for (let m = 1; m <= 3; m++) list.push({ n, m, v: n * m });
  list.push({ n: 25, m: 1, v: 25 }, { n: 25, m: 2, v: 50 });
  return list.sort((a, b) => b.v - a.v);
})();

const checkoutCache = new Map();

// Beliebte Doubles zuerst: Sie lassen nach einem Treffer im Single wieder ein Double übrig.
const GOOD_DOUBLES = [20, 16, 18, 12, 10, 8, 14, 6, 4, 2];

/** Wie unbequem ist der letzte Pfeil? Kleiner ist besser. */
function finishCost(d, outRule) {
  if (outRule === 'straight') return d.n === 25 ? 3 * d.m : [0, 4, 3][d.m - 1];
  if (d.n === 25) return 20;
  if (d.m === 3) return 8;
  const i = GOOD_DOUBLES.indexOf(d.n);
  return i >= 0 ? i * 0.7 : 9 + d.n * 0.1;
}

/** Wie unbequem ist ein Pfeil zum Stellen? Single vor Triple vor Bull und Double, hohe Triple zuerst. */
function setupCost(d) {
  if (d.n === 25) return d.m === 2 ? 9 : 4;
  return [1, 7, 3 + (20 - d.n) * 0.15][d.m - 1];
}

/**
 * Weg zum Ausgang (1 bis 3 Pfeile) bei Restpunkten `score`. Der kürzeste Weg gewinnt, bei gleicher
 * Länge der übliche: 60 ergibt S20, D20 und nicht T18, D3.
 * Gibt die Pfeile zurück oder null, wenn es keinen gibt (z. B. 169).
 */
export function suggestCheckout(score, outRule = 'double') {
  if (!Number.isInteger(score) || score < 1 || score > 180) return null;
  const key = `${score}:${outRule}`;
  if (checkoutCache.has(key)) return checkoutCache.get(key);

  const finishers = new Map(); // Wert → bester letzter Pfeil
  for (const d of ALL_DARTS) {
    if (!canFinish(d, outRule)) continue;
    const best = finishers.get(d.v);
    if (!best || finishCost(d, outRule) < finishCost(best, outRule)) finishers.set(d.v, d);
  }

  let result = null;
  let cost = Infinity;
  const consider = (setup, last) => {
    if (!last) return;
    const c = setup.reduce((sum, d) => sum + setupCost(d), 0) + finishCost(last, outRule);
    if (c < cost) {
      cost = c;
      result = [...setup, last];
    }
  };

  consider([], finishers.get(score));
  if (!result) for (const a of ALL_DARTS) consider([a], finishers.get(score - a.v));
  if (!result) {
    ALL_DARTS.forEach((a, i) => {
      for (const b of ALL_DARTS.slice(i)) consider([a, b], finishers.get(score - a.v - b.v));
    });
  }
  checkoutCache.set(key, result);
  return result;
}
