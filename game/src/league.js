// BotArena league, playoff and A/B version comparison. Pure ES module built on engine.js.
//   runLeague(botIds, seeds)            round-robin: every pair, every seed, both seat orders
//   runPlayoff(rows, seedBase)          top-4 knockout: best-of-5 semifinals and final
//   compareVersions(a, b, opps, seeds)  A/B diff over identical opponents and seeds
//   quickMatch(aId, bId, seed)          one duel for the quick-match panel
import { createDuel, seatTrajectories, RULES } from './engine.js';
import { BOT_ROSTER, botById } from './bots.js';

export const DEFAULT_LEAGUE_SEEDS = Array.from({ length: 12 }, (_, i) => 1001 + i);
export const DEFAULT_COMPARE_SEEDS = Array.from({ length: 12 }, (_, i) => 3001 + i);
export const DEFAULT_TOURNAMENT_SEED = 7100;

/**
 * Round-robin league: every unordered pair of bot ids plays one duel on each seed. One duel is
 * 30 orders played twice with seats swapped, so both seat orders are covered in every match.
 * Win = 3 pts, draw = 1 pt, loss = 0.
 */
export function runLeague(botIds, seeds) {
  const ids = (botIds || BOT_ROSTER.map((b) => b.id)).slice();
  const seedList = (seeds || DEFAULT_LEAGUE_SEEDS).slice();
  const stats = new Map(ids.map((id) => [id, { ...emptyStat(), vs: {}, duelLog: [] }]));
  let matches = 0;
  let draws = 0;
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const x = ids[i];
      const y = ids[j];
      for (const seed of seedList) {
        const duel = createDuel(x, y, seed);
        matches += 1;
        if (duel.winner === 'draw') draws += 1;
        for (const [id, side, other] of [[x, 'X', y], [y, 'Y', x]]) {
          const st = stats.get(id);
          addDuel(st, duel, side);
          const v = (st.vs[other] || { w: 0, d: 0, l: 0 });
          const my = duel.totals[side];
          const opp = duel.totals[side === 'X' ? 'Y' : 'X'];
          if (my > opp) v.w += 1; else if (my === opp) v.d += 1; else v.l += 1;
          st.vs[other] = v;
        }
      }
    }
  }
  const rows = ids.map((id) => {
    const st = stats.get(id);
    const fin = finishStat(st);
    const bot = botById(id);
    const played = fin.wins + fin.draws + fin.losses;
    return {
      id, bot, ...fin,
      played,
      points: 3 * fin.wins + fin.draws,
      vs: st.vs,
    };
  });
  rows.sort((a, b) => b.points - a.points || b.avgScore - a.avgScore || b.wins - a.wins || a.id.localeCompare(b.id));
  rows.forEach((row, i) => { row.rank = i + 1; });
  return {
    rows, seeds: seedList, matches, draws,
    playings: matches * 2,
    orders: matches * 2 * RULES.ordersPerDuel,
    botCount: ids.length,
  };
}

function playSeries(aId, bId, seeds, bestOf = 5) {
  const need = Math.floor(bestOf / 2) + 1;
  const duels = [];
  const wins = { [aId]: 0, [bId]: 0 };
  let aggA = 0;
  let aggB = 0;
  for (const seed of seeds) {
    if (wins[aId] >= need || wins[bId] >= need) break;
    const duel = createDuel(aId, bId, seed);
    const x = duel.totals.X;
    const y = duel.totals.Y;
    aggA += x; aggB += y;
    const winnerId = duel.winner === 'X' ? aId : duel.winner === 'Y' ? bId : null;
    if (winnerId) wins[winnerId] += 1;
    duels.push({ seed, xScore: x, yScore: y, winnerId, margin: Math.abs(x - y), hash: duel.hash });
  }
  let winner = wins[aId] > wins[bId] ? aId : wins[bId] > wins[aId] ? bId : null;
  if (winner === null) winner = aggA >= aggB ? aId : bId; // points tie-breaker after the last duel
  return { a: aId, b: bId, seeds: seeds.slice(0, duels.length), duels, winsA: wins[aId], winsB: wins[bId], aggA, aggB, winner, loser: winner === aId ? bId : aId, tiebreak: wins[aId] === wins[bId] };
}

/**
 * Top-4 playoff from the league table: seed 1 vs 4 and 2 vs 3 in best-of-5 semifinals, then a
 * best-of-5 final. Uses seeds seedBase..seedBase+4 for each series.
 */
