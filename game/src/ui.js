// BotArena view layer, part 1: live duel viewer (Arena) and move-by-move replay inspector (Replay).
// Pure HTML-string renderers driven by real engine data; main.js mounts the strings and handles events.
//   renderTabs(tab)     top-bar navigation buttons
//   renderArena(state)  live duel: setup + rules, city map + playback bar, tick detail, order book, match log
//   renderReplay(state) tick inspector with large seed + log hash, verification badges, timeline, log export/import
import { RULES, reasonLabel } from './engine.js';
import { BOT_ROSTER, botById, botLabel } from './bots.js';

/** Top-bar navigation buttons (Arena, Replay, Leaderboard, A/B Compare, Develop). */
export function renderTabs(tab) {
  const tabs = [['arena', 'Arena'], ['replay', 'Replay'], ['leaderboard', 'Leaderboard'], ['compare', 'A/B Compare'], ['develop', 'Develop']];
  return tabs.map(([id, label]) => `<button type="button" data-action="tab" data-tab="${id}" class="${id === tab ? 'active' : ''}" aria-current="${id === tab ? 'page' : 'false'}">${label}</button>`).join('');
}

/** Arena screen: the live duel viewer, paused or playing on the real 60-tick log. */
export function renderArena(state) {
  const { duel } = state;
  const anim = state.anim;
  const cursor = state.cursor;
  const idx = anim ? anim.index : clamp(cursor - 1, 0, 59);
  const pending = !anim && cursor === 0;
  const tick = tickAt(duel, idx);
  const seats = seatsAt(duel, idx);
  const playingNo = Math.floor(idx / 30) + 1;
  const slot = (idx % 30) + 1;
  const totals = liveTotals(duel, cursor);
  const caps = anim || pending ? capsBefore(duel, idx) : tick.capAfter;
  const liveNow = !!anim && state.playing && !state.shot;
  const status = liveNow ? ['live', 'LIVE'] : cursor >= 60 ? ['final', 'FINAL'] : cursor === 0 && !anim ? ['', 'READY'] : ['', 'PAUSED'];

  const setup = `
    <section class="panel setup">
      <div class="panel-h">New duel <span class="hint">30 orders · 2 playings</span></div>
      <label class="field"><span>Bot X · Seat A in Playing 1</span><select data-field="x">${botOptions(state.x)}</select></label>
      <label class="field"><span>Bot Y · Seat B in Playing 1</span><select data-field="y">${botOptions(state.y)}</select></label>
      <label class="field"><span>Seed</span><input type="number" min="0" max="4294967295" step="1" data-field="seed" value="${duel.seed}"></label>
      <div class="btn-row">
        <button type="button" class="btn primary" data-action="start-duel">${state.playing && !state.shot ? 'Restart duel' : 'Run duel'}</button>
        <button type="button" class="btn" data-action="next-seed" title="Increment the seed by 1">Seed +1</button>
      </div>
    </section>`;

  const rules = `
    <section class="panel rules">
      <div class="panel-h">Duel rules <span class="hint">fixed &amp; shown</span></div>
      <ol class="rule-list">
        <li><b>${RULES.ordersPerDuel} sealed-bid orders</b> per duel, played twice with the seats swapped.</li>
        <li>Order size <b>${RULES.minSize}–${RULES.maxSize} CU</b>, price ceiling <b>${RULES.minCeiling}–${RULES.maxCeiling} points</b>, cost <b>${RULES.costPerUnit} points/CU</b> (3 × size).</li>
        <li>Each bot starts each playing with <b>${RULES.capacityStart} capacity units</b>; winning an order spends its size.</li>
        <li>Each bid is a hidden integer or <b>pass</b>. Valid only if <b>cost &lt; bid ≤ ceiling</b> and capacity covers the size.</li>
        <li><b>Lowest valid bid wins.</b> Equal bids go to <b>Seat A priority</b> (fixed; seats swap in Playing 2).</li>
        <li>Winner earns <b>bid − cost</b>. No valid bid → nobody wins. Higher combined score wins; equal = <b>draw</b>.</li>
      </ol>
    </section>`;

  const seatBlock = (seat) => {
    const bot = botById(seats[seat]);
    const score = seats[seat] === duel.bots.X ? totals.X : totals.Y;
    const cap = caps[seat];
    return `
      <div class="seat-block ${seat === 'A' ? 'a' : 'b'}">
        ${botGlyph(seats[seat])}
        <div class="sb-main">
          <div class="sb-name">${esc(botLabel(seats[seat]))}</div>
          <div class="sb-cap"><span>cap <b>${cap}</b>/${RULES.capacityStart}</span><span class="capbar"><i style="width:${(100 * cap) / RULES.capacityStart}%"></i></span></div>
        </div>
        <div class="sb-scorecol"><div class="sb-score ${seat === 'A' ? 'a-col' : 'b-col'}">${score}</div><small>COMBINED</small></div>
      </div>`;
  };

  const playbar = `
    <div class="playbar">
      <button type="button" class="btn icon" data-action="arena-first" title="Back to start (Home)">⏮</button>
      <button type="button" class="btn icon" data-action="arena-prev" title="Previous tick (←)">◀</button>
      <button type="button" class="btn play" data-action="arena-toggle" title="Play / pause (Space)">${liveNow ? '❚❚' : '▶'}</button>
      <button type="button" class="btn icon" data-action="arena-next" title="Next tick (→)">▶</button>
      <button type="button" class="btn icon" data-action="arena-last" title="Jump to final tick (End)">⏭</button>
      <div class="tickslider">
        <input type="range" min="0" max="60" step="1" value="${cursor}" data-field="cursor" aria-label="Playback position in ticks">
        <div class="slider-labels"><span>0 · START</span><span>30 · SEATS SWAP</span><span>60 · FINAL</span></div>
      </div>
      <div class="speeds" role="group" aria-label="Playback speed">
        ${[0.5, 1, 2, 4].map((s) => `<button type="button" class="spd ${state.speed === s ? 'active' : ''}" data-action="speed" data-speed="${s}">${s}×</button>`).join('')}
      </div>
    </div>`;

  const mapPanel = `
    <section class="panel map-panel">
      <div class="scoreboard">
        ${seatBlock('A')}
        <div class="sb-center">
          <div class="sb-play">PLAYING ${playingNo} · TICK ${slot}/30</div>
          <div class="sb-state ${status[0]}">${status[1]}</div>
        </div>
        ${seatBlock('B')}
      </div>
      <div class="map-wrap"><canvas id="map" width="1000" height="600" aria-label="City map with both couriers and the active order"></canvas></div>
      ${playbar}
    </section>`;

  return `
    <div class="arena">
      <div class="col">${setup}${rules}</div>
      <div class="col">${mapPanel}${renderArenaTick(tick, idx, pending, duel, seats)}</div>
      <div class="col">${renderOrderWindow(duel, idx, cursor, anim)}${renderMatchPanel(state, totals)}</div>
    </div>`;
}

