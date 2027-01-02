// Oberfläche des Darts-Zählers. Die Regeln stehen in game.js, die Scheibe in dartboard.js.

import {
  MODES,
  CRICKET_NUMBERS,
  MAX_DARTS,
  MAX_PLAYERS,
  MISS,
  analyze,
  addTurn,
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
} from './game.js';
import { boardMarkup, dartAt, markersMarkup, svgPoint } from './dartboard.js';

const STORAGE_KEY = 'zaehler-darts:v1';
const COUNTDOWN_MS = 6000;
const LABEL = {
  inRule: { straight: 'Single-in', double: 'Double-in' },
  outRule: { straight: 'Single-out', double: 'Double-out', master: 'Master-out' },
  ring: { any: 'beliebige Ringe', single: 'nur Single', double: 'nur Double', triple: 'nur Triple' },
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const stripPos = (d) => ({ n: d.n, m: d.m });

// ---------- Zustand ----------

function defaultSetup() {
  return { mode: MODES.X01, start: 501, inRule: 'straight', outRule: 'double', legs: 1, bull: true, ring: 'any', cutThroat: false, cuRounds: 8, lives: 3, shRounds: 7, inputView: 'buttons', names: ['', ''] };
}

function loadPersisted() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return null;
    if (raw.game) {
      try {
        analyze(raw.game);
      } catch {
        raw.game = null;
      }
    }
    return raw;
  } catch {
    return null;
  }
}

const saved = loadPersisted();
const state = {
  screen: 'setup',
  game: saved?.game ?? null,
  pending: [],     // Pfeile der laufenden Aufnahme (dart + optional x/y)
  view: saved?.view === 'board' ? 'board' : 'buttons',
  mult: 1,
  setup: { ...defaultSetup(), ...(saved?.setup ?? {}) },
  keepAwake: saved?.keepAwake === true,
  wait: null,      // Countdown vor dem Speichern: { endAt, timeout, tick }
};

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      game: state.game,
      view: state.view,
      setup: state.setup,
      keepAwake: state.keepAwake,
    }));
  } catch {
    toast('Speichern im Browser nicht möglich.');
  }
}

// ---------- Hilfen ----------

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

function confirmDialog(text, okLabel = 'Ja') {
  const d = $('#confirm');
  if (typeof d.showModal !== 'function') return Promise.resolve(window.confirm(text));
  $('#confirm-text').textContent = text;
  $('#confirm-ok').textContent = okLabel;
  return new Promise((resolve) => {
    d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
    d.showModal();
  });
}

let screenShown = false;

function show(name) {
  state.screen = name;
  const board = $('#board-dialog');
  if (board.open) board.close(); // Tafel gehört zum Spielbildschirm
  for (const id of ['setup', 'play', 'end']) $(`#${id}`).hidden = id !== name;
  window.scrollTo({ top: 0 });
  if (screenShown) $(`#${name}-title`).focus({ preventScroll: true }); // nicht beim ersten Laden
  screenShown = true;
  document.title = name === 'play' && state.game
    ? `${modeTitle(state.game)} – Darts-Zähler`
    : 'Darts-Zähler';
}

function modeTitle(game) {
  const s = game.settings;
  switch (game.mode) {
    case MODES.X01: return `X01 · ${s.start}`;
    case MODES.ATC: return 'Around the Clock';
    case MODES.CRICKET: return s.cutThroat ? 'Cricket · Cut-Throat' : 'Cricket';
    case MODES.COUNTUP: return `Count-Up · ${s.rounds} Runden`;
    case MODES.KILLER: return `Killer · ${s.lives} Leben`;
    case MODES.SHANGHAI: return `Shanghai · ${s.rounds} Runden`;
    default: return '';
  }
}

const MODE_HINT = {
  x01: 'Punkte abziehen, bis 0 erreicht ist. Mit Double-out endet man nur auf einem Double.',
  atc: 'Der Reihe nach 1 bis 20 (und Bull) treffen. Wer zuerst fertig ist, gewinnt.',
  cricket: 'Felder 15 bis 20 und Bull schließen (drei Treffer) und dann Punkte sammeln.',
  countup: 'Alle Pfeile zählen. Wer nach den Runden die meisten Punkte hat, gewinnt.',
  killer: 'Erst Killer werden, dann die Gegner ausschalten. Der letzte Überlebende gewinnt.',
  shanghai: 'Jede Runde zählt ein Feld. Shanghai in einer Aufnahme gewinnt sofort.',
};

