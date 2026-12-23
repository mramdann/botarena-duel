// BotArena bot interface and built-in strategy roster. Pure, deterministic ES module.
//
// BOT INTERFACE
//   decideBid(botId, state) -> { bid: integer | null, note: string }
//   state = {
//     seed,                                   // duel seed (for seeded pseudo-random strategies)
//     order: { index, size, ceiling, cost, headroom, pickup, dropoff },  // public order
//     me: { seat: 'A'|'B', capacityLeft, capacityStart, score, ordersLeft, wins }, // own state only
//     history: [{ index, size, ceiling, bid, valid, won, profit }]         // own past orders only
//   }
//   Rules: cost = 3 * size. Valid bid = integer with cost < bid <= ceiling and capacityLeft >= size.
//   Lowest valid bid wins; equal bids go to Seat A (fixed priority). bid: null = pass.
//   A bot never receives the opponent's bid, capacity, score or history (sealed-bid).
export const BOT_ROSTER = [
  {
    id: 'greedy-express', name: 'Greedy Express', version: 'v1.0', family: 'Volume', glyph: 'GE', color: '#7ee787',
    archetype: 'Volume undercutter', blurb: 'Bids on every viable order at 30% of headroom. Wins volume early, burns capacity fast.',
  },
  {
    id: 'auction-sniper', name: 'Auction Sniper', version: 'v1.0', family: 'Margin', glyph: 'AS', color: '#ff7b72',
    archetype: 'Patient margin hunter', blurb: 'Holds fire below 5 points of headroom; shades 55% of headroom on premium orders.',
  },
  {
    id: 'cluster-router', name: 'Cluster Router', version: 'v1.0', family: 'Routing', glyph: 'CR', color: '#d2a8ff',
    archetype: 'District specialist', blurb: 'Seeded home district on the city map: 35% shade with both stops inside, 50% with one, premium outside.',
  },
  {
    id: 'risk-hedger', name: 'Risk-Aware Hedger', version: 'v1.0', family: 'Hedge', glyph: 'RH', color: '#f2cc60',
    archetype: 'Reserve keeper', blurb: 'Keeps an 18%-of-future-orders capacity reserve and bids a 45% hedged margin on headroom >= 3.',
  },
  {
    id: 'adaptive-hybrid', name: 'Adaptive Hybrid', version: 'v1.0', family: 'Adaptive', glyph: 'AH', color: '#58d7ff',
    archetype: 'Scarcity adapter', blurb: 'Four coarse coverage bands, a loss-reaction shade cut and an endgame release.',
  },
  {
    id: 'zufall-fix', name: 'Zufall-Fix', version: 'v1.0', family: 'Chaos', glyph: 'ZF', color: '#ff9bce',
    archetype: 'Seeded pseudo-random', blurb: 'Hashes seed + order + seat for a 5% pass roll and a 35-100% shade. Fully repeatable.',
  },
  {
    id: 'auction-sniper-v2', name: 'Auction Sniper', version: 'v2.0', family: 'Margin', glyph: 'AS2', color: '#ff9a8f',
    archetype: 'Density-filtered sniper', blurb: 'v2.0: requires headroom >= 6 and density >= 1.8 per CU, shades 68% (50-72% by coverage).',
  },
  {
    id: 'adaptive-hybrid-v2', name: 'Adaptive Hybrid', version: 'v2.0', family: 'Adaptive', glyph: 'AH2', color: '#7fe7ff',
    archetype: 'Tuned adaptive hybrid', blurb: 'v2.0: sharper coverage bands, selective threshold at 9 headroom, density gate and momentum shading.',
  },
];

const BOT_INDEX = new Map(BOT_ROSTER.map((b) => [b.id, b]));
export function botById(id) { return BOT_INDEX.get(id) || null; }
export function botLabel(id) { const b = BOT_INDEX.get(id); return b ? `${b.name} ${b.version}` : String(id); }
const BASE_FAMILY = { 'greedy-express': 'greedy-express', 'auction-sniper': 'auction-sniper', 'auction-sniper-v2': 'auction-sniper', 'adaptive-hybrid': 'adaptive-hybrid', 'adaptive-hybrid-v2': 'adaptive-hybrid' };
/** Version family id: a v2 bot and its v1 baseline share one family (used by the A/B compare default). */
export function familyOf(id) { return BASE_FAMILY[id] || id; }