function renderArenaTick(tick, idx, pending, duel, seats) {
  const order = duel.orders[tick.order - 1];
  const playingNo = Math.floor(idx / 30) + 1;
  const head = `
    <div class="tick-head">
      <span class="chip order">P${playingNo} · O${tick.order}</span>
      <span class="chip"><b>${tick.size}</b> CU</span>
      <span class="chip">cost <b>${tick.cost}</b></span>
      <span class="chip">ceiling <b>${tick.ceiling}</b></span>
      <span class="chip">headroom <b>${tick.ceiling - tick.cost}</b></span>
      <span class="tick-route">Pickup <b>${order.pickup.district} (${order.pickup.col},${order.pickup.row})</b> → drop-off <b>${order.dropoff.district} (${order.dropoff.col},${order.dropoff.row})</b></span>
    </div>`;
  const card = (seat) => {
    const b = tick.bids[seat];
    const bot = botById(b.bot);
    const win = !pending && tick.winner === seat;
    const bidText = pending ? '?' : b.bid === null ? 'PASS' : String(b.bid);
    const res = pending ? 'SEALED' : win ? `WINS +${tick.profit}` : tick.winner === null ? 'NO SALE' : b.bid === null ? 'PASS' : b.valid ? 'OUTBID' : 'INVALID';
    const note = pending ? 'bid hidden until this tick is played' : b.note;
    return `
      <div class="bid-card ${seat === 'A' ? 'a' : 'b'}">
        <div class="bc-bid ${bidText === 'PASS' || bidText === '?' ? 'pass' : ''}">${bidText}</div>
        <div class="bc-main">
          <div class="bc-top"><span class="bc-seat">SEAT ${seat}</span>${bot ? `<i class="glyph sm" style="--c:${bot.color}">${esc(bot.glyph)}</i>` : ''}<span class="bc-name">${esc(botLabel(b.bot))}</span><span class="bc-res ${win ? 'win' : 'lose'}">${res}</span></div>
          <div class="bc-note">${esc(note)}</div>
        </div>
      </div>`;
  };
  const verdict = pending
    ? `<div class="verdict compact win-none"><span class="vicon">▸</span><span><b>SEALED BIDS.</b> Press play (or step with →) to reveal both bids and who wins this order.</span></div>`
    : arenaVerdict(tick);
  return `<section class="panel tick-panel">${head}<div class="bid-row">${card('A')}${card('B')}</div>${verdict}</section>`;
}