function settingsFromSetup(s) {
  switch (s.mode) {
    case MODES.X01: return { start: s.start, inRule: s.inRule, outRule: s.outRule, legs: s.legs };
    case MODES.ATC: return { bull: s.bull, ring: s.ring };
    case MODES.CRICKET: return { cutThroat: s.cutThroat };
    case MODES.COUNTUP: return { rounds: s.cuRounds };
    case MODES.KILLER: return { lives: s.lives };
    case MODES.SHANGHAI: return { rounds: s.shRounds };
    default: return {};
  }
}

// Untertitel der Spielansicht je Modus
function playSub(game, a) {
  const s = game.settings;
  switch (game.mode) {
    case MODES.X01:
      return `Leg ${a.leg} · ${LABEL.inRule[s.inRule]} · ${LABEL.outRule[s.outRule]}${s.legs > 1 ? ` · ${s.legs} Legs` : ''}`;
    case MODES.ATC:
      return `${LABEL.ring[s.ring]} · ${s.bull ? 'mit Bull' : 'ohne Bull'}`;
    case MODES.CRICKET:
      return s.cutThroat ? 'Cut-Throat · Punkte gehen an die Gegner' : 'Punkte für offene Felder';
    case MODES.COUNTUP:
      return `Runde ${a.round} von ${a.rounds} · höchste Summe gewinnt`;
    case MODES.KILLER:
      return `Leben: ${s.lives} · Double der eigenen Zahl = Killer`;
    case MODES.SHANGHAI:
      return `Runde ${a.round} von ${a.rounds} · Shanghai = S + D + T`;
    default:
      return '';
  }
}

// Spielerkarte für alle Modi außer Cricket
function playerCard(game, a, p, i) {
  const current = i === a.current;
  const st = p.stats;
  let main;
  let meta;
  switch (game.mode) {
    case MODES.X01: {
      main = `<div class="score">${p.score}</div>`;
      const notOpen = game.settings.inRule === 'double' && !p.opened && p.score === game.settings.start;
      meta = `Ø ${threeDartAverage(st).toFixed(1)} · ${st.darts} Pf.${p.legs ? ` · ${p.legs} L` : ''}${notOpen ? ' · zu' : ''}`;
      break;
    }
    case MODES.ATC: {
      const pct = Math.round((p.progress / a.total) * 100);
      main = `<div class="score">${p.target ?? '✓'}</div><div class="bar" aria-hidden="true"><span style="width:${pct}%"></span></div>`;
      meta = `${p.progress}/${a.total} · ${st.hits} Tr.`;
      break;
    }
    default:
      main = `<div class="score">${esc(String(p.score))}</div>`;
      meta = p.meta;
  }
  return `
        <article class="player${current ? ' current' : ''}" aria-current="${current ? 'true' : 'false'}">
          <header class="player-head">
            <span class="pname">${esc(p.name)}</span>
            ${current ? '<span class="badge">am Wurf</span>' : ''}
          </header>
          ${main}
          <p class="meta">${esc(meta)}</p>
        </article>`;
}

