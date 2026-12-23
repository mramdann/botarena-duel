// BotArena app shell: state, event delegation, playback loop, hash router, log export/import, ?shot= staging.
//   startApp()        boots the app, wires mouse/keyboard events and renders the active tab
//   stageShot()       deterministic screenshot scenes (arena, replay, leaderboard, compare) for ?shot=…
import { createDuel, seatTrajectories } from './engine.js';
import { BOT_ROSTER, botById } from './bots.js';
import {
  runLeague, runPlayoff, compareVersions, DEFAULT_LEAGUE_SEEDS, DEFAULT_COMPARE_SEEDS, DEFAULT_TOURNAMENT_SEED,
} from './league.js';
import { exportDuelJson, importDuelJson, duelFileName, rebuildDuel, checkDuel } from './replay.js';
import { renderTabs, renderArena, renderReplay, esc } from './ui.js';
import { renderLeaderboard, renderCompare } from './views.js';
import { renderDevelop } from './develop.js';
import { drawCityMap } from './map.js';

const TABS = ['arena', 'replay', 'leaderboard', 'compare', 'develop'];
const TICK_MS = 1150;
const REPLAY_MS = 1300;
const DEFAULT_OPPONENTS = ['auction-sniper', 'cluster-router', 'risk-hedger'];
const SHOT_DEFAULTS = {
  arena: { seed: 215, x: 'adaptive-hybrid-v2', y: 'auction-sniper-v2', tick: 22 },
  replay: { seed: 215, x: 'adaptive-hybrid-v2', y: 'auction-sniper-v2', tick: 50 },
  leaderboard: {},
  compare: {},
};

const state = {
  tab: 'arena',
  shot: false,
  seed: 215,
  x: 'adaptive-hybrid-v2',
  y: 'auction-sniper-v2',
  duel: null,
  trajectories: null,
  check: null,
  cursor: 0,
  anim: null,
  playing: false,
  speed: 1,
  replayIndex: 0,
  replayPlaying: false,
  league: null,
  playoff: null,
  playoffBase: DEFAULT_TOURNAMENT_SEED,
  cmpA: 'adaptive-hybrid',
  cmpB: 'adaptive-hybrid-v2',
  cmpOpps: DEFAULT_OPPONENTS.slice(),
  cmp: null,
  roster: BOT_ROSTER,
  importStatus: null,
  verifyText: '',
  verify: null,
};

let rafId = 0;
let lastTs = 0;
let replayAcc = 0;

// ---- data + rendering ----

function loadDuel(seed, x, y) {
  state.seed = seed;
  state.x = x;
  state.y = y;
  state.duel = createDuel(x, y, seed);
  state.trajectories = seatTrajectories(state.duel);
  state.check = checkDuel(state.duel);
  state.cursor = 0;
  state.anim = null;
  state.playing = false;
}

function ensureLeague() {
  if (state.league) return;
  state.league = runLeague(BOT_ROSTER.map((b) => b.id), DEFAULT_LEAGUE_SEEDS);
  state.playoff = runPlayoff(state.league.rows, state.playoffBase);
}

function ensureCompare() {
  state.cmp = compareVersions(state.cmpA, state.cmpB, state.cmpOpps, DEFAULT_COMPARE_SEEDS);
}

function render() {
  const screen = document.getElementById('screen');
  let html;
  if (state.tab === 'arena') html = renderArena(state);
  else if (state.tab === 'replay') html = renderReplay(state);
  else if (state.tab === 'leaderboard') html = renderLeaderboard(state);
  else if (state.tab === 'compare') html = renderCompare(state);
  else html = renderDevelop(state);
  screen.innerHTML = html;
  document.getElementById('tabs').innerHTML = renderTabs(state.tab);
  if (state.tab === 'arena') refreshMap();
}

function refreshMap() {
  if (state.tab !== 'arena' || !state.duel) return;
  const canvas = document.getElementById('map');
  if (canvas) drawCityMap(canvas, { duel: state.duel, trajectories: state.trajectories, cursor: state.cursor, anim: state.anim });
}

// ---- arena playback ----

function schedule() {
  if (!rafId) rafId = requestAnimationFrame(loop);
}

function startLoop() {
  lastTs = performance.now();
  replayAcc = 0;
  schedule();
}

