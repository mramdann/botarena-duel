// BotArena view layer, part 2: Leaderboard (round-robin + playoff) and A/B version comparison.
//   renderLeaderboard(state)  standings of the real round-robin league + best-of-5 top-4 playoff bracket
//   renderCompare(state)      A vs B on the same opponents and seeds: metric cards, SVG charts, changed orders
//   winRateChart(result)      grouped SVG bars: win rate of A and B against each opponent
//   marginChart(result)       diverging SVG bars: average margin of A and B per seed
import { botById, botLabel } from './bots.js';
import { esc, f1, f2, pct1, signed, int, botGlyph } from './ui.js';

/** Leaderboard: league table, then the playoff bracket with the champion. */
export function renderLeaderboard(state) {
  const { league, playoff } = state;
  if (!league) return '<div class="panel" style="padding:18px">Running the round-robin league…</div>';
  const rows = league.rows;
  const top = rows[0];
  const seeds = league.seeds;
  const head = `
    <div class="page-head">
      <div>
        <h1>ROUND-ROBIN LEADERBOARD</h1>
        <p>Every pair of the ${league.botCount} built-in bots · ${seeds.length} seeds (${seeds[0]}–${seeds[seeds.length - 1]}) · both seat orders in every duel · 3 pts win / 1 pt draw / 0 loss${top ? ` · leader: ${esc(botLabel(top.id))} (${top.points} pts)` : ''}</p>
      </div>
      <div class="head-stats">
        <span class="stat-pill"><b>${league.matches}</b> duels</span>
        <span class="stat-pill"><b>${league.playings}</b> playings</span>
        <span class="stat-pill"><b>${int(league.orders)}</b> order plays</span>
        <span class="stat-pill"><b>${league.draws}</b> draws</span>
      </div>
    </div>`;
  const table = `
    <section class="panel table-panel">
      <table class="lb">
        <thead><tr>
          <th class="left" colspan="2"># · Bot</th><th>W</th><th>D</th><th>L</th><th>Pts</th><th>Win %</th><th>Avg score</th><th>Avg margin</th><th>Bid efficiency</th><th>Orders won / duel</th><th>Avg gap (ticks)</th>
        </tr></thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td class="left rank ${r.rank <= 3 ? `rank-${r.rank}` : ''}">${r.rank}</td>
              <td class="left"><div class="botcell">${botGlyph(r.id)}<div class="bt"><b>${esc(r.bot.name)} <em>${esc(r.bot.version)}</em></b><small>${esc(r.bot.family)} family · ${esc(r.bot.archetype)}</small></div></div></td>
              <td class="pos">${r.wins}</td><td class="zero">${r.draws}</td><td class="zero">${r.losses}</td>
              <td class="pts">${r.points}</td>
              <td>${pct1(r.winPct)}</td>
              <td>${f1(r.avgScore)}</td>
              <td class="${r.avgMargin > 0.05 ? 'pos' : r.avgMargin < -0.05 ? 'neg' : 'zero'}">${signed(r.avgMargin, 1)}</td>
              <td><span class="eff"><span class="bar"><i style="width:${Math.max(0, Math.min(100, r.bidEff))}%"></i></span>${pct1(r.bidEff)}</span></td>
              <td>${f1(r.avgOrdersWon)} <span class="zero">(${r.ordersWon})</span></td>
              <td>${f2(r.avgGap)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </section>`;
  const bracket = playoff
    ? `<div class="bracket">${seriesCard(playoff.semifinals[0], rows)}${seriesCard(playoff.semifinals[1], rows)}${seriesCard(playoff.final, rows)}${championCard(playoff, rows)}</div>`
    : '<div style="padding:10px">Playoff needs at least four bots.</div>';
  const playoffPanel = `
    <section class="panel playoff">
      <div class="panel-h">Playoff · top 4 · best of 5 <span class="hint">seed base <b>${playoff ? playoff.seedBase : '—'}</b> · ${playoff ? playoff.matchesPlayed : 0} matches · first to 3 wins; points tie-break after 5</span></div>
      ${bracket}
    </section>`;
  const foot = `
    <div class="lb-foot">
      <span>Avg margin = own score − opponent score · Avg gap = mean ticks between consecutive orders won inside a duel (lower = wins come closer together) · Bid efficiency = profit ÷ maximum possible profit (sum of headroom on orders won).</span>
      <button type="button" class="btn small" data-action="next-playoff" title="Re-run the playoff from the same table with the next seed block">Run next playoff (seed base ${(playoff ? playoff.seedBase : state.playoffBase) + 20}) →</button>
    </div>`;
  return `<div class="leaderboard">${head}${table}${playoffPanel}${foot}</div>`;
}