// Cricket: Marken je Feld (/ = 1, X = 2, ⊗ = zu) und Punkte je Spieler
function cricketTable(a) {
  const mark = (m) => (m >= 3 ? '⊗' : m === 2 ? 'X' : m === 1 ? '/' : '');
  const head = a.players
    .map((p, i) => `<th scope="col" class="${i === a.current ? 'cur' : ''}"><span class="bd-name">${esc(p.name)}</span><small>${p.score} Pkt.</small></th>`)
    .join('');
  const rows = CRICKET_NUMBERS.map((num, k) => `<tr><th scope="row">${num === 25 ? 'Bull' : num}</th>${a.players
    .map((_, i) => `<td class="${a.marks[i][k] >= 3 ? 'closed' : ''}">${mark(a.marks[i][k])}</td>`)
    .join('')}</tr>`).join('');
  return `<table class="cricket-table"><thead><tr><th scope="col"><span class="sr-only">Feld</span></th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

// Hinweiszeile für den Spieler am Wurf
function hintText(game, a, cur, pv, left) {
  if (!cur) return '';
  const s = game.settings;
  switch (game.mode) {
    case MODES.X01:
      // Rest steht im Chip, Checkout darunter
      if (pv?.bust) return 'Überworfen – zählt 0';
      if (pv?.finished) return 'Ausgecheckt!';
      return '';
    case MODES.ATC:
      return pv?.finished ? 'Alle Ziele erreicht!' : `Ziel: ${cur.target}`;
    case MODES.CRICKET: {
      const open = CRICKET_NUMBERS.filter((_, k) => a.marks[a.current][k] < 3).map((n) => (n === 25 ? 'Bull' : String(n)));
      return open.length ? `Noch offen: ${open.join(' · ')}` : 'Alle Felder zu';
    }
    case MODES.COUNTUP:
      return 'Alle Pfeile zählen';
    case MODES.SHANGHAI:
      return `Ziel: Feld ${a.round}`;
    case MODES.KILLER:
      return cur.killer
        ? 'Killer: Doubles der Gegner kosten Leben'
        : `Triff das Double der ${cur.number}, um Killer zu werden`;
    default:
      return '';
  }
}

// ---------- Wachhalten (Bildschirm bleibt an) ----------
// 1. Screen Wake Lock API, nur über HTTPS oder localhost verfügbar.
// 2. Rückfall: stummes Mini-Video in Schleife. Mobile Browser halten den Bildschirm dabei an.

const wake = { sentinel: null, video: null, mode: null };

function keepVideo() {
  if (wake.video) return wake.video;
  const v = document.createElement('video');
  v.muted = true;
  v.loop = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.setAttribute('playsinline', '');
  v.setAttribute('muted', '');
  v.setAttribute('aria-hidden', 'true');
  Object.assign(v.style, { position: 'fixed', left: '0', bottom: '0', width: '2px', height: '2px', opacity: '0', pointerEvents: 'none' });
  v.innerHTML = '<source src="media/keepalive.webm" type="video/webm"><source src="media/keepalive.mp4" type="video/mp4">';
  document.body.append(v);
  wake.video = v;
  return v;
}

async function requestWakeLock() {
  if (!('wakeLock' in navigator) || !window.isSecureContext) return false;
  try {
    wake.sentinel = await navigator.wakeLock.request('screen');
    wake.sentinel.addEventListener('release', () => {
      wake.sentinel = null;
      if (wake.mode === 'lock') wake.mode = null;
      renderKeep();
    });
    return true;
  } catch {
    return false;
  }
}

async function startKeepAwake() {
  // Das Video wird sofort gestartet, damit der Browser es aus der Tipp-Geste heraus erlaubt.
  const videoPlaying = keepVideo().play().then(() => true, () => false);
  const locked = await requestWakeLock();
  const videoOk = await videoPlaying;
  wake.mode = locked ? 'lock' : videoOk ? 'video' : null;
  renderKeep();
  return wake.mode !== null;
}

function stopKeepAwake() {
  wake.video?.pause();
  wake.sentinel?.release?.().catch(() => {});
  wake.sentinel = null;
  wake.mode = null;
}

async function setKeepAwake(on) {
  state.keepAwake = on;
  save();
  if (on) {
    const ok = await startKeepAwake();
    if (!ok) toast('Dieser Browser kann den Bildschirm nicht wachhalten.');
  } else {
    stopKeepAwake();
  }
  renderKeep();
}

function renderKeep() {
  // „Wach“ gibt es nur im Hauptmenü, nicht mehr in der Spielansicht
  $('#keep-setup').checked = state.keepAwake;
}

// ---------- Einstellungen ----------

function renderSetup() {
  const s = state.setup;
  for (const seg of $$('#setup-form .seg[data-key]')) {
    const key = seg.dataset.key;
    for (const b of $$('button[data-value]', seg)) {
      b.setAttribute('aria-checked', String(String(s[key]) === b.dataset.value));
    }
  }
  for (const f of $$('#setup-form [data-modes]')) f.hidden = !f.dataset.modes.split(' ').includes(s.mode);
  $('#atc-bull').checked = s.bull;
  $('#cut-throat').checked = !!s.cutThroat;
  $('#mode-hint').textContent = MODE_HINT[s.mode] ?? '';

  renderNames();
  $('#btn-resume').hidden = !(state.game && !isFinished(state.game));
  renderKeep();
}

function renderNames() {
  const ol = $('#player-inputs');
  const names = state.setup.names;
  ol.innerHTML = names
    .map(
      (name, i) => `
      <li class="player-input">
        <label class="sr-only" for="name-${i}">Name von Spieler ${i + 1}</label>
        <input id="name-${i}" data-i="${i}" maxlength="20" placeholder="Spieler ${i + 1}" value="${esc(name)}" autocomplete="off" enterkeyhint="next">
        <button type="button" class="icon" data-remove="${i}" aria-label="Spieler ${i + 1} entfernen" ${names.length <= 1 ? 'disabled' : ''}>✕</button>
      </li>`,
    )
    .join('');
  $('#btn-add-player').disabled = names.length >= MAX_PLAYERS;
}

function bindSetup() {
  for (const seg of $$('#setup-form .seg[data-key]')) {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-value]');
      if (!b) return;
      const v = b.dataset.value;
      state.setup[seg.dataset.key] = /^\d+$/.test(v) ? Number(v) : v;
      if (seg.dataset.key === 'inputView') {
        // Eingabeart jederzeit im Menü änderbar: wirkt sofort auf das laufende Spiel
        state.view = v === 'board' ? 'board' : 'buttons';
      }
      save();
      renderSetup();
    });
  }
  $('#cut-throat').addEventListener('change', (e) => {
    state.setup.cutThroat = e.target.checked;
    save();
  });
  $('#atc-bull').addEventListener('change', (e) => {
    state.setup.bull = e.target.checked;
    save();
  });
  $('#keep-setup').addEventListener('change', (e) => setKeepAwake(e.target.checked));
  $('#player-inputs').addEventListener('input', (e) => {
    const i = Number(e.target.dataset.i);
    if (Number.isInteger(i)) {
      state.setup.names[i] = e.target.value;
      save();
    }
  });
  $('#player-inputs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-remove]');
    if (!b) return;
    state.setup.names.splice(Number(b.dataset.remove), 1);
    save();
    renderSetup();
  });
  $('#btn-add-player').addEventListener('click', () => {
    if (state.setup.names.length >= MAX_PLAYERS) return;
    state.setup.names.push('');
    save();
    renderSetup();
    $(`#name-${state.setup.names.length - 1}`)?.focus();
  });
  $('#setup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const s = state.setup;
    const names = s.names.map((n, i) => cleanName(n, i));
    const settings = settingsFromSetup(s);
    let game;
    try {
      game = createGame({ mode: s.mode, names, settings });
    } catch (err) {
      toast(err.message);
      return;
    }
    if (state.game && !isFinished(state.game)) {
      const ok = await confirmDialog('Das laufende Spiel wird verworfen. Neues Spiel starten?', 'Verwerfen');
      if (!ok) return;
    }
    clearWait();
    state.game = game;
    state.pending = [];
    state.view = s.inputView === 'board' ? 'board' : 'buttons';
    save();
    show('play');
    renderPlay();
  });
  $('#btn-resume').addEventListener('click', () => {
    show('play');
    renderPlay();
  });
}