function arenaVerdict(tick) {
  const w = tick.winner;
  if (w === null) {
    return `<div class="verdict compact win-none"><span class="vicon">∅</span><span><b>NO VALID BID</b> · order ${tick.order} goes to nobody; no capacity is spent.</span></div>`;
  }
  const l = w === 'A' ? 'B' : 'A';
  const wb = tick.bids[w];
  const lb = tick.bids[l];
  const gain = `<b>${esc(botLabel(wb.bot))}</b> wins <b>+${tick.profit}</b> (${tick.price} − ${tick.cost})`;
  const shortGain = `<b>${esc(botLabel(wb.bot))}</b> wins <b>+${tick.profit}</b>`;
  if (tick.tie) {
    return `<div class="verdict compact tie"><span class="vicon">=</span><span><b>EQUAL BIDS ${wb.bid} = ${lb.bid} → SEAT ${w} PRIORITY</b> · ${shortGain}</span></div>`;
  }
  if (!lb.valid) {
    const why = lb.bid === null ? 'the other seat passed' : `Seat ${l}'s ${lb.bid} is invalid (${reasonLabel(lb.reason)})`;
    return `<div class="verdict compact win-${w.toLowerCase()}"><span class="vicon">✓</span><span><b>ONLY VALID BID</b> · ${esc(botLabel(wb.bot))} ${wb.bid} vs ${lb.bid === null ? 'pass' : lb.bid} (${why}) → ${shortGain} (${tick.price} − ${tick.cost})</span></div>`;
  }
  return `<div class="verdict compact win-${w.toLowerCase()}"><span class="vicon">▼</span><span><b>LOWEST VALID BID WINS</b> · <b>${esc(botLabel(wb.bot))}</b> ${wb.bid} beats ${esc(botLabel(lb.bot))} ${lb.bid} → ${gain}</span></div>`;
}

function renderOrderWindow(duel, idx, cursor, anim) {
  const playingNo = Math.floor(idx / 30) + 1;
  const pos = idx % 30;
  const playing = duel.playings[playingNo - 1];
  // While a tick is animating its bids are already on the tick cards, so count that order as revealed too.
  const revealed = clamp((anim ? idx + 1 : cursor) - (playingNo - 1) * 30, 0, 30);
  const start = clamp(pos - 2, 0, 23);
  const rows = [];
  for (let p = start; p < start + 7; p += 1) {
    const t = playing.ticks[p];
    const shown = p < revealed;
    const cls = p === pos ? 'cur' : p < pos ? 'done' : 'future';
    const bids = shown
      ? `<span class="a">A ${t.bids.A.bid === null ? 'pass' : t.bids.A.bid}</span><span class="b">B ${t.bids.B.bid === null ? 'pass' : t.bids.B.bid}</span>`
      : '<span class="p">sealed</span>';
    const res = shown
      ? t.winner ? `<span class="or-res res-${t.winner.toLowerCase()}">${t.winner} +${t.profit}</span>` : '<span class="or-res res-n">none</span>'
      : '<span class="or-res res-n">—</span>';
    rows.push(`<div class="order-row ${cls}" data-action="pick-arena" data-tick="${playingNo * 30 + p + 1}" title="Jump to tick ${(playingNo - 1) * 30 + p + 1}"><span class="or-n">O${t.order}</span><span class="or-size">${t.size} CU</span><span class="or-bids">${bids}</span>${res}</div>`);
  }
  return `
    <section class="panel orderbook">
      <div class="panel-h">Order book <span class="hint">P${playingNo} · ${revealed}/30 revealed</span></div>
      <div class="order-list">${rows.join('')}</div>
    </section>`;
}