function seriesCard(s, rows) {
  const rankOf = (id) => { const r = rows.find((x) => x.id === id); return r ? r.rank : 0; };
  const row = (id, wins) => {
    const bot = botById(id);
    const win = s.winner === id;
    return `<div class="bout-row ${win ? 'win' : ''}" title="${esc(botLabel(id))}"><span class="seed">#${rankOf(id)}</span><i class="glyph" style="--c:${bot.color}">${esc(bot.glyph)}</i><span class="nm">${esc(bot.name)} <span style="opacity:.7">${esc(bot.version)}</span></span><b>${wins}</b></div>`;
  };
  const seeds = s.seeds.length > 1 ? `${s.seeds[0]}–${s.seeds[s.seeds.length - 1]}` : `${s.seeds[0]}`;
  const scores = s.duels.map((d) => `${d.xScore}–${d.yScore}`).join(' ');
  return `
    <div class="bout">
      <div class="bout-name">${esc(s.name)}<span>seeds ${seeds}${s.tiebreak ? ' · agg tie-break' : ''}</span></div>
      ${row(s.a, s.winsA)}${row(s.b, s.winsB)}
      <div class="bout-meta">agg ${s.aggA}–${s.aggB} · series ${s.winsA}–${s.winsB}</div>
      <div class="bout-seeds" title="Duel scores (${esc(botById(s.a).name)} – ${esc(botById(s.b).name)}), one per seed">${scores}</div>
    </div>`;
}

function championCard(playoff, rows) {
  const bot = botById(playoff.champion);
  const row = rows.find((r) => r.id === playoff.champion);
  const fin = playoff.final;
  return `
    <div class="bout champ">
      <i class="glyph" style="--c:${bot.color}">${esc(bot.glyph)}</i>
      <small>★ Playoff champion</small>
      <b>${esc(botLabel(playoff.champion))}</b>
      <span>beat ${esc(botLabel(playoff.runnerUp))} ${Math.max(fin.winsA, fin.winsB)}–${Math.min(fin.winsA, fin.winsB)} in the final</span>
      <span>agg ${Math.max(fin.aggA, fin.aggB)}–${Math.min(fin.aggA, fin.aggB)} · league #${row ? row.rank : '?'} seed · ${row ? row.points : ''} pts</span>
    </div>`;
}