// ---------- Spiel ----------

function buildPad() {
  $('#numbers').innerHTML = Array.from({ length: 20 }, (_, i) => i + 1)
    .map((n) => `<button type="button" class="key key-num" data-n="${n}"><span class="sr-only">Feld </span><b>${n}</b><small aria-hidden="true"></small></button>`)
    .join('');
}

function buildBoard() {
  const svg = $('#board');
  svg.innerHTML = `<g>${boardMarkup()}</g><g id="markers"></g>`;
  svg.addEventListener('click', (e) => {
    if (!state.game || isFinished(state.game) || waiting()) return;
    const p = svgPoint(svg, e.clientX, e.clientY);
    addDart(dartAt(p.x, p.y));
  });
}

const waiting = () => state.wait !== null;

/** Pfeil setzen. Ist die Aufnahme vollständig (3 Pfeile, Bust oder Ende), startet der Countdown. */
function addDart(d) {
  if (!state.game || isFinished(state.game) || waiting()) return;
  if (state.pending.length >= MAX_DARTS) return;
  state.pending = [...state.pending, d];
  state.mult = 1; // Nach jeder Erfassung wieder Single
  const pv = previewTurn(state.game, state.pending.map(stripPos));
  if (state.pending.length >= MAX_DARTS || pv?.bust || pv?.finished) {
    beginWait();
  } else {
    renderPlay();
  }
}

// ---------- Countdown vor dem Speichern ----------

function beginWait() {
  if (waiting()) return;
  state.wait = { endAt: Date.now() + COUNTDOWN_MS, timeout: null, tick: null };
  state.wait.timeout = setTimeout(finishWait, COUNTDOWN_MS);
  state.wait.tick = setInterval(tickWait, 200);
  $('#wait').hidden = false;
  tickWait();
  renderPlay();
}

function tickWait() {
  const w = state.wait;
  if (!w) return;
  const remaining = Math.max(0, w.endAt - Date.now());
  $('#wait-sec').textContent = String(Math.ceil(remaining / 1000));
  $('#wait-bar').style.transform = `scaleX(${(remaining / COUNTDOWN_MS).toFixed(3)})`;
  if (remaining <= 0) finishWait(); // Falls der Timer im Hintergrund verzögert war
}

