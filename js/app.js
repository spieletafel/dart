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
  return { mode: MODES.X01, start: 501, inRule: 'straight', outRule: 'double', legs: 1, bull: true, ring: 'any', names: ['', ''] };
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
};

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ game: state.game, view: state.view, setup: state.setup }));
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
  for (const id of ['setup', 'play', 'end']) $(`#${id}`).hidden = id !== name;
  window.scrollTo({ top: 0 });
  document.title = name === 'play' && state.game
    ? `${state.game.mode === MODES.X01 ? 'X01' : 'Around the Clock'} – Darts-Zähler`
    : 'Darts-Zähler';
}

function modeTitle(game) {
  return game.mode === MODES.X01 ? `X01 · ${game.settings.start}` : 'Around the Clock';
}

// ---------- Einstellungen ----------

function renderSetup() {
  const s = state.setup;
  for (const seg of $$('#setup-form .seg[data-key]')) {
    const key = seg.dataset.key;
    for (const b of $$('button[data-value]', seg)) {
      const on = String(s[key]) === b.dataset.value;
      b.setAttribute('aria-checked', String(on));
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
      save();
      renderSetup();
    });
  }
  $('#atc-bull').addEventListener('change', (e) => {
    state.setup.bull = e.target.checked;
    save();
  });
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
    state.game = game;
    state.pending = [];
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
    if (!state.game || isFinished(state.game)) return;
    const p = svgPoint(svg, e.clientX, e.clientY);
    addDart(dartAt(p.x, p.y));
  });
}

function addDart(d) {
  if (!state.game || isFinished(state.game)) return;
  if (state.pending.length >= MAX_DARTS) return;
  state.pending = [...state.pending, d];
  const pv = previewTurn(state.game, state.pending.map(stripPos));
  if (state.pending.length >= MAX_DARTS || pv?.bust || pv?.finished) {
    commitTurn();
  } else {
    renderPlay();
  }
}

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
  if (!state.game) return;
  if (!state.game.events.length) {
    toast('Nichts zum Zurücknehmen.');
    return;
  }
  state.pending = [];
  state.game = undoLast(state.game);
  save();
  toast('Letzte Aufnahme zurückgenommen.');
  renderPlay();
}

/** Restpunkte des Spielers am Wurf, inklusive der Pfeile, die schon gesetzt sind. */
function remainingFor(a, pv) {
  const cur = a.players[a.current];
  if (a.mode !== MODES.X01 || !cur) return null;
  if (pv && !pv.bust) return pv.before - pv.points;
  return cur.score;
}