// ---- tuning tables for the two v2.0 revisions (kept as data so every revision is readable) ----
export const ADAPTIVE_V1_PARAMS = {
  abundantCoverage: 0.85, balancedCoverage: 0.6, criticalCoverage: 0.42,
  shadeAbundant: 0.2, shadeBalanced: 0.4, shadeScarce: 0.58, shadeCritical: 0.72,
  scarceMinHeadroom: 6, thinHeadroom: 2, minDensity: 0,
  endgameOrders: 7, endgameShade: 0.15, endgameEagerShade: 0.25,
  momentum: 0.15, momentumWindow: 4,
};

export const ADAPTIVE_V2_PARAMS = {
  abundantCoverage: 1.0, balancedCoverage: 0.58, criticalCoverage: 0.42,
  shadeAbundant: 0.08, shadeBalanced: 0.44, shadeScarce: 0.5, shadeCritical: 0.72,
  scarceMinHeadroom: 9, thinHeadroom: 3, minDensity: 1.0,
  endgameOrders: 8, endgameShade: 0.1, endgameEagerShade: 0.3,
  momentum: 0.08, momentumWindow: 5,
};

export const SNIPER_V1_PARAMS = { minHeadroom: 5, minDensity: 0, shade: 0.55 };

export const SNIPER_V2_PARAMS = {
  minHeadroom: 6, minDensity: 1.8, shade: 0.68, tightCoverage: 0.6, tightShade: 0.72, looseCoverage: 1.05, looseShade: 0.5,
};

export const HEDGER_PARAMS = { shade: 0.45, minHeadroom: 3, reserveRate: 0.18 };
export const CLUSTER_PARAMS = { homeShade: 0.35, oneShade: 0.5, outsideMinHeadroom: 10, outsideShade: 0.5, outsideMinCoverage: 0.85, overflowOrders: 7, overflowCoverage: 2, overflowShade: 0.3 };
export const GREEDY_PARAMS = { shade: 0.3 };
export const ZUFALL_PARAMS = { passPercent: 5, shadeMin: 35, shadeMax: 100 };

const DISTRICT_NAMES = ['NW', 'NE', 'SW', 'SE'];
const pass = (note) => ({ bid: null, note });
const bidAt = (bid, note) => ({ bid, note });
const pct = (x) => `${Math.round(x * 100)}%`;
const f2 = (x) => x.toFixed(2);
const clampMargin = (order, margin) => Math.max(1, Math.min(order.ceiling - order.cost, margin));

// ---- 1. Greedy Express: bid on every viable order at a low 30% shade ----
function greedyExpress(state) {
  const { order, me } = state;
  const H = order.ceiling - order.cost;
  if (me.capacityLeft < order.size) return pass(`capacity ${me.capacityLeft} < size ${order.size}`);
  if (H < 1) return pass(`unwinnable: ceiling ${order.ceiling} <= cost ${order.cost}`);
  const margin = clampMargin(order, Math.round(H * GREEDY_PARAMS.shade));
  return bidAt(order.cost + margin, `volume shade ${pct(GREEDY_PARAMS.shade)} of ${H} headroom = +${margin}`);
}

// ---- 2. Auction Sniper v1.0 / v2.0: pass on thin headroom, shade premium orders ----
function auctionSniper(state, P) {
  const { order, me } = state;
  const H = order.ceiling - order.cost;
  const left = me.capacityLeft;
  if (left < order.size) return pass(`capacity ${left} < size ${order.size}`);
  if (H < 1) return pass(`unwinnable: ceiling ${order.ceiling} <= cost ${order.cost}`);
  const density = H / order.size;
  if (H < P.minHeadroom) return pass(`hold fire: headroom ${H} < ${P.minHeadroom}`);
  if (density < P.minDensity) return pass(`density ${f2(density)} headroom/CU < ${P.minDensity}`);
  let shade = P.shade;
  const coverage = left / me.ordersLeft;
  if (P.tightShade !== undefined) {
    if (coverage >= P.looseCoverage) shade = P.looseShade;
    else if (coverage < P.tightCoverage) shade = P.tightShade;
  }
  const margin = clampMargin(order, Math.round(H * shade));
  return bidAt(order.cost + margin, `sniper: headroom ${H}, density ${f2(density)} -> shade ${pct(shade)} = +${margin}`);
}