function clearWait() {
  const w = state.wait;
  if (!w) return;
  clearTimeout(w.timeout);
  clearInterval(w.tick);
  state.wait = null;
  $('#wait').hidden = true;
}

function finishWait() {
  clearWait();
  commitTurn();
}

function cancelWait() {
  if (!waiting()) return;
  clearWait();
  renderPlay();
  toast('Abgebrochen. Die Pfeile bleiben zum Korrigieren stehen.');
}

// ---------- Aufnahme speichern ----------

function commitTurn() {
  if (!state.pending.length || !state.game) return;
  const before = analyze(state.game);
  const game = addTurn(state.game, state.pending.map(stripPos));
  const after = analyze(game);
  const entry = after.log[after.log.length - 1];
  state.game = game;
  state.pending = [];
  save();

  if (after.finished) {
    renderEnd();
    show('end');
    return;
  }
  if (entry?.bust) {
    toast(`Überworfen. ${before.players[entry.player].name} bleibt bei ${before.players[entry.player].score}.`);
  } else if (entry?.finished && after.mode === MODES.X01) {
    const next = after.players[after.current].name;
    toast(`Leg für ${after.players[entry.player].name}. Nächster Anwurf: ${next}.`);
  }
  renderPlay();
}

function undoTurn() {
  if (!state.game || waiting()) return;
  // 1. Liegen Pfeile der laufenden Aufnahme im Puffer: nur den letzten Pfeil zurücknehmen
  if (state.pending.length) {
    state.pending = state.pending.slice(0, -1);
    renderPlay();
    return;
  }
  // 2. Sonst die letzte gespeicherte Aufnahme wieder öffnen, damit sie pfeilweise korrigiert werden kann
  if (!state.game.events.length) {
    toast('Nichts zum Zurücknehmen.');
    return;
  }
  const last = state.game.events[state.game.events.length - 1];
  state.pending = last.darts.map((d) => ({ n: d.n, m: d.m }));
  state.game = undoLast(state.game);
  save();
  toast('Aufnahme wieder geöffnet. Pfeile korrigieren oder aufnehmen.');
  renderPlay();
}

// Checkout-Empfehlungen für X01: immer für die eingestellte Ausstiegsregel.
// Bei Single-out zusätzlich die Double-out-Variante, sofern es sie gibt.
function checkoutHtml(game, rest) {
  const out = game.settings.outRule;
  if (rest < (out === 'straight' ? 1 : 2) || rest > (out === 'double' ? 170 : 180)) return '';
  const fmt = (darts) => darts.map(dartShort).join(' · ');
  const main = suggestCheckout(rest, out);
  const dbl = out === 'straight' ? suggestCheckout(rest, 'double') : null;
  const rows = [];
  if (main) {
    const same = dbl && fmt(main) === fmt(dbl);
    const label = out === 'straight' ? (same ? 'Single- & Double-out' : 'Single-out') : LABEL.outRule[out];
    rows.push(`<p><span class="co-label">${label}</span> <b>${fmt(main)}</b><small>${main.length} Pf.</small></p>`);
  }
  if (dbl && !(main && fmt(main) === fmt(dbl))) {
    rows.push(`<p><span class="co-label">Double-out</span> <b>${fmt(dbl)}</b><small>${dbl.length} Pf.</small></p>`);
  }
  return rows.length ? rows.join('') : '<p><span class="co-label">Checkout</span> <b>kein Weg in 3 Pfeilen</b></p>';
}