export function runPlayoff(rows, seedBase = DEFAULT_TOURNAMENT_SEED) {
  const top = rows.slice(0, 4);
  if (top.length < 4) return null;
  const base = (Number.isFinite(seedBase) ? Math.trunc(seedBase) : DEFAULT_TOURNAMENT_SEED) >>> 0;
  const seriesSeeds = (offset) => [0, 1, 2, 3, 4].map((k) => (base + offset + k) >>> 0);
  const sf1 = { name: 'Semifinal 1', ...playSeries(top[0].id, top[3].id, seriesSeeds(0)), seedA: top[0].rank, seedB: top[3].rank };
  const sf2 = { name: 'Semifinal 2', ...playSeries(top[1].id, top[2].id, seriesSeeds(5)), seedA: top[1].rank, seedB: top[2].rank };
  const fin = { name: 'Final', ...playSeries(sf1.winner, sf2.winner, seriesSeeds(10)), seedA: sf1.winner === top[0].id || sf1.winner === top[3].id ? (sf1.winner === top[0].id ? top[0].rank : top[3].rank) : 0, seedB: sf2.winner === top[1].id ? top[1].rank : top[2].rank };
  return {
    seedBase: base,
    bestOf: 5,
    seedsUsed: [...sf1.seeds, ...sf2.seeds, ...fin.seeds],
    semifinals: [sf1, sf2],
    final: fin,
    champion: fin.winner,
    runnerUp: fin.loser,
    matchesPlayed: sf1.duels.length + sf2.duels.length + fin.duels.length,
  };
}

/** One duel between two bots on a seed (quick-match panel). */
export function quickMatch(aId, bId, seed) {
  const clean = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  const duel = createDuel(aId, bId, clean);
  const traj = seatTrajectories(duel);
  return { duel, trajectories: traj };
}

function outcomeOfVersion(duel, tickIndex, side) {
  const seat = side === 'X' ? 'A' : 'B';
  const p = duel.playings[Math.floor(tickIndex / RULES.ordersPerDuel)];
  const t = p.ticks[tickIndex % RULES.ordersPerDuel];
  const bid = t.bids[seat];
  return { seat, bid: bid.bid, valid: bid.valid, reason: bid.reason, note: bid.note, won: t.winner === seat, profit: t.winner === seat ? t.profit : 0, otherWon: t.winner !== null && t.winner !== seat, none: t.winner === null, size: t.size, ceiling: t.ceiling, cost: t.cost, order: t.order, playing: p.no };
}

/**
 * A/B version comparison. Runs bot version A and bot version B against the same opponents on the
 * same seeds (one duel each), reports win rate, average profit, average tick gap between wins,
 * bid efficiency and lists every order where the outcome for the version bot changed.
 */
export function compareVersions(aId, bId, opponents, seeds) {
  const opps = (opponents || []).slice();
  const seedList = (seeds || DEFAULT_COMPARE_SEEDS).slice();
  const totalA = emptyStat();
  const totalB = emptyStat();
  const perOpponent = [];
  const changedOrders = [];
  let duelCount = 0;
  let orderCount = 0;
  let flipCount = 0;
  const perSeed = new Map(seedList.map((s) => [s, { seed: s, aMarginSum: 0, bMarginSum: 0, aScoreSum: 0, bScoreSum: 0, n: 0 }]));
  for (const opp of opps) {
    const statA = emptyStat();
    const statB = emptyStat();
    for (const seed of seedList) {
      const duelA = createDuel(aId, opp, seed);
      const duelB = createDuel(bId, opp, seed);
      duelCount += 2;
      addDuel(statA, duelA, 'X');
      addDuel(statB, duelB, 'X');
      addDuel(totalA, duelA, 'X');
      addDuel(totalB, duelB, 'X');
      const ps = perSeed.get(seed);
      ps.n += 1;
      ps.aMarginSum += duelA.totals.X - duelA.totals.Y;
      ps.bMarginSum += duelB.totals.X - duelB.totals.Y;
      ps.aScoreSum += duelA.totals.X;
      ps.bScoreSum += duelB.totals.X;
      const flatA = duelA.playings.flatMap((p) => p.ticks);
      const flatB = duelB.playings.flatMap((p) => p.ticks);
      for (let k = 0; k < flatA.length; k += 1) {
        orderCount += 1;
        const oa = outcomeOfVersion(duelA, k, 'X');
        const ob = outcomeOfVersion(duelB, k, 'X');
        if (oa.won !== ob.won || oa.profit !== ob.profit) {
          const kind = oa.won !== ob.won ? (ob.won ? 'flip-to-b' : 'flip-to-a') : 'margin';
          if (kind !== 'margin') flipCount += 1;
          const order = duelA.orders[oa.order - 1];
          changedOrders.push({
            seed, opponent: opp, tick: k, playing: oa.playing, order: oa.order,
            size: oa.size, ceiling: oa.ceiling, cost: oa.cost, headroom: order.headroom,
            kind,
            a: { bid: oa.bid, valid: oa.valid, won: oa.won, profit: oa.profit, otherWon: oa.otherWon, none: oa.none },
            b: { bid: ob.bid, valid: ob.valid, won: ob.won, profit: ob.profit, otherWon: ob.otherWon, none: ob.none },
            deltaProfit: ob.profit - oa.profit,
          });
        }
      }
    }
    const fa = finishStat(statA);
    const fb = finishStat(statB);
    perOpponent.push({
      opponent: opp, a: fa, b: fb,
      dWinPct: fb.winPct - fa.winPct,
      dAvgScore: fb.avgScore - fa.avgScore,
      dAvgMargin: fb.avgMargin - fa.avgMargin,
      dBidEff: fb.bidEff - fa.bidEff,
      dAvgGap: fb.avgGap - fa.avgGap,
    });
  }
  const fa = finishStat(totalA);
  const fb = finishStat(totalB);
  const seedRows = seedList.map((s) => {
    const ps = perSeed.get(s);
    return { seed: s, aAvgMargin: ps.aMarginSum / Math.max(1, ps.n), bAvgMargin: ps.bMarginSum / Math.max(1, ps.n), aAvgScore: ps.aScoreSum / Math.max(1, ps.n), bAvgScore: ps.bScoreSum / Math.max(1, ps.n) };
  });
  changedOrders.sort((p, q) => Math.abs(q.deltaProfit) - Math.abs(p.deltaProfit) || p.seed - q.seed || opps.indexOf(p.opponent) - opps.indexOf(q.opponent) || p.tick - q.tick);
  return {
    aId, bId, opponents: opps, seeds: seedList,
    a: fa, b: fb,
    deltas: {
      winPct: fb.winPct - fa.winPct,
      avgScore: fb.avgScore - fa.avgScore,
      avgMargin: fb.avgMargin - fa.avgMargin,
      avgGap: fb.avgGap - fa.avgGap,
      bidEff: fb.bidEff - fa.bidEff,
      wins: fb.wins - fa.wins,
    },
    perOpponent, seedRows, changedOrders, changedCount: changedOrders.length, flipCount,
    duelsRun: duelCount, ordersCompared: orderCount,
    duelsPerVersion: opps.length * seedList.length,
    playingsPerVersion: opps.length * seedList.length * 2,
  };
}

