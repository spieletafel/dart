// Oberfläche des Darts-Zählers. Die Regeln stehen in game.js, die Scheibe in dartboard.js.

import {
  MODES,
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
  inRule: { straight: 'Gerade', double: 'Double-in' },
  outRule: { straight: 'Gerade', double: 'Double-out', master: 'Master-out' },
  ring: { any: 'beliebige Ringe', single: 'nur Single', double: 'nur Double', triple: 'nur Triple' },
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const stripPos = (d) => ({ n: d.n, m: d.m });

// ---------- Zustand ----------

function defaultSetup() {
  return { mode: MODES.X01, start: 501, inRule: 'straight', outRule: 'double', legs: 1, bull: true, ring: 'any', inputView: 'buttons', names: ['', ''] };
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

function show(name) {
  state.screen = name;
  const board = $('#board-dialog');
  if (board.open) board.close(); // Tafel gehört zum Spielbildschirm
  for (const id of ['setup', 'play', 'end']) $(`#${id}`).hidden = id !== name;
  window.scrollTo({ top: 0 });
  document.title = name === 'play' && state.game
    ? `${state.game.mode === MODES.X01 ? 'X01' : 'Around the Clock'} – Darts-Zähler`
    : 'Darts-Zähler';
}

function modeTitle(game) {
  return game.mode === MODES.X01 ? `X01 · ${game.settings.start}` : 'Around the Clock';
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
  const isX01 = s.mode === MODES.X01;
  $('#opts-x01').hidden = !isX01;
  $('#opts-atc').hidden = isX01;
  $('#atc-bull').checked = s.bull;
  $('#mode-hint').textContent = isX01
    ? 'Punkte abziehen, bis 0 erreicht ist. Mit Double-out endet man nur auf einem Doppel.'
    : 'Der Reihe nach 1 bis 20 (und Bull) treffen. Wer zuerst fertig ist, gewinnt.';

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
    const settings = s.mode === MODES.X01
      ? { start: s.start, inRule: s.inRule, outRule: s.outRule, legs: s.legs }
      : { bull: s.bull, ring: s.ring };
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
    .map((n) => `<button type="button" class="key key-num" data-n="${n}" aria-label="Feld ${n}"><b>${n}</b><small></small></button>`)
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

function renderPlay() {
  const game = state.game;
  if (!game) return;
  const a = analyze(game);
  const isX01 = game.mode === MODES.X01;
  const pendingDarts = state.pending.map(stripPos);
  const pv = pendingDarts.length ? previewTurn(game, pendingDarts) : null;
  const left = MAX_DARTS - state.pending.length;
  const lock = waiting();

  const root = $('#play');
  root.dataset.view = state.view;
  root.classList.toggle('is-waiting', lock);

  $('#play-title').textContent = modeTitle(game);
  $('#play-sub').textContent = isX01
    ? `Leg ${a.leg} · ${LABEL.inRule[game.settings.inRule]} · ${LABEL.outRule[game.settings.outRule]}${game.settings.legs > 1 ? ` · ${game.settings.legs} Legs` : ''}`
    : `${LABEL.ring[game.settings.ring]} · ${game.settings.bull ? 'mit Bull' : 'ohne Bull'}`;

  // Spielstand: kompakte Karten, Anzahl Spalten richtet sich nach der Spielerzahl
  const sb = $('#scoreboard');
  sb.style.setProperty('--cols', String(a.players.length <= 2 ? a.players.length : 3));
  sb.innerHTML = a.players
    .map((p, i) => {
      const current = i === a.current;
      const st = p.stats;
      let main;
      let meta;
      if (isX01) {
        main = `<div class="score">${p.score}</div>`;
        const notOpen = game.settings.inRule === 'double' && !p.opened && p.score === game.settings.start;
        meta = `Ø ${threeDartAverage(st).toFixed(1)} · ${st.darts} Pf.${p.legs ? ` · ${p.legs} L` : ''}${notOpen ? ' · zu' : ''}`;
      } else {
        const pct = Math.round((p.progress / a.total) * 100);
        main = `<div class="score">${p.target ?? '✓'}</div><div class="bar" aria-hidden="true"><span style="width:${pct}%"></span></div>`;
        meta = `${p.progress}/${a.total} · ${st.hits} Tr.`;
      }
      return `
        <article class="player${current ? ' current' : ''}" aria-current="${current ? 'true' : 'false'}">
          <header class="player-head">
            <span class="pname">${esc(p.name)}</span>
            ${current ? '<span class="badge">am Wurf</span>' : ''}
          </header>
          ${main}
          <p class="meta">${meta}</p>
        </article>`;
    })
    .join('');

  // Am Wurf, Hinweis und Checkout
  const cur = a.players[a.current];
  $('#current-name').textContent = cur ? cur.name : 'Spielende';
  let hint = '';
  if (isX01 && cur) {
    if (pv?.bust) {
      hint = 'Überworfen – zählt 0';
    } else if (pv?.finished) {
      hint = 'Ausgecheckt!';
    } else {
      const rest = pv ? pv.before - pv.points : cur.score;
      hint = `Rest ${rest}`;
      const co = suggestCheckout(rest, game.settings.outRule);
      if (co && co.length <= left) hint += ` · Checkout ${co.map(dartShort).join(' · ')}`;
    }
  } else if (cur) {
    hint = pv?.finished ? 'Alle Ziele erreicht!' : `Ziel: ${cur.target}`;
  }
  $('#turn-hint').textContent = hint;

  // Pfeil-Chips
  $('#dart-slots').innerHTML = Array.from({ length: MAX_DARTS }, (_, i) => {
    const d = state.pending[i];
    if (!d) return '<div class="slot empty" aria-label="Pfeil offen"><span>–</span></div>';
    return `<div class="slot"><span class="slot-label">${dartShort(d)}</span><small>${dartValue(d)}</small></div>`;
  }).join('');
  // Around the Clock: aktuelles Ziel groß, Punktesumme ausblenden.
  // Das Ziel berücksichtigt die Pfeile dieser Aufnahme schon.
  const chip = $('#target-chip');
  const sumEl = $('#turn-sum').parentElement;
  if (!isX01 && cur) {
    const after = pendingDarts.length
      ? analyze({ ...game, events: [...game.events, { darts: pendingDarts }] }).players[a.current]
      : cur;
    const done = after.target === null;
    $('#target-val').textContent = done ? '✓' : after.target;
    chip.hidden = false;
    chip.classList.toggle('is-done', done);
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

  // Spalten-Kopf: Name, Legs bzw. Fortschritt
  const head = `<tr><th scope="col" class="bd-idx">#</th>${a.players
    .map((p, pi) => `<th scope="col" class="${pi === a.current && sel === a.leg ? 'cur' : ''}"><span class="bd-name">${esc(p.name)}</span><small>${isX01 ? `${p.legs} ${p.legs === 1 ? 'Leg' : 'Legs'}` : `${p.progress} von ${a.total}`}</small></th>`)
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
        if (e.bust) return `<td class="bd-bust"><b>Bust</b><small>${darts}</small></td>`;
        if (e.finished) return `<td class="bd-done"><b>✓ Leg</b><small>${darts} = ${e.points}</small></td>`;
        return `<td><b>${e.before - e.points}</b><small>${darts} · ${e.points}</small></td>`;
      }
      cumHits[pi] += e.hits;
      const k = cumHits[pi];
      const next = e.finished || k >= a.total ? '✓' : k < 20 ? String(k + 1) : 'Bull';
      return `<td class="${e.finished ? 'bd-done' : ''}"><b>${next}</b><small>${darts} · ${e.hits} Tr.</small></td>`;
    });
    body.push(`<tr><th scope="row" class="bd-idx">${r + 1}</th>${cells.join('')}</tr>`);
  }
  if (!body.length) body.push(`<tr><td class="bd-note" colspan="${a.players.length + 1}">Noch keine Aufnahme in diesem Leg.</td></tr>`);

  $('#board-table').innerHTML = `<thead>${head}</thead><tbody>${body.join('')}</tbody>`;
}

function bindBoard() {
  $('#btn-board').addEventListener('click', openBoard);
  $('#board-close').addEventListener('click', () => $('#board-dialog').close());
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

  $('#end-sub').textContent = `${modeTitle(game)} · ${game.players.length} Spieler`;
  $('#end-card').innerHTML = `
    <p class="muted small">Gewinner</p>
    <h2 class="winner">${esc(winner.name)}</h2>
    <p class="meta">${isX01
      ? `${winner.legs} ${winner.legs === 1 ? 'Leg' : 'Legs'} gewonnen · ${a.log.length} Aufnahmen`
      : `Alle ${a.total} Ziele in ${winner.stats.darts} Pfeilen`}</p>`;

  const head = isX01
    ? '<tr><th scope="col">Spieler</th><th scope="col">Legs</th><th scope="col">Ø / 3 Pfeile</th><th scope="col">Höchste</th><th scope="col">180er</th><th scope="col">Überworfen</th><th scope="col">Pfeile</th></tr>'
    : '<tr><th scope="col">Spieler</th><th scope="col">Fortschritt</th><th scope="col">Treffer</th><th scope="col">Pfeile</th><th scope="col">Quote</th></tr>';
  const rows = a.players
    .map((p) => {
      const st = p.stats;
      if (isX01) {
        return `<tr><th scope="row">${esc(p.name)}</th><td>${p.legs}</td><td>${threeDartAverage(st).toFixed(1)}</td><td>${st.highest}</td><td>${st.ton80}</td><td>${st.busts}</td><td>${st.darts}</td></tr>`;
      }
      const quote = st.darts ? Math.round((st.hits / st.darts) * 100) : 0;
      return `<tr><th scope="row">${esc(p.name)}</th><td>${p.progress} von ${a.total}</td><td>${st.hits}</td><td>${st.darts}</td><td>${quote} %</td></tr>`;
    })
    .join('');
  $('#stats-table').innerHTML = `<thead>${head}</thead><tbody>${rows}</tbody>`;
}

function bindEnd() {
  $('#btn-rematch').addEventListener('click', () => {
    const g = state.game;
    state.game = createGame({ mode: g.mode, names: g.players, settings: g.settings });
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

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

init();