function renderPlay() {
  const game = state.game;
  if (!game) return;
  const a = analyze(game);
  const isX01 = game.mode === MODES.X01;
  const pendingDarts = state.pending.map(stripPos);
  const pv = pendingDarts.length ? previewTurn(game, pendingDarts) : null;
  const left = MAX_DARTS - state.pending.length;

  $('#play-title').textContent = modeTitle(game);
  $('#play-sub').textContent = isX01
    ? `Leg ${a.leg} · ${LABEL.inRule[game.settings.inRule]} · ${LABEL.outRule[game.settings.outRule]} · ${game.settings.legs === 1 ? 'Ein Leg' : `${game.settings.legs} Legs zum Sieg`}`
    : `${LABEL.ring[game.settings.ring]} · ${game.settings.bull ? 'mit Bull' : 'ohne Bull'}`;

  // Spielstand
  $('#scoreboard').innerHTML = a.players
    .map((p, i) => {
      const current = i === a.current;
      const st = p.stats;
      let main;
      let detail;
      if (isX01) {
        main = `<div class="score">${p.score}</div>`;
        const notOpen = game.settings.inRule === 'double' && !p.opened && p.score === game.settings.start;
        const co = current ? suggestCheckout(remainingFor(a, pv), game.settings.outRule) : null;
        const coText = co && co.length <= left
          ? `<p class="checkout">Checkout: <b>${co.map(dartShort).join(' · ')}</b></p>`
          : '';
        detail = `<p class="meta">Ø ${threeDartAverage(st).toFixed(1)} · ${st.darts} Pfeile${p.legs ? ` · ${p.legs} ${p.legs === 1 ? 'Leg' : 'Legs'}` : ''}${notOpen ? ' · noch nicht offen' : ''}</p>${coText}`;
      } else {
        const pct = Math.round((p.progress / a.total) * 100);
        main = `<div class="score">${p.target ?? '✓'}</div>`;
        detail = `<div class="bar" aria-hidden="true"><span style="width:${pct}%"></span></div>
          <p class="meta">${p.progress} von ${a.total} · ${st.hits} Treffer · ${st.darts} Pfeile</p>`;
      }
      return `
        <article class="player${current ? ' current' : ''}" aria-current="${current ? 'true' : 'false'}">
          <header class="player-head">
            <span class="pname">${esc(p.name)}</span>
            ${current ? '<span class="badge">am Wurf</span>' : ''}
          </header>
          ${main}
          ${detail}
        </article>`;
    })
    .join('');

  // Am Wurf und Hinweis
  const cur = a.players[a.current];
  $('#current-name').textContent = cur ? cur.name : 'Spielende';
  let hint = '';
  if (isX01 && cur) {
    if (!pv) hint = `Rest ${cur.score}`;
    else if (pv.bust) hint = 'Überworfen. Die Aufnahme zählt nicht.';
    else if (pv.finished) hint = 'Ausgecheckt!';
    else hint = `Rest danach ${pv.before - pv.points}`;
  } else if (cur) {
    hint = pv?.finished ? 'Alle Ziele erreicht!' : `Ziel: ${cur.target}`;
  }
  $('#turn-hint').textContent = hint;

  // Pfeil-Chips
  $('#dart-slots').innerHTML = Array.from({ length: MAX_DARTS }, (_, i) => {
    const d = state.pending[i];
    if (!d) return `<div class="slot empty" aria-label="Pfeil ${i + 1} offen"><span>–</span></div>`;
    return `<div class="slot"><span class="slot-label">${dartShort(d)}</span><small>${dartValue(d)}</small></div>`;
  }).join('');
  const sum = state.pending.reduce((acc, d) => acc + dartValue(d), 0);
  $('#turn-sum').textContent = String(sum);
  $('#btn-dart-back').disabled = !state.pending.length;
  $('#btn-commit').disabled = !state.pending.length;
  $('#btn-undo').disabled = !game.events.length;

  // Tasten aktualisieren
  for (const b of $$('#numbers .key-num')) {
    const n = Number(b.dataset.n);
    b.querySelector('small').textContent = String(n * state.mult);
  }
  $('#key-bull small').textContent = state.mult === 2 ? 'DB · 50' : '25';
  for (const b of $$('.mult button')) {
    b.setAttribute('aria-checked', String(Number(b.dataset.mult) === state.mult));
  }

  // Ansicht
  for (const tab of $$('.view-switch button')) {
    const on = tab.dataset.view === state.view;
    tab.setAttribute('aria-selected', String(on));
  }
  $('#view-buttons').hidden = state.view !== 'buttons';
  $('#view-board').hidden = state.view !== 'board';
  $('#markers').innerHTML = markersMarkup(state.pending);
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
  for (const tab of $$('.view-switch button')) {
    tab.addEventListener('click', () => {
      state.view = tab.dataset.view;
      save();
      renderPlay();
    });
  }

  $('#btn-dart-back').addEventListener('click', () => {
    state.pending = state.pending.slice(0, -1);
    renderPlay();
  });
  $('#btn-commit').addEventListener('click', commitTurn);
  $('#btn-undo').addEventListener('click', undoTurn);
  $('#btn-menu').addEventListener('click', () => {
    renderSetup();
    show('setup');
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
  renderSetup();

  if (state.game && isFinished(state.game)) {
    renderEnd();
    show('end');
  } else if (state.game) {
    renderPlay();
    show('play');
  } else {
    show('setup');
  }

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

init();
