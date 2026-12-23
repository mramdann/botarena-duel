// BotArena view layer, part 3: the Develop page (bot interface, log verification, roster and v1/v2 parameters).
//   renderDevelop(state)          docs: decideBid contract, adding a bot, log format, paste-and-verify box, roster
//   paramCompareTable(title,a,b)  two-column table of a tuning table's values for v1.0 and v2.0
import { RULES } from './engine.js';
import {
  BOT_ROSTER, ADAPTIVE_V1_PARAMS, ADAPTIVE_V2_PARAMS, SNIPER_V1_PARAMS, SNIPER_V2_PARAMS,
  HEDGER_PARAMS, CLUSTER_PARAMS, GREEDY_PARAMS, ZUFALL_PARAMS,
} from './bots.js';
import { esc, botGlyph } from './ui.js';

/** Developer page: how a bot plugs into the engine, how the log verifies, and every tuning constant. */
export function renderDevelop(state) {
  const verify = state.verify;
  const verifyBox = verify
    ? `<div class="import-msg ${verify.cls}">${verify.text}</div>`
    : '<div class="import-msg">Paste an exported duel log here, or open DevTools on any screen and reuse <span class="mono">importDuelJson(text)</span> from <span class="mono">src/replay.js</span>.</div>';
  const roster = BOT_ROSTER.map((b) => `
    <div class="botcard">
      ${botGlyph(b.id)}
      <div class="bc-t">
        <b>${esc(b.name)} <em>${esc(b.version)}</em> · ${esc(b.family)}</b>
        <p><b style="color:#a9bfdd;font-weight:600">${esc(b.archetype)}.</b> ${esc(b.blurb)}</p>
        <code>${esc(BOT_TUNING[b.id] || '')}</code>
      </div>
    </div>`).join('');
  return `
    <div class="develop">
      <div class="page-head">
        <div>
          <h1>DEVELOPER GUIDE</h1>
          <p>One pure function per bot, one deterministic engine, one JSON log format. No build step, no network, no clock, no unseeded randomness.</p>
        </div>
        <div class="head-stats">
          <span class="stat-pill"><b>${BOT_ROSTER.length}</b> built-in bots</span>
          <span class="stat-pill">format <b>${RULES.format}</b></span>
          <span class="stat-pill">hash <b>SHA-256 / 16 hex</b></span>
        </div>
      </div>
      <div class="dev-grid">
        <section class="panel dev-panel">
          <div class="panel-h">Bot interface <span class="hint">src/bots.js · decideBid(botId, state)</span></div>
          <div class="dev-body">
            <p>A bot is a pure function from its own view of the duel to a sealed bid. It never sees the opponent's bid, capacity, score or history — only the public order and its own state. Return an integer bid or <b>null</b> to pass; the engine validates it, so a buggy bid can never win illegally.</p>
            <pre class="code"><span class="c">// src/bots.js — built-in strategies register here</span>
export function decideBid(botId, state) → { bid: number | null, note: string }

state = {
  seed,                    <span class="c">// duel seed (repeatable tie-breaks / pseudo-random)</span>
  order: { index, size, ceiling, cost, headroom, pickup, dropoff },
  me:    { seat, capacityLeft, capacityStart, score, ordersLeft, wins },
  history: [{ index, size, ceiling, bid, valid, won, profit }],
}

<span class="c">// minimal bot: bid 3 points above cost, pass when capacity is too low</span>
<span class="k">export function</span> <span class="k">decideBid</span>(botId, state) {
  <span class="k">if</span> (botId === <span class="s">'my-bot'</span>) {
    <span class="k">if</span> (state.me.capacityLeft &lt; state.order.size) {
      <span class="k">return</span> { bid: null, note: <span class="s">'low capacity'</span> };
    }
    <span class="k">return</span> { bid: state.order.cost + 3, note: <span class="s">'cost + 3'</span> };
  }
  <span class="c">// ... dispatch to the other strategies</span>
}</pre>
          </div>
        </section>
        <section class="panel dev-panel">
          <div class="panel-h">Add a bot · 3 steps <span class="hint">no build step</span></div>
          <div class="dev-body">
            <p><b>1. Describe it.</b> Add an entry to <span class="mono">BOT_ROSTER</span> in <span class="mono">src/bots.js</span> (id, name, version, family, archetype, blurb, colour, glyph). The league, playground, replay and compare pick it up automatically.</p>
            <p><b>2. Write the strategy.</b> Add a function <span class="mono">myBot(state)</span> and register it in <span class="mono">STRATEGIES</span>. Keep it pure: read only <span class="mono">state</span>, return <span class="mono">{ bid, note }</span>. Use <span class="mono">hash32(seed, index, salt)</span> for repeatable pseudo-randomness; never read the clock or an unseeded random source.</p>
            <p><b>3. Verify.</b> Run a duel in the Arena, open Replay and confirm <b>HASH VERIFIED · RE-SIMULATION IDENTICAL</b>, then export the log and import it again (round-trip must be byte-identical).</p>
            <pre class="code"><span class="c">// determinism contract (src/engine.js)</span>
createDuel(botX, botY, seed) → {
  format: <span class="s">'botarena.duel/1'</span>, rules, seed, bots: { X, Y },
  orders: [30 × { size, ceiling, cost, headroom, pickup, dropoff, parity }],
  playings: [30 ticks with seats A/B, 30 ticks with seats swapped],
  totals: { X, Y }, winner: <span class="s">'X' | 'Y' | 'draw'</span>, margin,
  hash: first 16 hex of SHA-256(canonical JSON without hash),
}</pre>
            <p class="tiny">The hash covers the whole log with sorted keys, so any change to an order, a bid, a note or the two playings changes it. <span class="mono">verifyDuelLog()</span> re-hashes and re-simulates; <span class="mono">exportDuelJson()</span> / <span class="mono">importDuelJson()</span> in <span class="mono">src/replay.js</span> are the export / import entry points.</p>
          </div>
        </section>
      </div>
      <div class="dev-grid">
        <section class="panel dev-panel">
          <div class="panel-h">Version parameters <span class="hint">v1.0 baseline → v2.0 revision (same engine, same rules)</span></div>
          <div class="dev-body" style="flex-direction:row;gap:14px">
            ${paramCompareTable('Auction Sniper', SNIPER_V1_PARAMS, SNIPER_V2_PARAMS)}
            ${paramCompareTable('Adaptive Hybrid', ADAPTIVE_V1_PARAMS, ADAPTIVE_V2_PARAMS)}
          </div>
        </section>
        <section class="panel dev-panel">
          <div class="panel-h">Verify a duel log <span class="hint">importDuelJson(text)</span></div>
          <div class="dev-body">
            <p>Every export is a complete JSON log: rules, seed, bots, all 30 orders and both playings with each bid, validity reason, note, winner, profit, capacity and score after every tick, plus the 16-hex log hash. Importing re-hashes the content and re-runs the two built-in bots from the seed.</p>
            <textarea class="verify-area" data-field="verify-text" spellcheck="false" placeholder="Paste a botarena.duel/1 JSON log here…">${esc(state.verifyText || '')}</textarea>
            <div class="btn-row">
              <button type="button" class="btn primary" data-action="verify-text">Verify pasted log</button>
              <button type="button" class="btn" data-action="verify-clear">Clear</button>
              <button type="button" class="btn" data-action="go-replay">Open Replay →</button>
            </div>
            ${verifyBox}
          </div>
        </section>
      </div>
      <section class="panel dev-panel">
        <div class="panel-h">Built-in roster · ${BOT_ROSTER.length} deterministic strategies <span class="hint">rules per order: size 1–5 CU · ceiling 8–28 · cost 3/CU · start 24 CU · lowest valid bid wins · equal bids → Seat A</span></div>
        <div class="roster">${roster}</div>
      </section>
    </div>`;
}