/** A/B version comparison screen. */
export function renderCompare(state) {
  const { cmp } = state;
  if (!cmp) return '<div class="panel" style="padding:18px">Running both versions against the same opponents and seeds…</div>';
  const a = cmp.a;
  const b = cmp.b;
  const d = cmp.deltas;
  const botA = botById(cmp.aId);
  const botB = botById(cmp.bId);
  const candidates = state.roster.filter((x) => x.id !== cmp.aId && x.id !== cmp.bId);
  const seeds = cmp.seeds;
  const controls = `
    <div class="cmp-controls">
      <div class="ctl"><span class="pill a">A</span><select data-field="cmpA" aria-label="Version A">${state.roster.map((x) => `<option value="${x.id}" ${x.id === cmp.aId ? 'selected' : ''}>${esc(x.name)} ${esc(x.version)}</option>`).join('')}</select></div>
      <div class="ctl"><span class="pill b">B</span><select data-field="cmpB" aria-label="Version B">${state.roster.map((x) => `<option value="${x.id}" ${x.id === cmp.bId ? 'selected' : ''}>${esc(x.name)} ${esc(x.version)}</option>`).join('')}</select></div>
    </div>`;
  const oppRow = `
    <div class="opp-row">
      <span class="opp-label">SAME OPPONENTS · PICK 3</span>
      ${candidates.map((x) => `<button type="button" class="opp-chip ${cmp.opponents.includes(x.id) ? 'on' : ''}" data-action="toggle-opp" data-bot="${x.id}" title="${esc(botLabel(x.id))}"><span class="dot"></span>${esc(x.name)} ${esc(x.version)}</button>`).join('')}
      <span class="opp-label" style="margin-left:6px">SEEDS · ${seeds.length} SHARED</span>
      <span class="chip"><b>${seeds[0]}–${seeds[seeds.length - 1]}</b></span>
      <span class="chip"><b>${cmp.duelsRun}</b> duels · <b>${int(cmp.ordersCompared)}</b> order plays</span>
    </div>`;

  const statCard = (cls, pill, name, sub, rows) => `
    <section class="cmp-card ${cls}">
      <div class="cc-head"><span class="pill ${cls === 'd' ? 'd' : cls}">${pill}</span><span class="nm">${name}</span><small>${sub}</small></div>
      <div class="cc-rows">${rows.map((r) => `<span class="k">${r.k}</span><span class="v ${r.cls || ''}">${r.v}</span>`).join('')}</div>
    </section>`;

  const arrow = (x) => (x > 0.0005 ? '▲' : x < -0.0005 ? '▼' : '■');
  const cardA = statCard('a', 'A', `${esc(botA.name)} ${esc(botA.version)}`, 'baseline', [
    { k: 'Win rate', v: `${pct1(a.winPct)} <small>${a.wins}W–${a.draws}D–${a.losses}L</small>` },
    { k: 'Avg profit (score) per duel', v: `${f1(a.avgScore)} <small>total ${int(a.profit)}</small>` },
    { k: 'Avg margin per duel', v: signed(a.avgMargin, 1) },
    { k: 'Gap between wins', v: `${f2(a.avgGap)} <small>ticks</small>` },
    { k: 'Bid efficiency', v: `${pct1(a.bidEff)} <small>${a.ordersWon} orders won</small>` },
  ]);
  const cardB = statCard('b', 'B', `${esc(botB.name)} ${esc(botB.version)}`, 'candidate', [
    { k: 'Win rate', v: `${pct1(b.winPct)} <small>${b.wins}W–${b.draws}D–${b.losses}L</small>` },
    { k: 'Avg profit (score) per duel', v: `${f1(b.avgScore)} <small>total ${int(b.profit)}</small>` },
    { k: 'Avg margin per duel', v: signed(b.avgMargin, 1) },
    { k: 'Gap between wins', v: `${f2(b.avgGap)} <small>ticks</small>` },
    { k: 'Bid efficiency', v: `${pct1(b.bidEff)} <small>${b.ordersWon} orders won</small>` },
  ]);
  const better = (x, lowerIsBetter = false) => (Math.abs(x) < 0.0005 ? 'flat' : (lowerIsBetter ? x < 0 : x > 0) ? 'up' : 'down');
  const cardD = statCard('d', 'Δ', 'B − A', 'change', [
    { k: 'Win rate', v: `${signed(d.winPct, 1, ' pp')} ${arrow(d.winPct)}`, cls: better(d.winPct) },
    { k: 'Avg profit (score) per duel', v: `${signed(d.avgScore, 1)} ${arrow(d.avgScore)}`, cls: better(d.avgScore) },
    { k: 'Avg margin per duel', v: `${signed(d.avgMargin, 1)} ${arrow(d.avgMargin)}`, cls: better(d.avgMargin) },
    { k: 'Gap between wins (lower = better)', v: `${signed(d.avgGap, 2)} ${arrow(d.avgGap)}`, cls: better(d.avgGap, true) },
    { k: 'Bid efficiency', v: `${signed(d.bidEff, 1, ' pp')} ${arrow(d.bidEff)}`, cls: better(d.bidEff) },
  ]);

  const cards = `<div class="cmp-cards">${cardA}${cardB}${cardD}</div>`;

  const charts = `
    <div class="cmp-charts">
      <section class="panel chart-panel">
        <div class="panel-h">Win rate by opponent <span class="hint">A = ${esc(botA.name)} ${esc(botA.version)} · B = ${esc(botB.name)} ${esc(botB.version)}</span></div>
        <div class="chart-body">${winRateChart(cmp)}</div>
        <div class="chart-cap"><span><span class="legend"><i style="background:#a5b4fc"></i>A ${esc(botA.name)} ${esc(botA.version)}</span> &nbsp; <span class="legend"><i style="background:#35e0ff"></i>B ${esc(botB.name)} ${esc(botB.version)}</span></span><span>${seeds.length} shared seeds per opponent · label = wins–draws–losses</span></div>
      </section>
      <section class="panel chart-panel">
        <div class="panel-h">Avg margin by seed <span class="hint">own score − opponent score, averaged over the ${cmp.opponents.length} opponents</span></div>
        <div class="chart-body">${marginChart(cmp)}</div>
        <div class="chart-cap"><span><span class="legend"><i style="background:#a5b4fc"></i>A ${esc(botA.name)} ${esc(botA.version)}</span> &nbsp; <span class="legend"><i style="background:#35e0ff"></i>B ${esc(botB.name)} ${esc(botB.version)}</span></span><span>above the zero line = outscored the opponent</span></div>
      </section>
    </div>`;

  const rows = cmp.changedOrders.slice(0, 6);
  const changed = `
    <section class="panel changed">
      <div class="panel-h">Orders where the result changed <span class="hint"><b>${int(cmp.changedCount)}</b> of ${int(cmp.ordersCompared)} order plays changed · <b>${int(cmp.flipCount)}</b> flips (winner switched) · top ${rows.length} by |Δ profit|</span></div>
      <table class="chg">
        <thead><tr><th>Seed</th><th>Opponent</th><th>Tick</th><th>Order</th><th>Change</th><th>A · ${esc(botA.name)} ${esc(botA.version)}</th><th>B · ${esc(botB.name)} ${esc(botB.version)}</th><th class="num">Δ profit</th></tr></thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td>${r.seed}</td>
              <td><span class="who">${botGlyph(r.opponent, 'sm')}${esc(botLabel(r.opponent))}</span></td>
              <td>P${r.playing} · O${r.order}</td>
              <td>${r.size} CU · cost ${r.cost} · ceiling ${r.ceiling} · H ${r.headroom}</td>
              <td><span class="kind ${r.kind}">${r.kind === 'flip-to-b' ? 'flip → B' : r.kind === 'flip-to-a' ? 'flip → A' : 'margin'}</span></td>
              <td>${sideCell(r.a)}</td>
              <td>${sideCell(r.b)}</td>
              <td class="num ${r.deltaProfit > 0 ? 'dpos' : 'dneg'}">${r.deltaProfit > 0 ? '+' : '−'}${Math.abs(r.deltaProfit)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </section>`;

  return `
    <div class="compare">
      <div class="cmp-head">
        <div><h1>A/B VERSION COMPARE</h1><p>Both versions face the same opponents on the same seeds (one duel each) — results come from the real engine, recomputed on every change.</p></div>
        ${controls}
      </div>
      ${oppRow}${cards}${charts}${changed}
    </div>`;
}