function renderMatchPanel(state, totals) {
  const { duel } = state;
  const sum = totals.X + totals.Y;
  const px = sum > 0 ? (100 * totals.X) / sum : 50;
  const res = duel.winner === 'draw' ? 'Final: draw' : `Final: ${esc(botLabel(duel.bots[duel.winner]))} by ${duel.margin}`;
  return `
    <section class="panel match-panel">
      <div class="panel-h">Match log <span class="hint">${RULES.format}</span></div>
      <div class="match-line"><span>${botGlyph(duel.bots.X, 'sm')} ${esc(botLabel(duel.bots.X))} <small>X</small></span><b class="a-col">${totals.X}</b></div>
      <div class="mbar"><i style="width:${px}%"></i></div>
      <div class="match-line"><span>${botGlyph(duel.bots.Y, 'sm')} ${esc(botLabel(duel.bots.Y))} <small>Y</small></span><b class="b-col">${totals.Y}</b></div>
      <div class="mbar b"><i style="width:${100 - px}%"></i></div>
      <div class="seedline">
        <div><small>Seed</small><b>${duel.seed}</b></div>
        <div><small>Log hash · SHA-256</small><b class="hash">${duel.hash}</b></div>
      </div>
      <div class="tiny">${res} · sealed bids stay hidden until each tick is played · same seed + same bots → byte-identical log.</div>
      <div class="btn-row">
        <button type="button" class="btn primary" data-action="open-replay">Open in Replay ▸</button>
        <button type="button" class="btn" data-action="export-json">Export JSON</button>
      </div>
    </section>`;
}

/** Replay inspector: one tick at a time, verified seed + hash, clickable timeline and full log tools. */
export function renderReplay(state) {
  const { duel, check } = state;
  const idx = clamp(state.replayIndex, 0, 59);
  const tick = tickAt(duel, idx);
  const seats = seatsAt(duel, idx);
  const order = duel.orders[tick.order - 1];
  const playingNo = tick.playing;
  const xWins = duel.totals.X > duel.totals.Y;
  const yWins = duel.totals.Y > duel.totals.X;
  const winnerText = duel.winner === 'draw' ? 'Draw' : `${esc(botLabel(duel.bots[duel.winner]))} wins by ${duel.margin}`;

  const hashPill = check.hashOk
    ? '<span class="vpill ok">✓ HASH VERIFIED</span>'
    : '<span class="vpill bad">✗ HASH MISMATCH</span>';
  const replayPill = check.replayOk === true
    ? '<span class="vpill ok">✓ RE-SIMULATION IDENTICAL</span>'
    : check.replayOk === false
      ? '<span class="vpill bad">✗ RE-SIMULATION DIFFERS</span>'
      : '<span class="vpill neutral">RE-SIMULATION SKIPPED</span>';

  const hero = `
    <div class="replay-hero">
      <section class="panel hero-id">
        <div class="hero-val"><small>SEED</small><span class="v seed">${duel.seed}</span></div>
        <div class="hero-val"><small>DUEL-LOG HASH · FIRST 16 HEX OF SHA-256</small><span class="v hash">${esc(duel.hash)}</span></div>
      </section>
      <section class="panel hero-verify">
        <div class="verify-pills">${hashPill}${replayPill}<span class="vpill neutral">${check.format}</span></div>
        <div class="hero-match">
          <div class="hm-bot">${botGlyph(duel.bots.X, 'sm')}<span>${esc(botLabel(duel.bots.X))}</span><small>X</small></div>
          <div class="hm-score"><span class="${xWins ? '' : 'lose'} a-col">${duel.totals.X}</span><i>–</i><span class="${yWins ? '' : 'lose'} b-col">${duel.totals.Y}</span></div>
          <div class="hm-bot"><small>Y</small><span>${esc(botLabel(duel.bots.Y))}</span>${botGlyph(duel.bots.Y, 'sm')}</div>
        </div>
        <div class="tiny">${winnerText} · 60 ticks · 30 orders × 2 playings, seats swapped · hash recomputed live</div>
      </section>
    </div>`;

  const detail = renderTickDetail(state, tick, idx, seats, order, playingNo, duel);
  const timeline = renderTimeline(duel, idx);
  const status = state.importStatus || { cls: '', text: 'Export writes the complete botarena.duel/1 log (every order, bid, note, seat and score). Import a log file to re-check its hash and re-simulate it from the seed.' };
  const log = `
    <section class="panel log-panel">
      <div class="panel-h">Log &amp; export <span class="hint">JSON · deterministic, byte-identical on re-export</span></div>
      <div class="log-body">
        <div class="log-facts">
          <span class="chip">seed <b>${duel.seed}</b></span>
          <span class="chip">hash <b>${esc(duel.hash)}</b></span>
          <span class="chip"><b>60</b> ticks</span>
          <span class="chip"><b>30</b> orders × 2 playings</span>
          <span class="chip">${RULES.format}</span>
        </div>
        <div class="btn-row">
          <button type="button" class="btn primary" data-action="export-json">Export duel log (.json)</button>
          <label class="btn file-btn">Import log…<input type="file" accept=".json,application/json" data-field="import-file" aria-label="Import a duel log JSON file"></label>
          <button type="button" class="btn" data-action="replay-seed">Replay from seed</button>
          <button type="button" class="btn" data-action="copy-log">Copy JSON</button>
        </div>
        <div class="import-msg ${status.cls}">${status.text}</div>
      </div>
    </section>`;

  return `<div class="replay">${hero}<div class="replay-grid">${detail}<div class="replay-side">${timeline}${log}</div></div></div>`;
}