/** Two-column table of the keys of tuning table `a` (v1.0) beside `b` (v2.0). */
export function paramCompareTable(title, a, b) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  const cell = (v) => (v === undefined ? '<span style="color:#5d7192">—</span>' : esc(String(v)));
  return `
    <table class="param-table">
      <thead><tr><th>${esc(title)}</th><th>v1.0</th><th>v2.0</th></tr></thead>
      <tbody>${keys.map((k) => `<tr><td>${esc(k)}</td><td>${cell(a[k])}</td><td>${cell(b[k])}</td></tr>`).join('')}</tbody>
    </table>`;
}

/** One-line tuning summary per bot, shown under its roster card (values come from the live param tables). */
export const BOT_TUNING = {
  'greedy-express': `shade ${GREEDY_PARAMS.shade} · bids on every viable order`,
  'auction-sniper': `minHeadroom ${SNIPER_V1_PARAMS.minHeadroom} · shade ${SNIPER_V1_PARAMS.shade}`,
  'auction-sniper-v2': `minHeadroom ${SNIPER_V2_PARAMS.minHeadroom} · minDensity ${SNIPER_V2_PARAMS.minDensity} · shade ${SNIPER_V2_PARAMS.shade} · tight ${SNIPER_V2_PARAMS.tightShade} / loose ${SNIPER_V2_PARAMS.looseShade}`,
  'adaptive-hybrid': `bands ${ADAPTIVE_V1_PARAMS.abundantCoverage}/${ADAPTIVE_V1_PARAMS.balancedCoverage}/${ADAPTIVE_V1_PARAMS.criticalCoverage} → ${ADAPTIVE_V1_PARAMS.shadeAbundant}/${ADAPTIVE_V1_PARAMS.shadeBalanced}/${ADAPTIVE_V1_PARAMS.shadeScarce}/${ADAPTIVE_V1_PARAMS.shadeCritical} · momentum ${ADAPTIVE_V1_PARAMS.momentum}`,
  'adaptive-hybrid-v2': `bands ${ADAPTIVE_V2_PARAMS.abundantCoverage}/${ADAPTIVE_V2_PARAMS.balancedCoverage}/${ADAPTIVE_V2_PARAMS.criticalCoverage} → ${ADAPTIVE_V2_PARAMS.shadeAbundant}/${ADAPTIVE_V2_PARAMS.shadeBalanced}/${ADAPTIVE_V2_PARAMS.shadeScarce}/${ADAPTIVE_V2_PARAMS.shadeCritical} · minDensity ${ADAPTIVE_V2_PARAMS.minDensity} · momentum ${ADAPTIVE_V2_PARAMS.momentum}`,
  'cluster-router': `home ${CLUSTER_PARAMS.homeShade} · one stop ${CLUSTER_PARAMS.oneShade} · outside H≥${CLUSTER_PARAMS.outsideMinHeadroom} & cov≥${CLUSTER_PARAMS.outsideMinCoverage} at ${CLUSTER_PARAMS.outsideShade} · overflow ${CLUSTER_PARAMS.overflowShade}`,
  'risk-hedger': `shade ${HEDGER_PARAMS.shade} · minHeadroom ${HEDGER_PARAMS.minHeadroom} · reserve ${HEDGER_PARAMS.reserveRate}`,
  'zufall-fix': `pass ${ZUFALL_PARAMS.passPercent}% · shade ${ZUFALL_PARAMS.shadeMin}–${ZUFALL_PARAMS.shadeMax}% from seed hash`,
};