function renderPlay() {
  const game = state.game;
  if (!game) return;
  const a = analyze(game);
  const pendingDarts = state.pending.map(stripPos);
  const pv = pendingDarts.length ? previewTurn(game, pendingDarts) : null;
  const left = MAX_DARTS - state.pending.length;
  const lock = waiting();

  const root = $('#play');
  root.dataset.view = state.view;
  root.classList.toggle('is-waiting', lock);

  const isCricket = game.mode === MODES.CRICKET;
  $('#play-title').textContent = modeTitle(game);
  $('#play-sub').textContent = playSub(game, a);

  // Spielstand: Karten, bei Cricket eine Tabelle
  const sb = $('#scoreboard');
  sb.classList.toggle('cricket', isCricket);
  if (isCricket) {
    sb.style.removeProperty('--cols');
    sb.innerHTML = cricketTable(a);
  } else {
    sb.style.setProperty('--cols', String(a.players.length <= 2 ? a.players.length : 3));
    sb.innerHTML = a.players.map((p, i) => playerCard(game, a, p, i)).join('');
  }

  // Am Wurf und Hinweis
  const cur = a.players[a.current];
  $('#current-name').textContent = cur ? cur.name : 'Spielende';
  $('#turn-hint').textContent = hintText(game, a, cur, pv, left);

  // Rest (X01) und Checkout-Empfehlungen
  const isX01 = game.mode === MODES.X01;
  const restNow = cur ? (pv && !pv.bust ? pv.before - pv.points : cur.score) : null;
  const co = $('#checkout');
  co.innerHTML = isX01 && cur && !pv?.bust && !pv?.finished ? checkoutHtml(game, restNow) : '';
  co.hidden = !co.innerHTML;

  // Pfeil-Chips
  $('#dart-slots').innerHTML = Array.from({ length: MAX_DARTS }, (_, i) => {
    const d = state.pending[i];
    if (!d) return '<div class="slot empty" aria-label="Pfeil offen"><span>–</span></div>';
    return `<div class="slot"><span class="slot-label">${dartShort(d)}</span><small>${dartValue(d)}</small></div>`;
  }).join('');
  // Ziel-Chip: Around the Clock (mit den Pfeilen dieser Aufnahme), Shanghai (Rundenfeld),
  // Killer (eigene Zahl). Sonst die Punktesumme der Aufnahme.
  const chip = $('#target-chip');
  const sumEl = $('#turn-sum').parentElement;
  chip.querySelector('.t-label').textContent = game.mode === MODES.X01 ? 'Rest' : 'Ziel';
  let chipVal = null;
  let chipDone = false;
  if (cur && game.mode === MODES.ATC) {
    const after = pendingDarts.length
      ? analyze({ ...game, events: [...game.events, { darts: pendingDarts }] }).players[a.current]
      : cur;
    chipDone = after.target === null;
    chipVal = chipDone ? '✓' : after.target;
  } else if (cur && game.mode === MODES.X01) {
    chipDone = !!pv?.finished;
    chipVal = chipDone ? '✓' : restNow;
  } else if (cur && game.mode === MODES.SHANGHAI) {
    chipVal = a.round;
  } else if (cur && game.mode === MODES.KILLER) {
    chipVal = cur.number;
  }
  if (chipVal !== null) {
    $('#target-val').textContent = String(chipVal);
    chip.hidden = false;
    chip.classList.toggle('is-done', chipDone);
    sumEl.hidden = true;
  } else {
    chip.hidden = true;
    sumEl.hidden = false;
    $('#turn-sum').textContent = String(state.pending.reduce((acc, d) => acc + dartValue(d), 0));
  }

  // Schaltflächen
  $('#btn-dart-back').disabled = lock || !state.pending.length;
  $('#btn-commit').disabled = lock || !state.pending.length;
  $('#btn-undo').disabled = lock || (!game.events.length && !state.pending.length);
  for (const b of $$('.mult button, #view-buttons button')) b.disabled = lock;
  for (const b of $$('#numbers .key-num')) {
    b.querySelector('small').textContent = String(Number(b.dataset.n) * state.mult);
  }
  $('#key-bull small').textContent = state.mult === 2 ? 'DB 50' : '25';
  for (const b of $$('.mult button')) {
    b.setAttribute('aria-checked', String(Number(b.dataset.mult) === state.mult));
  }

  // Ansicht
  $('#view-buttons').hidden = state.view !== 'buttons';
  $('#view-board').hidden = state.view !== 'board';
  // S/D/T nur bei Tasten: auf der Scheibe bestimmt der getroffene Ring den Multiplikator
  $('.ctrl-row').hidden = state.view === 'board';
  $('#markers').innerHTML = markersMarkup(state.pending);

  // Ist die Tafel offen, wird sie bei jeder Änderung mit aktualisiert
  if ($('#board-dialog').open) renderBoard();
}

function bindPlay() {
  buildPad();
  buildBoard();

  $('#numbers').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-n]');
    if (!b) return;
    addDart(dart(Number(b.dataset.n), state.mult));
  });
  $('#key-bull').addEventListener('click', () => addDart(dart(25, state.mult === 2 ? 2 : 1)));
  $('#key-miss').addEventListener('click', () => addDart({ ...MISS }));

  for (const b of $$('.mult button')) {
    b.addEventListener('click', () => {
      state.mult = Number(b.dataset.mult);
      renderPlay();
    });
  }

  $('#btn-dart-back').addEventListener('click', () => {
    if (waiting()) return;
    state.pending = state.pending.slice(0, -1);
    renderPlay();
  });
  $('#btn-commit').addEventListener('click', () => {
    if (!waiting()) commitTurn();
  });
  $('#wait-now').addEventListener('click', finishWait);
  $('#wait-cancel').addEventListener('click', cancelWait);
  $('#btn-undo').addEventListener('click', undoTurn);
  $('#btn-menu').addEventListener('click', () => {
    cancelWait();
    renderSetup();
    show('setup');
  });
}