function loop(ts) {
  rafId = 0;
  const dt = Math.min(90, Math.max(0, ts - lastTs));
  lastTs = ts;
  if (state.tab === 'arena' && state.playing && state.anim) {
    const a = state.anim;
    a.progress += (dt * state.speed) / TICK_MS;
    if (a.progress >= 1) {
      state.cursor = Math.min(60, a.index + 1);
      if (state.cursor >= 60) {
        state.anim = null;
        state.playing = false;
        render();
        return;
      }
      state.anim = { index: state.cursor, progress: 0 };
      render();
    } else {
      refreshMap();
    }
    schedule();
  } else if (state.tab === 'replay' && state.replayPlaying) {
    replayAcc += dt * state.speed;
    if (replayAcc >= REPLAY_MS) {
      replayAcc = 0;
      state.replayIndex = (state.replayIndex + 1) % 60;
      render();
    }
    schedule();
  }
}

function newDuel(seed, x, y, autoplay = true) {
  const clean = Number.isFinite(seed) ? Math.max(0, Math.min(4294967295, Math.trunc(seed))) : 0;
  state.shot = false;
  loadDuel(clean, botById(x) ? x : state.x, botById(y) ? y : state.y);
  state.importStatus = null;
  if (autoplay) {
    state.anim = { index: 0, progress: 0 };
    state.playing = true;
  }
  render();
  if (state.playing) startLoop();
}

function arenaDisplayIndex() {
  return state.anim ? state.anim.index : Math.max(0, Math.min(59, state.cursor - 1));
}

function arenaSeek(cursor) {
  state.shot = false;
  state.playing = false;
  state.anim = null;
  state.cursor = Math.max(0, Math.min(60, Math.trunc(cursor)));
  render();
}

function arenaNext() {
  state.shot = false;
  if (state.playing) { state.playing = false; render(); return; }
  if (state.anim) { state.cursor = Math.min(60, state.anim.index + 1); state.anim = null; }
  else state.cursor = Math.min(60, state.cursor + 1);
  render();
}

function arenaPrev() {
  state.shot = false;
  state.playing = false;
  if (state.anim) state.anim = null;
  else state.cursor = Math.max(0, state.cursor - 1);
  render();
}

function arenaToggle() {
  state.shot = false;
  if (state.playing) { state.playing = false; render(); return; }
  if (state.cursor >= 60 && !state.anim) state.cursor = 0;
  if (!state.anim) state.anim = { index: state.cursor, progress: 0 };
  state.playing = true;
  render();
  startLoop();
}

// ---- replay + log tools ----

function replayStep(dir) {
  state.shot = false;
  state.replayPlaying = false;
  state.replayIndex = (state.replayIndex + dir + 60) % 60;
  render();
}

function toggleReplay() {
  state.shot = false;
  state.replayPlaying = !state.replayPlaying;
  if (state.replayPlaying) startLoop();
  render();
}

function downloadLog() {
  const text = exportDuelJson(state.duel);
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = duelFileName(state.duel);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  state.importStatus = { cls: 'ok', text: `Exported ${esc(duelFileName(state.duel))} (${text.length.toLocaleString('en-US')} bytes): the complete log with hash ${esc(state.duel.hash)}.` };
  if (state.tab === 'replay') render();
}

function applyImportedLog(text, source) {
  const res = importDuelJson(text);
  if (res.ok && res.rebuilt) {
    const d = res.rebuilt;
    state.duel = d;
    state.trajectories = seatTrajectories(d);
    state.check = checkDuel(d);
    state.seed = d.seed;
    state.x = d.bots.X;
    state.y = d.bots.Y;
    state.cursor = 60;
    state.anim = null;
    state.playing = false;
    state.replayPlaying = false;
    state.importStatus = { cls: 'ok', text: `Imported ${esc(source || 'log')}: ${esc(res.message)} The inspector now shows this log — step through all 60 ticks.` };
  } else {
    state.importStatus = { cls: 'err', text: `Import rejected${source ? ` (${esc(source)})` : ''}: ${esc(res.message)}` };
  }
  render();
}

async function handleImportFile(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  let text;
  try {
    text = await file.text();
  } catch (err) {
    state.importStatus = { cls: 'err', text: `Could not read ${esc(file.name)}: ${esc(err && err.message ? err.message : 'read error')}` };
    render();
    return;
  }
  applyImportedLog(text, file.name);
}

async function copyLog() {
  const text = exportDuelJson(state.duel);
  try {
    await navigator.clipboard.writeText(text);
    state.importStatus = { cls: 'ok', text: `Copied the full log (${text.length.toLocaleString('en-US')} characters, hash ${esc(state.duel.hash)}) to the clipboard.` };
  } catch (err) {
    state.importStatus = { cls: 'err', text: 'Clipboard is not available here — use Export duel log (.json) instead.' };
  }
  render();
}