function renderTickDetail(state, tick, idx, seats, order, playingNo, duel) {
  const playing = state.replayPlaying;
  const head = `
    <div class="rd-head">
      <span class="rd-title">Tick detail</span>
      <span class="rd-sub">PLAYING <b>${playingNo}</b> · TICK <b>${idx + 1}</b>/60 · ORDER <b>${tick.order}</b>/30</span>
      <div class="btn-row">
        <button type="button" class="btn small icon" data-action="replay-prev" title="Previous tick (←)">◀</button>
        <button type="button" class="btn small icon primary" data-action="replay-toggle" title="Play / pause (Space)">${playing ? '❚❚' : '▶'}</button>
        <button type="button" class="btn small icon" data-action="replay-next" title="Next tick (→)">▶</button>
      </div>
    </div>`;
  const chips = `
    <div class="rd-order">
      <span class="chip order">ORDER ${tick.order}</span>
      <span class="chip"><b>${tick.size}</b> CU</span>
      <span class="chip">cost <b>${tick.cost}</b></span>
      <span class="chip">ceiling <b>${tick.ceiling}</b></span>
      <span class="chip">headroom <b>${tick.ceiling - tick.cost}</b></span>
      <span class="route">Pickup <b>${order.pickup.district} (${order.pickup.col},${order.pickup.row})</b> → drop-off <b>${order.dropoff.district} (${order.dropoff.col},${order.dropoff.row})</b></span>
    </div>`;
  const card = (seat) => {
    const b = tick.bids[seat];
    const bot = botById(b.bot);
    const win = tick.winner === seat;
    const pass = b.bid === null;
    const tag = b.valid ? '<span class="tag valid">VALID</span>' : `<span class="tag ${pass ? 'pass' : 'invalid'}">${pass ? 'PASS' : esc(reasonLabel(b.reason)).toUpperCase()}</span>`;
    const out = win
      ? `<div class="bcs-out win">WINS<b>+${tick.profit}</b></div>`
      : `<div class="bcs-out">${tick.winner === null ? 'NO SALE' : b.valid ? 'OUTBID' : pass ? 'PASS' : 'INVALID'}<b>—</b></div>`;
    return `
      <div class="bid-card stack ${seat === 'A' ? 'a' : 'b'}">
        <div class="bcs-left"><small>SEAT ${seat}</small><span class="bcs-bid ${pass ? 'pass' : ''}">${pass ? 'PASS' : b.bid}</span></div>
        <div class="bcs-main">
          <div class="bcs-bot">${bot ? `<i class="glyph sm" style="--c:${bot.color}">${esc(bot.glyph)}</i>` : ''}<span>${esc(botLabel(b.bot))}</span>${tag}</div>
          <div class="bcs-note">${esc(b.note || 'no note')}</div>
        </div>
        ${out}
      </div>`;
  };
  const scoreBox = (title, rows) => `
    <div class="score-box">
      <small>${title}</small>
      ${rows.map((r) => `
        <div class="score-line">
          <span class="sn ${r.cls}">${r.tag}</span>
          <span class="snm">${esc(r.name)}</span>
          <span class="bar ${r.cls}"><i style="width:${r.pct}%"></i></span>
          <b>${r.value}</b>
          <span class="cu">${r.extra}</span>
        </div>`).join('')}
    </div>`;
  const pMax = Math.max(1, tick.scoreAfter.A, tick.scoreAfter.B);
  const live = liveTotals(duel, idx + 1);
  const cMax = Math.max(1, live.X, live.Y);
  const pBox = scoreBox(`Playing ${playingNo} score · after tick ${idx + 1}`, [
    { cls: 'a', tag: 'A', name: botLabel(seats.A), pct: (100 * tick.scoreAfter.A) / pMax, value: tick.scoreAfter.A, extra: `${tick.capAfter.A}/24 CU` },
    { cls: 'b', tag: 'B', name: botLabel(seats.B), pct: (100 * tick.scoreAfter.B) / pMax, value: tick.scoreAfter.B, extra: `${tick.capAfter.B}/24 CU` },
  ]);
  const cBox = scoreBox('Combined duel score · live', [
    { cls: 'a', tag: 'X', name: botLabel(duel.bots.X), pct: (100 * live.X) / cMax, value: live.X, extra: `final ${duel.totals.X}` },
    { cls: 'b', tag: 'Y', name: botLabel(duel.bots.Y), pct: (100 * live.Y) / cMax, value: live.Y, extra: `final ${duel.totals.Y}` },
  ]);
  const p1 = duel.playings[0].totals;
  const p2 = duel.playings[1].totals;
  const res = duel.winner === 'draw' ? `DRAW ${duel.totals.X}–${duel.totals.Y}` : `${esc(botLabel(duel.bots[duel.winner]))} wins by ${duel.margin}`;
  return `
    <section class="panel tick-detail">
      ${head}${chips}${card('A')}${card('B')}${verdictHtml(tick)}
      <div class="rd-scores">${pBox}${cBox}</div>
      <div class="rd-total">
        <span>Duel final: X <b>${duel.totals.X}</b> – Y <b>${duel.totals.Y}</b> · P1 seats ${p1.A}–${p1.B} · P2 seats ${p2.A}–${p2.B}</span>
        <span class="res">${res}</span>
      </div>
    </section>`;
}