// ---------- Tafel (schreibgeschützt) ----------

let boardLeg = null; // gewähltes Leg, null = aktuelles

function openBoard() {
  if (!state.game) return;
  boardLeg = null;
  renderBoard();
  const d = $('#board-dialog');
  if (typeof d.showModal === 'function') d.showModal();
  else d.setAttribute('open', '');
}

function renderBoard() {
  const game = state.game;
  if (!game) return;
  const a = analyze(game);
  const isX01 = game.mode === MODES.X01;
  const isAtc = game.mode === MODES.ATC;
  const legs = [...new Set(a.log.map((e) => e.leg))];
  if (!legs.includes(a.leg)) legs.push(a.leg);
  const sel = boardLeg ?? a.leg;

  $('#board-legs').hidden = !isX01 || legs.length < 2;
  $('#board-legs').innerHTML = legs
    .map((L) => `<button type="button" class="chip" data-leg="${L}" aria-pressed="${L === sel}">Leg ${L}</button>`)
    .join('');

  const entries = a.log.filter((e) => e.leg === sel);
  const perPlayer = a.players.map((_, pi) => entries.filter((e) => e.player === pi));
  const rows = Math.max(0, ...perPlayer.map((v) => v.length));

  // Spalten-Kopf: Name und Stand
  const sub = (p) => (isX01 ? `${p.legs} ${p.legs === 1 ? 'Leg' : 'Legs'}` : isAtc ? `${p.progress} von ${a.total}` : p.summary);
  const head = `<tr><th scope="col" class="bd-idx">#</th>${a.players
    .map((p, pi) => `<th scope="col" class="${pi === a.current && sel === a.leg ? 'cur' : ''}"><span class="bd-name">${esc(p.name)}</span><small>${esc(sub(p))}</small></th>`)
    .join('')}</tr>`;

  // Zeilen: je Aufnahme eine Zeile, Spalten je Spieler
  const cumHits = a.players.map(() => 0);
  const body = [];
  for (let r = 0; r < rows; r++) {
    const cells = a.players.map((p, pi) => {
      const e = perPlayer[pi][r];
      if (!e) return '<td class="bd-empty"></td>';
      const darts = e.darts.map(dartShort).join(' ');
      if (isX01) {
        if (e.bust) return `<td class="bd-bust"><b>Überworfen</b><small>${darts}</small></td>`;
        if (e.finished) return `<td class="bd-done"><b>✓ Leg</b><small>${darts} = ${e.points}</small></td>`;
        return `<td><b>${e.before - e.points}</b><small>${darts} · ${e.points}</small></td>`;
      }
      if (isAtc) {
        cumHits[pi] += e.hits;
        const k = cumHits[pi];
        const next = e.finished || k >= a.total ? '✓' : k < 20 ? String(k + 1) : 'Bull';
        return `<td class="${e.finished ? 'bd-done' : ''}"><b>${next}</b><small>${darts} · ${e.hits} Tr.</small></td>`;
      }
      // übrige Modi: Anzeige aus der Analyse, Unterzeile mit Pfeilen und Ereignis
      const main = e.shown ?? e.points ?? '';
      const small = [darts, e.sub].filter(Boolean).join(' · ');
      return `<td class="${e.finished ? 'bd-done' : ''}"><b>${esc(String(main))}</b><small>${esc(small)}</small></td>`;
    });
    body.push(`<tr><th scope="row" class="bd-idx">${r + 1}</th>${cells.join('')}</tr>`);
  }
  if (!body.length) body.push(`<tr><td class="bd-note" colspan="${a.players.length + 1}">Noch keine Aufnahme in diesem Leg.</td></tr>`);

  $('#board-table').innerHTML = `<thead>${head}</thead><tbody>${body.join('')}</tbody>`;
}

function bindBoard() {
  $('#btn-board').addEventListener('click', openBoard);
  $('#board-close').addEventListener('click', () => $('#board-dialog').close());
  $('#btn-modes-info').addEventListener('click', () => {
    const d = $('#modes-dialog');
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
  });
  $('#modes-close').addEventListener('click', () => $('#modes-dialog').close());
  $('#board-legs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-leg]');
    if (!b) return;
    boardLeg = Number(b.dataset.leg);
    renderBoard();
  });
}