function replayFromSeed() {
  const fresh = rebuildDuel(state.x, state.y, state.seed);
  const ok = fresh.hash === state.duel.hash;
  state.importStatus = ok
    ? { cls: 'ok', text: `Fresh re-simulation from seed ${state.seed} (${esc(state.x)} vs ${esc(state.y)}) produced the identical log: hash ${esc(fresh.hash)}.` }
    : { cls: 'err', text: `Re-simulation differs: fresh hash ${esc(fresh.hash)} vs log hash ${esc(state.duel.hash)}.` };
  render();
}

// ---- navigation + events ----

function sanitizeOpps(list, a, b) {
  const cand = BOT_ROSTER.map((x) => x.id).filter((id) => id !== a && id !== b);
  const out = [];
  for (const id of list) if (cand.includes(id) && !out.includes(id)) out.push(id);
  for (const id of cand) {
    if (out.length >= 3) break;
    if (!out.includes(id)) out.push(id);
  }
  return out.slice(0, 3);
}

function setTab(tab, keepHash = false) {
  if (!TABS.includes(tab)) tab = 'arena';
  if (state.tab === 'arena' && state.anim && tab !== 'arena') {
    state.cursor = Math.min(60, state.anim.index + 1);
    state.anim = null;
    state.playing = false;
  }
  state.tab = tab;
  state.replayPlaying = false;
  state.shot = false;
  if (tab === 'leaderboard') ensureLeague();
  if (tab === 'compare' && !state.cmp) ensureCompare();
  if (!keepHash) {
    try { history.replaceState(null, '', `${location.pathname}${location.search}#${tab}`); } catch { location.hash = tab; }
  }
  render();
  const screen = document.getElementById('screen');
  if (screen) screen.scrollTop = 0;
}

function rerunCompare() {
  state.cmpOpps = sanitizeOpps(state.cmpOpps, state.cmpA, state.cmpB);
  ensureCompare();
  render();
}

function onClick(event) {
  const el = event.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'tab') setTab(el.dataset.tab);
  else if (action === 'start-duel') newDuel(state.seed, state.x, state.y, true);
  else if (action === 'next-seed') newDuel(state.seed + 1, state.x, state.y, true);
  else if (action === 'arena-first') arenaSeek(0);
  else if (action === 'arena-last') arenaSeek(60);
  else if (action === 'arena-prev') arenaPrev();
  else if (action === 'arena-next') arenaNext();
  else if (action === 'arena-toggle') arenaToggle();
  else if (action === 'speed') { state.shot = false; state.speed = Number(el.dataset.speed) || 1; render(); }
  else if (action === 'pick-arena') arenaSeek(Number(el.dataset.tick));
  else if (action === 'open-replay') { state.replayIndex = arenaDisplayIndex(); setTab('replay'); }
  else if (action === 'export-json') downloadLog();
  else if (action === 'copy-log') copyLog();
  else if (action === 'replay-seed') replayFromSeed();
  else if (action === 'pick-tick') { state.shot = false; state.replayPlaying = false; state.replayIndex = Math.max(0, Math.min(59, Number(el.dataset.tick))); render(); }
  else if (action === 'replay-prev') replayStep(-1);
  else if (action === 'replay-next') replayStep(1);
  else if (action === 'replay-toggle') toggleReplay();
  else if (action === 'next-playoff') { state.playoffBase += 20; state.playoff = runPlayoff(state.league.rows, state.playoffBase); render(); }
  else if (action === 'toggle-opp') {
    const id = el.dataset.bot;
    // Exactly three opponents stay selected: picking a new bot drops the one chosen longest ago.
    if (!state.cmp.opponents.includes(id) && botById(id)) {
      const next = [...state.cmpOpps.filter((x) => x !== id), id].slice(-3);
      state.cmpOpps = sanitizeOpps(next, state.cmpA, state.cmpB);
      rerunCompare();
    }
  } else if (action === 'verify-text') {
    const ta = document.querySelector('[data-field="verify-text"]');
    const text = ta ? ta.value : state.verifyText;
    state.verifyText = text;
    const res = importDuelJson(text);
    state.verify = res.ok
      ? { cls: 'ok', text: `✓ Verified — ${esc(res.message)}.` }
      : { cls: 'err', text: `✗ Rejected — ${esc(res.message)}.` };
    render();
  } else if (action === 'verify-clear') { state.verifyText = ''; state.verify = null; render(); }
  else if (action === 'go-replay') setTab('replay');
}