// ---- internal helpers: per-bot statistics over real duels ----

/** Pick ticks where the bot on `side` ('X' or 'Y') won an order. */
function wonTicks(duel, side) {
  const out = [];
  for (const p of duel.playings) {
    for (const t of p.ticks) {
      const seat = side === 'X' ? 'A' : 'B';
      if (t.winner === seat) {
        const order = duel.orders[t.order - 1];
        out.push({ tick: t.tick, profit: t.profit, size: t.size, maxProfit: Math.max(0, order.headroom), bid: t.price, cost: t.cost });
      }
    }
  }
  return out;
}

/** Average tick gap between consecutive orders won inside one duel (null when fewer than 2 wins). */
function avgWinGap(duel, side) {
  const ticks = wonTicks(duel, side).map((w) => w.tick).sort((a, b) => a - b);
  if (ticks.length < 2) return null;
  let sum = 0;
  for (let i = 1; i < ticks.length; i += 1) sum += ticks[i] - ticks[i - 1];
  return sum / (ticks.length - 1);
}

function emptyStat() {
  return { duels: 0, wins: 0, draws: 0, losses: 0, score: 0, margin: 0, ordersWon: 0, profit: 0, maxProfit: 0, gapSum: 0, gapN: 0 };
}

function addDuel(stat, duel, side) {
  const my = duel.totals[side];
  const opp = duel.totals[side === 'X' ? 'Y' : 'X'];
  stat.duels += 1;
  if (my > opp) stat.wins += 1; else if (my === opp) stat.draws += 1; else stat.losses += 1;
  stat.score += my;
  stat.margin += my - opp;
  for (const w of wonTicks(duel, side)) {
    stat.ordersWon += 1;
    stat.profit += w.profit;
    stat.maxProfit += w.maxProfit;
  }
  const gap = avgWinGap(duel, side);
  if (gap !== null) { stat.gapSum += gap; stat.gapN += 1; }
}

function finishStat(stat) {
  const n = Math.max(1, stat.duels);
  return {
    duels: stat.duels,
    wins: stat.wins, draws: stat.draws, losses: stat.losses,
    winPct: (100 * stat.wins) / n,
    avgScore: stat.score / n,
    avgMargin: stat.margin / n,
    ordersWon: stat.ordersWon,
    avgOrdersWon: stat.ordersWon / n,
    profit: stat.profit,
    maxProfit: stat.maxProfit,
    bidEff: stat.maxProfit > 0 ? (100 * stat.profit) / stat.maxProfit : 0,
    avgGap: stat.gapN > 0 ? stat.gapSum / stat.gapN : 0,
    gapSamples: stat.gapN,
  };
}