// ---- 3. Cluster Router: seeded home district on the map, cheap inside, premium outside ----
function clusterRouter(state) {
  const { order, me, seed } = state;
  const H = order.ceiling - order.cost;
  const left = me.capacityLeft;
  const ordersLeft = me.ordersLeft;
  if (left < order.size) return pass(`capacity ${left} < size ${order.size}`);
  if (H < 1) return pass(`unwinnable: ceiling ${order.ceiling} <= cost ${order.cost}`);
  const home = hashSeed(seed, 11) % 4;
  const homeName = DISTRICT_NAMES[home];
  const hits = (order.pickup.zone === home ? 1 : 0) + (order.dropoff.zone === home ? 1 : 0);
  const coverage = left / ordersLeft;
  if (hits === 2) {
    const margin = clampMargin(order, Math.round(H * CLUSTER_PARAMS.homeShade));
    return bidAt(order.cost + margin, `home district ${homeName}, both stops: shade ${pct(CLUSTER_PARAMS.homeShade)} of ${H} = +${margin}`);
  }
  if (hits === 1) {
    const margin = clampMargin(order, Math.round(H * CLUSTER_PARAMS.oneShade));
    return bidAt(order.cost + margin, `home district ${homeName}, one stop: shade ${pct(CLUSTER_PARAMS.oneShade)} of ${H} = +${margin}`);
  }
  if (ordersLeft <= CLUSTER_PARAMS.overflowOrders && left >= ordersLeft * CLUSTER_PARAMS.overflowCoverage) {
    const margin = clampMargin(order, Math.round(H * CLUSTER_PARAMS.overflowShade));
    return bidAt(order.cost + margin, `overflow run outside ${homeName}: ${left} CU for ${ordersLeft} orders -> +${margin}`);
  }
  if (H >= CLUSTER_PARAMS.outsideMinHeadroom && coverage >= CLUSTER_PARAMS.outsideMinCoverage) {
    const margin = clampMargin(order, Math.round(H * CLUSTER_PARAMS.outsideShade));
    return bidAt(order.cost + margin, `outside ${homeName} premium: headroom ${H} >= ${CLUSTER_PARAMS.outsideMinHeadroom}, coverage ${f2(coverage)} -> +${margin}`);
  }
  return pass(`outside home district ${homeName} (${order.pickup.district}->${order.dropoff.district}): headroom ${H}, coverage ${f2(coverage)}`);
}

// ---- 4. Risk-Aware Hedger: keep a capacity reserve, bid a hedged 45% margin ----
function riskHedger(state) {
  const { order, me } = state;
  const H = order.ceiling - order.cost;
  const left = me.capacityLeft;
  if (left < order.size) return pass(`capacity ${left} < size ${order.size}`);
  if (H < 1) return pass(`unwinnable: ceiling ${order.ceiling} <= cost ${order.cost}`);
  const future = me.ordersLeft - 1;
  const reserve = Math.min(left, Math.round(future * HEDGER_PARAMS.reserveRate));
  if (left - order.size < reserve) return pass(`hedge reserve ${reserve} CU would drop (have ${left}, need ${order.size})`);
  if (H < HEDGER_PARAMS.minHeadroom) return pass(`hedged risk: headroom ${H} < ${HEDGER_PARAMS.minHeadroom}`);
  const margin = clampMargin(order, Math.floor(H * HEDGER_PARAMS.shade));
  return bidAt(order.cost + margin, `hedged: shade ${pct(HEDGER_PARAMS.shade)} of ${H} = +${margin}, reserve ${reserve} CU kept`);
}