function sideCell(o) {
  if (o.bid === null) return '<span class="act pass">pass</span>';
  if (o.won) return `<span class="act win">bid ${o.bid} · WON +${o.profit}</span>`;
  if (o.valid) return `<span class="act lose">bid ${o.bid} · lost</span>`;
  return `<span class="act pass">bid ${o.bid} · invalid</span>`;
}

/** Grouped bars: win rate of A and B against each of the shared opponents. */
export function winRateChart(cmp) {
  const W = 608;
  const H = 160;
  const left = 38;
  const right = 8;
  const top = 18;
  const bottom = 38;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const base = top + plotH;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Win rate of version A and version B against each opponent">`;
  for (const g of [0, 25, 50, 75, 100]) {
    const y = base - (g / 100) * plotH;
    s += `<line x1="${left}" y1="${y}" x2="${W - right}" y2="${y}" stroke="${g === 0 ? '#3a5380' : '#1b2a45'}" stroke-width="1"${g ? ' stroke-dasharray="3 4"' : ''}/>`;
    s += `<text x="${left - 7}" y="${y + 3.5}" text-anchor="end" font-size="9.5" fill="#7d96bb">${g}%</text>`;
  }
  const n = cmp.perOpponent.length;
  const groupW = plotW / n;
  const bw = 38;
  const gap = 12;
  const pairW = bw * 2 + gap;
  cmp.perOpponent.forEach((o, i) => {
    const cx = left + groupW * (i + 0.5);
    const bot = botById(o.opponent);
    const bars = [[o.a.winPct, '#a5b4fc', cx - pairW / 2], [o.b.winPct, '#35e0ff', cx + pairW / 2]];
    for (const [v, col, x] of bars) {
      const h = Math.max(2, (Math.max(0, Math.min(100, v)) / 100) * plotH);
      const y = base - h;
      s += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="3" fill="${col}" fill-opacity="0.9"/>`;
      s += `<text x="${x + bw / 2}" y="${y - 5}" text-anchor="middle" font-size="11.5" font-weight="800" fill="${col}">${f1(v)}%</text>`;
    }
    s += `<text x="${cx}" y="${base + 16}" text-anchor="middle" font-size="11" font-weight="700" fill="#e6f0ff">${esc(bot.name)} ${esc(bot.version)}</text>`;
    s += `<text x="${cx}" y="${base + 29}" text-anchor="middle" font-size="9" fill="#8ea6c8">A ${o.a.wins}–${o.a.draws}–${o.a.losses} · B ${o.b.wins}–${o.b.draws}–${o.b.losses}</text>`;
  });
  return `${s}</svg>`;
}

/** Diverging bars: average margin of A and B for each shared seed. */
export function marginChart(cmp) {
  const W = 608;
  const H = 160;
  const left = 34;
  const right = 8;
  const top = 12;
  const bottom = 24;
  const plotW = W - left - right;
  const half = (H - top - bottom) / 2;
  const zero = top + half;
  const rows = cmp.seedRows;
  const peak = Math.max(10, ...rows.map((r) => Math.max(Math.abs(r.aAvgMargin), Math.abs(r.bAvgMargin))));
  const maxAbs = Math.ceil(peak / 10) * 10;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Average margin of version A and version B per seed">`;
  for (const g of [maxAbs, 0, -maxAbs]) {
    const y = zero - (g / maxAbs) * half;
    s += `<line x1="${left}" y1="${y}" x2="${W - right}" y2="${y}" stroke="${g === 0 ? '#3a5380' : '#1b2a45'}" stroke-width="1"${g ? ' stroke-dasharray="3 4"' : ''}/>`;
    s += `<text x="${left - 6}" y="${y + 3.5}" text-anchor="end" font-size="9.5" fill="#7d96bb">${g > 0 ? '+' : ''}${g}</text>`;
  }
  const slot = plotW / rows.length;
  const bw = 12;
  const gap = 3;
  rows.forEach((r, i) => {
    const cx = left + slot * (i + 0.5);
    const bars = [[r.aAvgMargin, '#a5b4fc', cx - bw - gap / 2], [r.bAvgMargin, '#35e0ff', cx + gap / 2]];
    for (const [v, col, x] of bars) {
      const h = Math.max(1.5, (Math.abs(v) / maxAbs) * half);
      const y = v >= 0 ? zero - h : zero;
      s += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="2" fill="${col}" fill-opacity="${v >= 0 ? 0.92 : 0.62}"><title>seed ${r.seed}: ${signed(v, 1)}</title></rect>`;
    }
    s += `<text x="${cx}" y="${H - 7}" text-anchor="middle" font-size="9.5" fill="#8ea6c8">${r.seed}</text>`;
  });
  return `${s}</svg>`;
}
