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

export const MODES = { X01: 'x01', ATC: 'atc' };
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

export function createGame({ mode = MODES.X01, names = [], settings = {} } = {}) {
  if (mode !== MODES.X01 && mode !== MODES.ATC) throw new RangeError('Unbekannter Spielmodus');
  if (!Array.isArray(names) || names.length < 1 || names.length > MAX_PLAYERS) {
    throw new RangeError('Es sind 1 bis 6 Spieler möglich');
  }
  const players = names.map((n, i) => cleanName(n, i));
  const s = mode === MODES.X01 ? normalizeX01(settings) : normalizeAtc(settings);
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
  return game.mode === MODES.X01 ? analyzeX01(game) : analyzeAtc(game);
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

/**
 * Kürzester Weg zum Ausgang (1 bis 3 Pfeile) bei Restpunkten `score`.
 * Gibt die Pfeile zurück oder null, wenn es keinen gibt (z. B. 169).
 */
export function suggestCheckout(score, outRule = 'double') {
  if (!Number.isInteger(score) || score < 2 || score > 170) return null;
  const key = `${score}:${outRule}`;
  if (checkoutCache.has(key)) return checkoutCache.get(key);

  const finisherByValue = new Map();
  for (const d of ALL_DARTS) {
    if (canFinish(d, outRule) && !finisherByValue.has(d.v)) finisherByValue.set(d.v, d);
  }

  let result = null;
  if (finisherByValue.has(score)) {
    result = [finisherByValue.get(score)];
  } else {
    for (const a of ALL_DARTS) {
      const rest = score - a.v;
      if (rest > 0 && finisherByValue.has(rest)) {
        result = [a, finisherByValue.get(rest)];
        break;
      }
    }
  }
  if (!result) {
    outer: for (const a of ALL_DARTS) {
      for (const b of ALL_DARTS) {
        const rest = score - a.v - b.v;
        if (rest > 0 && finisherByValue.has(rest)) {
          result = [a, b, finisherByValue.get(rest)];
          break outer;
        }
      }
    }
  }
  checkoutCache.set(key, result);
  return result;
}
