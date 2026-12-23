// BotArena deterministic duel engine. Pure ES module (no DOM, no randomness outside the seed,
// no clock): the browser app and the offline test harness both run exactly this code.
import { decideBid } from './bots.js';

// ---- sealed-bid rules (fixed, shown in the UI) ----
export const RULES = Object.freeze({
  ordersPerDuel: 30,
  capacityStart: 24,
  costPerUnit: 3,
  minSize: 1,
  maxSize: 5,
  minCeiling: 8,
  maxCeiling: 28,
  tiePriority: 'A', // Seat A wins an equal lowest valid bid; seats swap between playings
  format: 'botarena.duel/1',
});

// ---- city map geometry (16 x 10 intersections, four delivery districts) ----
export const MAP = Object.freeze({ cols: 16, rows: 10, width: 1000, height: 600, marginX: 46, marginY: 42 });
export const DISTRICTS = ['NW', 'NE', 'SW', 'SE'];
export const DEPOT_NODE = Object.freeze({ A: 8 * 16 + 1, B: 1 * 16 + 14 });

// ---- seeded PRNG: mulberry32, one stream per duel seed ----
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Small deterministic 32-bit mixer for bots: hash32(seed, index, salt). */
export function hash32(seed, index, salt = 0) {
  let h = (Math.imul(seed >>> 0, 0x9e3779b1) ^ Math.imul((index + 1) | 0, 0x85ebca6b) ^ Math.imul((salt + 7) | 0, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

export function nodeCol(node) { return node % MAP.cols; }
export function nodeRow(node) { return Math.floor(node / MAP.cols); }
export function nodeId(col, row) { return row * MAP.cols + col; }
export function nodeZone(node) { return (nodeCol(node) < MAP.cols / 2 ? 0 : 1) + (nodeRow(node) < MAP.rows / 2 ? 0 : 2); }
export function nodeXY(node) {
  const col = nodeCol(node);
  const row = nodeRow(node);
  const x = MAP.marginX + col * ((MAP.width - 2 * MAP.marginX) / (MAP.cols - 1));
  const y = MAP.marginY + row * ((MAP.height - 2 * MAP.marginY) / (MAP.rows - 1));
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
}
export function districtOf(node) { return DISTRICTS[nodeZone(node)]; }

// ---- order book: size 1-5 CU, ceiling 8-28 points, deterministic map stops ----
const SIZE_TABLE = [1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5];
const NODE_COUNT = MAP.cols * MAP.rows;

function stopAt(node) {
  const p = nodeXY(node);
  return { node, col: nodeCol(node), row: nodeRow(node), x: p.x, y: p.y, zone: nodeZone(node), district: districtOf(node) };
}

export function generateOrders(seed) {
  const rng = mulberry32((Math.imul(seed >>> 0, 2654435761) ^ 0x9e3779b9) >>> 0);
  const orders = [];
  for (let i = 0; i < RULES.ordersPerDuel; i += 1) {
    const size = SIZE_TABLE[Math.floor(rng() * SIZE_TABLE.length)];
    const ceiling = RULES.minCeiling + Math.floor(rng() * (RULES.maxCeiling - RULES.minCeiling + 1));
    let pickup = Math.floor(rng() * NODE_COUNT);
    let dropoff = Math.floor(rng() * NODE_COUNT);
    for (let tries = 0; tries < 10; tries += 1) {
      const d = Math.abs(nodeCol(pickup) - nodeCol(dropoff)) + Math.abs(nodeRow(pickup) - nodeRow(dropoff));
      if (dropoff !== pickup && d >= 4) break;
      dropoff = Math.floor(rng() * NODE_COUNT);
    }
    orders.push({
      index: i + 1,
      size,
      ceiling,
      cost: size * RULES.costPerUnit,
      headroom: ceiling - size * RULES.costPerUnit,
      pickup: stopAt(pickup),
      dropoff: stopAt(dropoff),
      parity: i % 2, // street route: even = east/west leg first, odd = north/south leg first
    });
  }
  return orders;
}

/** Check one submitted bid against the visible order and the bidder's own capacity left. */
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (typeof bid !== 'number' || !Number.isInteger(bid)) return { valid: false, reason: 'not-integer' };
  if (capacityLeft < order.size) return { valid: false, reason: 'no-capacity' };
  if (bid <= order.cost) return { valid: false, reason: 'not-above-cost' };
  if (bid > order.ceiling) return { valid: false, reason: 'above-ceiling' };
  return { valid: true, reason: 'valid' };
}

export function reasonLabel(reason) {
  switch (reason) {
    case 'valid': return 'valid';
    case 'pass': return 'pass';
    case 'not-integer': return 'not an integer';
    case 'no-capacity': return 'not enough capacity';
    case 'not-above-cost': return 'not above cost';
    case 'above-ceiling': return 'above ceiling';
    default: return String(reason);
  }
}

function botState(order, seat, capacityLeft, score, wins, history, seed) {
  return {
    seed,
    order: {
      index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost, headroom: order.headroom,
      pickup: { ...order.pickup }, dropoff: { ...order.dropoff },
    },
    me: { seat, capacityLeft, capacityStart: RULES.capacityStart, score, ordersLeft: RULES.ordersPerDuel - order.index + 1, wins },
    history: history.map((h) => ({ ...h })),
  };
}

function runPlaying(orders, seatABot, seatBBot, seed, playingNo) {
  let capA = RULES.capacityStart;
  let capB = RULES.capacityStart;
  let scoreA = 0;
  let scoreB = 0;
  let winsA = 0;
  let winsB = 0;
  const histA = [];
  const histB = [];
  const ticks = [];
  for (let i = 0; i < orders.length; i += 1) {
    const order = orders[i];
    // Sealed bids: each bot only sees the public order plus its own capacity, score and history.
    const stateA = botState(order, 'A', capA, scoreA, winsA, histA, seed);
    const stateB = botState(order, 'B', capB, scoreB, winsB, histB, seed);
    const decA = safeDecide(seatABot, stateA);
    const decB = safeDecide(seatBBot, stateB);
    const chkA = validateBid(decA.bid, order, capA);
    const chkB = validateBid(decB.bid, order, capB);
    let winner = null;
    if (chkA.valid && chkB.valid) winner = decA.bid <= decB.bid ? 'A' : 'B'; // equal bids: Seat A priority
    else if (chkA.valid) winner = 'A';
    else if (chkB.valid) winner = 'B';
    const price = winner === 'A' ? decA.bid : winner === 'B' ? decB.bid : null;
    const profit = winner === null ? 0 : price - order.cost;
    if (winner === 'A') { capA -= order.size; scoreA += profit; winsA += 1; }
    if (winner === 'B') { capB -= order.size; scoreB += profit; winsB += 1; }
    histA.push({ index: order.index, size: order.size, ceiling: order.ceiling, bid: Number.isInteger(decA.bid) ? decA.bid : null, valid: chkA.valid, won: winner === 'A', profit: winner === 'A' ? profit : 0 });
    histB.push({ index: order.index, size: order.size, ceiling: order.ceiling, bid: Number.isInteger(decB.bid) ? decB.bid : null, valid: chkB.valid, won: winner === 'B', profit: winner === 'B' ? profit : 0 });
    ticks.push({
      tick: (playingNo - 1) * orders.length + i,
      playing: playingNo,
      order: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bids: {
        A: { bot: seatABot, bid: Number.isInteger(decA.bid) ? decA.bid : null, valid: chkA.valid, reason: chkA.reason, note: decA.note },
        B: { bot: seatBBot, bid: Number.isInteger(decB.bid) ? decB.bid : null, valid: chkB.valid, reason: chkB.reason, note: decB.note },
      },
      winner,
      winBot: winner === 'A' ? seatABot : winner === 'B' ? seatBBot : null,
      price,
      profit,
      tie: chkA.valid && chkB.valid && decA.bid === decB.bid,
      capAfter: { A: capA, B: capB },
      scoreAfter: { A: scoreA, B: scoreB },
    });
  }
  return { no: playingNo, seats: { A: seatABot, B: seatBBot }, ticks, totals: { A: scoreA, B: scoreB } };
}

function safeDecide(botId, state) {
  try {
    const out = decideBid(botId, state);
    const bid = out && Number.isInteger(out.bid) ? out.bid : null;
    return { bid, note: out && typeof out.note === 'string' ? out.note.slice(0, 120) : '' };
  } catch (err) {
    return { bid: null, note: `bot error: ${err && err.message ? err.message : 'unknown'}` };
  }
}

/**
 * Run one full duel: 30 seeded orders played twice with the seats swapped. botX sits in Seat A
 * for Playing 1 and Seat B for Playing 2; each playing starts both bots at 24 capacity units.
 */
export function createDuel(botX, botY, seed) {
  const cleanSeed = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  const orders = generateOrders(cleanSeed);
  const playing1 = runPlaying(orders, botX, botY, cleanSeed, 1);
  const playing2 = runPlaying(orders, botY, botX, cleanSeed, 2);
  const totalX = playing1.totals.A + playing2.totals.B;
  const totalY = playing1.totals.B + playing2.totals.A;
  const doc = {
    format: RULES.format,
    rules: { orders: RULES.ordersPerDuel, capacity: RULES.capacityStart, costPerUnit: RULES.costPerUnit, tiePriority: RULES.tiePriority },
    seed: cleanSeed,
    bots: { X: botX, Y: botY },
    orders,
    playings: [playing1, playing2],
    totals: { X: totalX, Y: totalY },
    winner: totalX > totalY ? 'X' : totalY > totalX ? 'Y' : 'draw',
    margin: Math.abs(totalX - totalY),
    hash: '',
  };
  doc.hash = hashDuelLog(doc);
  return doc;
}

/** Flat 60-tick view of a duel log (Playing 1 ticks, then Playing 2 ticks). */
export function duelTicks(duel) {
  const out = [];
  for (const p of duel.playings) for (const t of p.ticks) out.push({ ...t, playing: p.no, seats: p.seats });
  return out;
}

/** Seat name of the bot that won the duel ('A'/'B' is per playing, so resolve through each playing). */
export function duelSummary(duel) {
  const { X, Y } = duel.totals;
  const winnerBot = duel.winner === 'draw' ? null : duel.bots[duel.winner];
  const loserBot = duel.winner === 'draw' ? null : duel.bots[duel.winner === 'X' ? 'Y' : 'X'];
  return {
    winner: duel.winner,
    winnerBot,
    loserBot,
    margin: Math.abs(X - Y),
    draw: duel.winner === 'draw',
    xScore: X,
    yScore: Y,
  };
}

/** Canonical JSON (sorted object keys) so a log hashes the same after export, import and re-save. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

// ---- compact synchronous SHA-256 (works offline, no WebCrypto async, no network) ----
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const rotr = (x, n) => (x >>> n) | (x << (32 - n));

export function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const len = bytes.length;
  const paddedLen = (((len + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[len] = 0x80;
  const view = new DataView(buf.buffer);
  const bits = len * 8;
  view.setUint32(paddedLen - 8, Math.floor(bits / 4294967296));
  view.setUint32(paddedLen - 4, bits >>> 0);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = H[0]; let b = H[1]; let c = H[2]; let d = H[3]; let e = H[4]; let f = H[5]; let g = H[6]; let h = H[7];
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  let hex = '';
  for (let i = 0; i < 8; i += 1) hex += H[i].toString(16).padStart(8, '0');
  return hex;
}

function logPayload(duel) {
  const copy = { ...duel };
  delete copy.hash;
  return canonicalJson(copy);
}

/** Short duel-log hash: first 16 hex chars of SHA-256 over the canonical log (hash field excluded). */
export function hashDuelLog(duel) {
  return sha256Hex(logPayload(duel)).slice(0, 16);
}

/** Structural check of an imported log before it is trusted or hashed. */
export function validateLogShape(log) {
  if (!log || typeof log !== 'object') return 'log is not a JSON object';
  if (log.format !== RULES.format) return `unknown log format: ${String(log.format)}`;
  if (!Number.isInteger(log.seed) || log.seed < 0 || log.seed > 4294967295) return 'seed must be an integer from 0 to 4294967295';
  if (!log.bots || typeof log.bots.X !== 'string' || typeof log.bots.Y !== 'string') return 'bots.X and bots.Y are required';
  if (!Array.isArray(log.orders) || log.orders.length !== RULES.ordersPerDuel) return `orders must hold exactly ${RULES.ordersPerDuel} entries`;
  if (!Array.isArray(log.playings) || log.playings.length !== 2) return 'log must hold exactly 2 playings';
  for (const p of log.playings) {
    if (!p || !Array.isArray(p.ticks) || p.ticks.length !== RULES.ordersPerDuel) return 'each playing must hold 30 ticks';
    if (!p.seats || typeof p.seats.A !== 'string' || typeof p.seats.B !== 'string') return 'each playing must name its two seats';
  }
  return null;
}

/**
 * Verify an imported or saved duel log. hashOk compares the stored hash with a fresh hash of the
 * canonical content; replayed is filled when the two bot ids are known and can be re-run from the
 * seed (the "same seed + same bots = same log" check).
 */
export function verifyDuelLog(log, rebuild) {
  const shapeError = validateLogShape(log);
  if (shapeError) return { ok: false, hashOk: false, replayOk: false, error: shapeError, recomputed: '' };
  const recomputed = hashDuelLog(log);
  const hashOk = typeof log.hash === 'string' && log.hash === recomputed;
  let replayOk = null;
  let replayHash = '';
  if (typeof rebuild === 'function') {
    try {
      const fresh = rebuild(log.bots.X, log.bots.Y, log.seed);
      replayHash = fresh.hash;
      replayOk = fresh.hash === recomputed && fresh.hash === log.hash;
    } catch (err) {
      replayOk = false;
    }
  }
  return { ok: hashOk && replayOk !== false, hashOk, replayOk, error: null, recomputed, replayHash };
}

/** Street route between two map intersections as world-space points; parity flips which leg comes first. */
export function routePoints(fromNode, toNode, parity = 0) {
  const a = nodeXY(fromNode);
  const b = nodeXY(toNode);
  if (fromNode === toNode) return [a];
  const fc = nodeCol(fromNode);
  const tc = nodeCol(toNode);
  const mid = parity % 2 === 0 ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
  const pts = [a];
  if (fc !== tc && a.y !== b.y) pts.push(mid);
  pts.push(b);
  return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 0.01);
}

export function pathLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return total;
}