// ---------- Spielende ----------

function renderEnd() {
  const game = state.game;
  const a = analyze(game);
  const winner = a.players[a.winner];
  const isX01 = game.mode === MODES.X01;
  const isAtc = game.mode === MODES.ATC;

  // Gleichstand: alle mit der höchsten Punktzahl nennen
  const tiedNames = a.tie ? a.players.filter((p) => p.score === winner.score).map((p) => p.name).join(' & ') : '';
  let meta;
  if (isX01) meta = `${winner.legs} ${winner.legs === 1 ? 'Leg' : 'Legs'} gewonnen · ${a.log.length} Aufnahmen`;
  else if (isAtc) meta = `Alle ${a.total} Ziele in ${winner.stats.darts} Pfeilen`;
  else meta = `${a.shanghai ? 'Shanghai! · ' : ''}${winner.summary} · ${winner.stats.darts} Pfeile`;

  $('#end-sub').textContent = `${modeTitle(game)} · ${game.players.length} Spieler`;
  $('#end-card').innerHTML = `
    <p class="muted small">${a.tie ? 'Gleichstand' : 'Gewinner'}</p>
    <h2 class="winner">${esc(a.tie ? tiedNames : winner.name)}</h2>
    <p class="meta">${esc(meta)}</p>`;

  let head;
  if (isX01) head = '<tr><th scope="col">Spieler</th><th scope="col">Legs</th><th scope="col">Ø / 3 Pfeile</th><th scope="col">Höchste</th><th scope="col">180er</th><th scope="col">Überworfen</th><th scope="col">Pfeile</th></tr>';
  else if (isAtc) head = '<tr><th scope="col">Spieler</th><th scope="col">Fortschritt</th><th scope="col">Treffer</th><th scope="col">Pfeile</th><th scope="col">Quote</th></tr>';
  else head = '<tr><th scope="col">Spieler</th><th scope="col">Ergebnis</th><th scope="col">Pfeile</th><th scope="col">Ø / 3 Pfeile</th></tr>';

  const rows = a.players
    .map((p) => {
      const st = p.stats;
      if (isX01) {
        return `<tr><th scope="row">${esc(p.name)}</th><td>${p.legs}</td><td>${threeDartAverage(st).toFixed(1)}</td><td>${st.highest}</td><td>${st.ton80}</td><td>${st.busts}</td><td>${st.darts}</td></tr>`;
      }
      if (isAtc) {
        const quote = st.darts ? Math.round((st.hits / st.darts) * 100) : 0;
        return `<tr><th scope="row">${esc(p.name)}</th><td>${p.progress} von ${a.total}</td><td>${st.hits}</td><td>${st.darts}</td><td>${quote} %</td></tr>`;
      }
      const avg = game.mode === MODES.KILLER ? '–' : threeDartAverage(st).toFixed(1);
      return `<tr><th scope="row">${esc(p.name)}</th><td>${esc(p.summary)}</td><td>${st.darts}</td><td>${avg}</td></tr>`;
    })
    .join('');
  $('#stats-table').innerHTML = `<thead>${head}</thead><tbody>${rows}</tbody>`;
}

function bindEnd() {
  $('#btn-rematch').addEventListener('click', () => {
    const g = state.game;
    // Killer bekommt beim Rückspiel neue Zahlen
    const settings = g.mode === MODES.KILLER ? { ...g.settings, numbers: undefined } : g.settings;
    state.game = createGame({ mode: g.mode, names: g.players, settings });
    state.pending = [];
    state.view = state.setup.inputView === 'board' ? 'board' : 'buttons';
    save();
    show('play');
    renderPlay();
  });
  $('#btn-new').addEventListener('click', () => {
    state.game = null;
    state.pending = [];
    save();
    renderSetup();
    show('setup');
  });
}

// ---------- Start ----------

function init() {
  bindSetup();
  bindPlay();
  bindEnd();
  bindBoard();
  renderSetup();

  document.addEventListener('visibilitychange', () => {
    // Nach Rückkehr in den Vordergrund Sperre und Video neu anfordern
    if (document.visibilityState === 'visible' && state.keepAwake) startKeepAwake();
  });

  if (state.game && isFinished(state.game)) {
    renderEnd();
    show('end');
  } else if (state.game) {
    renderPlay();
    show('play');
  } else {
    show('setup');
  }
  if (state.keepAwake) startKeepAwake();

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

init();