// ---- 5. Adaptive Hybrid v1.0 / v2.0: coverage bands, momentum shading, endgame release ----
function adaptiveHybrid(state, P) {
  const { order, me, history } = state;
  const H = order.ceiling - order.cost;
  const left = me.capacityLeft;
  const ordersLeft = me.ordersLeft;
  if (left < order.size) return pass(`capacity ${left} < size ${order.size}`);
  if (H < 1) return pass(`unwinnable: ceiling ${order.ceiling} <= cost ${order.cost}`);
  if (ordersLeft <= P.endgameOrders) {
    const slack = left - order.size * (ordersLeft - 1);
    const shade = slack > 0 ? P.endgameShade : P.endgameEagerShade;
    const margin = clampMargin(order, Math.round(H * shade));
    return bidAt(order.cost + margin, `endgame: ${ordersLeft} orders left, ${left} CU (slack ${slack}) -> shade ${pct(shade)} of ${H} = +${margin}`);
  }
  const coverage = left / ordersLeft;
  let shade;
  if (coverage >= P.abundantCoverage) shade = P.shadeAbundant;
  else if (coverage >= P.balancedCoverage) shade = P.shadeBalanced;
  else if (coverage >= P.criticalCoverage) shade = P.shadeScarce;
  else shade = P.shadeCritical;
  if (coverage < P.balancedCoverage && H < P.scarceMinHeadroom) return pass(`selective: coverage ${f2(coverage)} CU/order, headroom ${H} < ${P.scarceMinHeadroom}`);
  if (shade > 0.25 && H / order.size < P.minDensity) return pass(`density ${f2(H / order.size)} headroom/CU too thin at ${pct(shade)} shade`);
  if (shade > 0.25 && H < P.thinHeadroom) return pass(`headroom ${H} < ${P.thinHeadroom}`);
  const recent = history.slice(-P.momentumWindow).filter((h) => h.bid !== null && h.valid);
  let momentumNote = '';
  if (recent.length >= 3) {
    const winRate = recent.filter((h) => h.won).length / recent.length;
    const delta = P.momentum * (winRate - 0.5) * 2;
    shade += delta;
    momentumNote = `, momentum ${winRate > 0.5 ? '+' : ''}${pct(delta).replace('%', '')}pp`;
  }
  shade = Math.min(0.85, Math.max(0.06, shade));
  const margin = clampMargin(order, Math.round(H * shade));
  return bidAt(order.cost + margin, `coverage ${f2(coverage)} CU/order -> shade ${pct(shade)}${momentumNote} of ${H} = +${margin}`);
}

// ---- 6. Zufall-Fix: seeded pseudo-random pass roll and shade ----
function zufallFix(state) {
  const { order, me, seed } = state;
  const H = order.ceiling - order.cost;
  if (me.capacityLeft < order.size) return pass(`capacity ${me.capacityLeft} < size ${order.size}`);
  if (H < 1) return pass(`unwinnable: ceiling ${order.ceiling} <= cost ${order.cost}`);
  const h = hashSeed(seed ^ Math.imul(order.index, 2654435761), me.seat.charCodeAt(0));
  if (h % 100 < ZUFALL_PARAMS.passPercent) return pass(`zufall roll ${h % 100} < ${ZUFALL_PARAMS.passPercent}: pass`);
  const shade = ZUFALL_PARAMS.shadeMin + ((h >>> 8) % (ZUFALL_PARAMS.shadeMax - ZUFALL_PARAMS.shadeMin + 1));
  const margin = clampMargin(order, Math.floor(H * shade / 100));
  return bidAt(order.cost + margin, `zufall shade ${shade}% of ${H} headroom = +${margin}`);
}

// Deterministic integer hash for bots (seed, salt).
function hashSeed(a, b) {
  let h = (Math.imul((a >>> 0) + 0x7ed55d16, 0x85ebca6b) ^ Math.imul((b | 0) + 0x165667b1, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12; h = Math.imul(h, 0x297a2d39) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}

const STRATEGIES = {
  'greedy-express': greedyExpress,
  'auction-sniper': (state) => auctionSniper(state, SNIPER_V1_PARAMS),
  'cluster-router': clusterRouter,
  'risk-hedger': riskHedger,
  'adaptive-hybrid': (state) => adaptiveHybrid(state, ADAPTIVE_V1_PARAMS),
  'zufall-fix': zufallFix,
  'auction-sniper-v2': (state) => auctionSniper(state, SNIPER_V2_PARAMS),
  'adaptive-hybrid-v2': (state) => adaptiveHybrid(state, ADAPTIVE_V2_PARAMS),
};

/** Run one built-in bot's strategy: decideBid(botId, state) -> { bid, note }. */
export function decideBid(botId, state) {
  const fn = STRATEGIES[botId];
  if (!fn) return pass(`unknown bot: ${botId}`);
  return fn(state);
}