function onChange(event) {
  const el = event.target.closest('[data-field]');
  if (!el) return;
  const field = el.dataset.field;
  if (field === 'x') newDuel(state.seed, el.value, state.y, true);
  else if (field === 'y') newDuel(state.seed, state.x, el.value, true);
  else if (field === 'seed') {
    const n = Number(el.value);
    newDuel(Number.isFinite(n) ? n : state.seed, state.x, state.y, true);
  } else if (field === 'cursor') arenaSeek(Number(el.value));
  else if (field === 'cmpA' || field === 'cmpB') {
    const other = field === 'cmpA' ? 'cmpB' : 'cmpA';
    if (el.value === state[other]) state[other] = state[field];
    state[field] = el.value;
    state.cmpOpps = sanitizeOpps(state.cmpOpps, state.cmpA, state.cmpB);
    ensureCompare();
    render();
  } else if (field === 'import-file') handleImportFile(el);
}

function onInput(event) {
  const el = event.target;
  if (el && el.dataset && el.dataset.field === 'verify-text') state.verifyText = el.value;
}

function onKey(event) {
  const t = event.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === ' ' || event.code === 'Space') {
    event.preventDefault();
    if (state.tab === 'arena') arenaToggle();
    else if (state.tab === 'replay') toggleReplay();
  } else if (event.key === 'ArrowRight') { if (state.tab === 'arena') arenaNext(); else if (state.tab === 'replay') replayStep(1); }
  else if (event.key === 'ArrowLeft') { if (state.tab === 'arena') arenaPrev(); else if (state.tab === 'replay') replayStep(-1); }
  else if (event.key === 'Home' && state.tab === 'arena') arenaSeek(0);
  else if (event.key === 'End' && state.tab === 'arena') arenaSeek(60);
  else if ((event.key === 'r' || event.key === 'R') && state.tab === 'arena') newDuel(state.seed, state.x, state.y, true);
}

function wireEvents() {
  document.addEventListener('click', onClick);
  document.addEventListener('change', onChange);
  document.addEventListener('input', onInput);
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', refreshMap);
  window.addEventListener('hashchange', () => {
    const tab = location.hash.replace(/^#\/?/, '');
    if (TABS.includes(tab) && tab !== state.tab) setTab(tab, true);
  });
}

// ---- deterministic screenshot scenes (?shot=arena|replay|leaderboard|compare&…) ----

/** Stage one screenshot scene from URL params, then flag window.__shotReady after fonts + two painted frames. */
export function stageShot(name, params) {
  const shot = Object.prototype.hasOwnProperty.call(SHOT_DEFAULTS, name) ? name : 'arena';
  const def = SHOT_DEFAULTS[shot];
  state.shot = true;
  state.playing = false;
  state.replayPlaying = false;
  state.anim = null;
  const intParam = (key) => {
    const raw = params.get(key);
    const n = raw === null ? NaN : Number(raw);
    return Number.isFinite(n) ? Math.trunc(n) >>> 0 : def[key];
  };
  if (shot === 'arena' || shot === 'replay') {
    const seed = intParam('seed');
    const bx = botById(params.get('x')) ? params.get('x') : def.x;
    const by = botById(params.get('y')) ? params.get('y') : def.y;
    loadDuel(seed, bx, by);
    const tick = intParam('tick');
    if (shot === 'arena') {
      state.tab = 'arena';
      state.cursor = Math.max(0, Math.min(60, tick));
    } else {
      state.tab = 'replay';
      state.replayIndex = Math.max(0, Math.min(59, tick - 1));
    }
  } else if (shot === 'leaderboard') {
    state.tab = 'leaderboard';
    ensureLeague();
  } else {
    state.tab = 'compare';
    const a = params.get('a');
    const b = params.get('b');
    if (botById(a) && botById(b) && a !== b) {
      state.cmpA = a;
      state.cmpB = b;
      state.cmpOpps = sanitizeOpps(DEFAULT_OPPONENTS, a, b);
    }
    ensureCompare();
  }
  render();
  const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => { window.__shotReady = true; }));
  if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') document.fonts.ready.then(ready, ready);
  else ready();
}

/** Boot the app: ?shot=… stages a deterministic scene; otherwise restore the tab from the hash and play. */
export function startApp() {
  wireEvents();
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (shot) {
    stageShot(shot, params);
    return;
  }
  loadDuel(SHOT_DEFAULTS.arena.seed, SHOT_DEFAULTS.arena.x, SHOT_DEFAULTS.arena.y);
  const hashTab = location.hash.replace(/^#\/?/, '');
  state.tab = TABS.includes(hashTab) ? hashTab : 'arena';
  state.cmpOpps = sanitizeOpps(state.cmpOpps, state.cmpA, state.cmpB);
  if (state.tab === 'leaderboard') ensureLeague();
  if (state.tab === 'compare') ensureCompare();
  if (state.tab === 'arena') {
    state.anim = { index: 0, progress: 0 };
    state.playing = true;
  }
  render();
  if (state.playing) startLoop();
}

if (typeof document !== 'undefined' && document.getElementById('screen')) startApp();