/** Point at distance fraction t (0..1) along a polyline. */
export function pointAlong(points, t) {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1 || t <= 0) return points[0];
  if (t >= 1) return points[points.length - 1];
  const total = pathLength(points);
  let want = total * t;
  for (let i = 1; i < points.length; i += 1) {
    const seg = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (want <= seg || i === points.length - 1) {
      const k = seg === 0 ? 0 : Math.min(1, want / seg);
      return { x: points[i - 1].x + (points[i].x - points[i - 1].x) * k, y: points[i - 1].y + (points[i].y - points[i - 1].y) * k };
    }
    want -= seg;
  }
  return points[points.length - 1];
}

/**
 * Courier position (map node) for Seat A and Seat B before each of the 60 ticks (index 0..59) and
 * after the last tick (index 60). Couriers restart from their depots when Playing 2 begins.
 */
export function seatTrajectories(duel) {
  const A = new Array(61).fill(DEPOT_NODE.A);
  const B = new Array(61).fill(DEPOT_NODE.B);
  let posA = DEPOT_NODE.A;
  let posB = DEPOT_NODE.B;
  for (const p of duel.playings) {
    if (p.no === 2) { posA = DEPOT_NODE.A; posB = DEPOT_NODE.B; }
    for (const t of p.ticks) {
      A[t.tick] = posA;
      B[t.tick] = posB;
      const order = duel.orders[t.order - 1];
      if (t.winner === 'A') posA = order.dropoff.node;
      if (t.winner === 'B') posB = order.dropoff.node;
    }
  }
  A[60] = posA;
  B[60] = posB;
  return { A, B };
}

/** Winners of each order's dropoff per tick, with plotting positions for the city map. */
export function tickRoute(duel, tick, trajectories) {
  const traj = trajectories || seatTrajectories(duel);
  const order = duel.orders[tick.order - 1];
  const fromA = traj.A[tick.tick];
  const fromB = traj.B[tick.tick];
  const parity = order.parity;
  const legA = tick.winner === 'A' ? [...routePoints(fromA, order.pickup.node, parity), ...routePoints(order.pickup.node, order.dropoff.node, (parity + 1) % 2).slice(1)] : null;
  const legB = tick.winner === 'B' ? [...routePoints(fromB, order.pickup.node, parity), ...routePoints(order.pickup.node, order.dropoff.node, (parity + 1) % 2).slice(1)] : null;
  return { order, fromA, fromB, legA, legB };
}