function verdictHtml(tick) {
  const a = tick.bids.A;
  const b = tick.bids.B;
  if (tick.winner === null) {
    const why = [];
    why.push(a.bid === null ? 'Seat A passed' : `Seat A's ${a.bid} is invalid (${reasonLabel(a.reason)})`);
    why.push(b.bid === null ? 'Seat B passed' : `Seat B's ${b.bid} is invalid (${reasonLabel(b.reason)})`);
    return `<div class="verdict win-none"><span class="vicon">∅</span><span><b>NO VALID BID — NOBODY WINS ORDER ${tick.order}.</b> ${esc(why.join('; '))}. No capacity is spent and no points move.</span></div>`;
  }
  const w = tick.winner;
  const l = w === 'A' ? 'B' : 'A';
  const wb = tick.bids[w];
  const lb = tick.bids[l];
  const gain = `<b>${esc(botLabel(wb.bot))} wins order ${tick.order}</b> and earns <b>+${tick.profit}</b> (${tick.price} − ${tick.cost} = ${tick.profit})`;
  if (tick.tie) {
    return `<div class="verdict tie"><span class="vicon">=</span><span><b>EQUAL BIDS: ${wb.bid} = ${lb.bid} — SEAT ${w} PRIORITY.</b> Both bids are valid and equally low, so the fixed tie-break decides: ${gain}.</span></div>`;
  }
  if (!lb.valid) {
    const why = lb.bid === null ? 'the other seat passed' : `Seat ${l}'s bid ${lb.bid} is invalid (${esc(reasonLabel(lb.reason))})`;
    return `<div class="verdict win-${w.toLowerCase()}"><span class="vicon">✓</span><span><b>ONLY VALID BID.</b> ${esc(botLabel(wb.bot))} bid ${wb.bid} and ${why}, so ${gain}.</span></div>`;
  }
  return `<div class="verdict win-${w.toLowerCase()}"><span class="vicon">▼</span><span><b>LOWEST VALID BID WINS.</b> ${esc(botLabel(wb.bot))} ${wb.bid} beats ${esc(botLabel(lb.bot))} ${lb.bid}, so ${gain}.</span></div>`;
}

function renderTimeline(duel, idx) {
  const groups = duel.playings.map((p) => {
    const cells = p.ticks.map((t) => {
      const cls = ['tcell', t.winner === 'A' ? 'wa' : t.winner === 'B' ? 'wb' : 'wn', t.tie ? 'tie' : '', t.tick === idx ? 'cur' : ''].filter(Boolean).join(' ');
      const title = `Tick ${t.tick + 1} · Playing ${p.no} · order ${t.order} (${t.size} CU, ceiling ${t.ceiling}) · A ${t.bids.A.bid === null ? 'pass' : t.bids.A.bid} vs B ${t.bids.B.bid === null ? 'pass' : t.bids.B.bid} · ${t.winner ? (t.winner === 'A' ? 'A' : 'B') + ' wins +' + t.profit : 'no winner'}${t.tie ? ' · equal bids, Seat A priority' : ''}`;
      return `<button type="button" class="${cls}" data-action="pick-tick" data-tick="${t.tick}" title="${esc(title)}"><span class="o">${t.order}</span><span class="v">${t.price === null ? '–' : t.price}</span></button>`;
    }).join('');
    return `
      <div class="tl-group">
        <div class="tl-label">
          <span><span class="a">A · ${esc(botLabel(p.seats.A))}</span> &nbsp;vs&nbsp; <span class="b">B · ${esc(botLabel(p.seats.B))}</span></span>
          <span class="sum">${p.totals.A} – ${p.totals.B}</span>
        </div>
        <div class="tl-grid">${cells}</div>
      </div>`;
  }).join('');
  return `<section class="panel timeline"><div class="panel-h">Timeline · 60 ticks <span class="hint">cell = order · winning bid · seat colour · <b>=</b> equal bids · click to inspect</span></div><div class="tl-body">${groups}</div></section>`;
}

// ---- shared formatting and small helpers ----

export function botGlyph(id, cls = '') {
  const bot = botById(id);
  if (!bot) return `<i class="glyph ${cls}">?</i>`;
  return `<i class="glyph ${cls}" style="--c:${bot.color}">${esc(bot.glyph)}</i>`;
}

function botOptions(selected) {
  return BOT_ROSTER.map((b) => `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${esc(b.name)} ${esc(b.version)}</option>`).join('');
}

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
export const f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
export const pct1 = (x) => `${f1(x)}%`;
export const signed = (x, digits = 1, suffix = '') => `${x > 0.0005 ? '+' : x < -0.0005 ? '−' : ''}${Math.abs(x).toFixed(digits)}${suffix}`;
export const int = (x) => Math.round(x).toLocaleString('en-US');

function tickAt(duel, index) {
  return duel.playings[Math.floor(index / 30)].ticks[index % 30];
}

function seatsAt(duel, index) {
  return duel.playings[Math.floor(index / 30)].seats;
}

/** Combined duel score after `done` completed ticks (0..60). */
function liveTotals(duel, done) {
  const p1 = clamp(done, 0, 30);
  const p2 = clamp(done - 30, 0, 30);
  const t1 = p1 > 0 ? duel.playings[0].ticks[p1 - 1] : null;
  const t2 = p2 > 0 ? duel.playings[1].ticks[p2 - 1] : null;
  return {
    X: (t1 ? t1.scoreAfter.A : 0) + (t2 ? t2.scoreAfter.B : 0),
    Y: (t1 ? t1.scoreAfter.B : 0) + (t2 ? t2.scoreAfter.A : 0),
  };
}

/** Capacity of each seat just before tick `index` (both refill to 24 at the start of Playing 2). */
function capsBefore(duel, index) {
  if (index <= 0 || index % 30 === 0) return { A: RULES.capacityStart, B: RULES.capacityStart };
  return tickAt(duel, index - 1).capAfter;
}

