// Canvas renderer for the BotArena city map (16 x 10 intersections, 4 districts, 2 depots).
// drawCityMap(canvas, view) paints district blocks, streets, completed drop-offs, the active
// order's pickup/drop-off markers, the winner's glowing street route and both couriers.
// view = { duel, trajectories, cursor (completed ticks 0..60), anim: { index, progress } | null }
import { MAP, DEPOT_NODE, nodeXY, seatTrajectories, tickRoute, routePoints, pointAlong, hash32, pathLength } from './engine.js';

const SEAT = { A: '#35e0ff', B: '#ffb347' };
const BLOCK_FILLS = ['#0c1830', '#0e1b36', '#0b152a', '#101e3a', '#0d1932'];
const DISTRICT_RGB = ['53,224,255', '210,168,255', '126,231,135', '255,179,71'];
const DISTRICT_TAGS = [['NW', 'HARBOR'], ['NE', 'MIDTOWN'], ['SW', 'FOUNDRY'], ['SE', 'DOCKS']];
const MONO = '"Cascadia Mono", Consolas, "Courier New", monospace';
const SANS = '"Segoe UI", system-ui, Arial, sans-serif';

function gx(col) { return MAP.marginX + col * ((MAP.width - 2 * MAP.marginX) / (MAP.cols - 1)); }
function gy(row) { return MAP.marginY + row * ((MAP.height - 2 * MAP.marginY) / (MAP.rows - 1)); }
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y); ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr); ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h); ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr); ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function tracePolyline(ctx, points) {
  ctx.beginPath();
  points.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
}

/** First portion (by length) of a polyline, ending at fraction t. */
function partialPath(points, t) {
  if (!points || points.length === 0) return [];
  if (t >= 1) return points;
  if (t <= 0) return [points[0]];
  const want = pathLength(points) * t;
  let left = want;
  const out = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (left >= seg) { out.push(b); left -= seg; } else {
      const k = seg === 0 ? 0 : left / seg;
      out.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
      break;
    }
  }
  return out;
}

/** Resolve which tick is on screen and where the couriers stand for this frame. */
function frameState(view) {
  const { duel, trajectories: traj, cursor, anim } = view;
  const index = anim ? anim.index : Math.max(0, Math.min(59, cursor - 1));
  const progress = anim ? Math.max(0, Math.min(1, anim.progress)) : 1;
  const pending = !anim && cursor === 0;
  const trailCount = anim ? anim.index : cursor;
  const tick = duel.playings[Math.floor(index / 30)].ticks[index % 30];
  const route = tickRoute(duel, tick, traj);
  const depotA = nodeXY(DEPOT_NODE.A);
  const depotB = nodeXY(DEPOT_NODE.B);
  let posA = nodeXY(traj.A[index]);
  let posB = nodeXY(traj.B[index]);
  let moving = null;
  if (pending) { posA = depotA; posB = depotB; } else if (tick.winner === 'A' && route.legA) {
    posA = pointAlong(route.legA, progress); posB = nodeXY(traj.B[index]); moving = progress < 1 ? 'A' : null;
  } else if (tick.winner === 'B' && route.legB) {
    posA = nodeXY(traj.A[index]); posB = pointAlong(route.legB, progress); moving = progress < 1 ? 'B' : null;
  }
  return { index, tick, route, progress, pending, trailCount, posA, posB, moving };
}

function drawBlocks(ctx, seed) {
  const inset = 14;
  for (let r = 0; r < MAP.rows - 1; r += 1) {
    for (let c = 0; c < MAP.cols - 1; c += 1) {
      const x0 = gx(c) + inset;
      const y0 = gy(r) + inset;
      const x1 = gx(c + 1) - inset;
      const y1 = gy(r + 1) - inset;
      const bw = x1 - x0;
      const bh = y1 - y0;
      const h0 = hash32(c + 3, r + 5, seed & 0xffff);
      ctx.fillStyle = BLOCK_FILLS[h0 % BLOCK_FILLS.length];
      roundRect(ctx, x0, y0, bw, bh, 3.5);
      ctx.fill();
      const zx = c + 0.5 < (MAP.cols - 1) / 2 ? 0 : 1;
      const zy = r + 0.5 < (MAP.rows - 1) / 2 ? 0 : 1;
      const zone = zx + zy * 2;
      // deterministic lit windows
      const lights = 2 + (h0 % 3);
      for (let k = 0; k < lights; k += 1) {
        const h1 = hash32(c * 31 + k, r * 17 + 1, 9);
        const h2 = hash32(c * 13 + k, r * 29 + 7, 4);
        const wx = x0 + 4 + ((h1 & 1023) / 1023) * (bw - 8);
        const wy = y0 + 4 + ((h2 & 1023) / 1023) * (bh - 8);
        const warm = (h1 >>> 12) % 4 === 0;
        ctx.fillStyle = warm ? 'rgba(255,228,160,0.62)' : `rgba(${DISTRICT_RGB[zone]},0.58)`;
        ctx.beginPath();
        ctx.arc(wx, wy, 1.5 + ((h2 >>> 12) % 3) * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawStreets(ctx) {
  ctx.save();
  ctx.fillStyle = '#101c31';
  for (let r = 0; r < MAP.rows; r += 1) ctx.fillRect(gx(0) - 22, gy(r) - 8, gx(MAP.cols - 1) - gx(0) + 44, 16);
  for (let c = 0; c < MAP.cols; c += 1) ctx.fillRect(gx(c) - 8, gy(0) - 22, 16, gy(MAP.rows - 1) - gy(0) + 44);
  ctx.strokeStyle = 'rgba(130,160,215,0.20)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([8, 12]);
  ctx.beginPath();
  for (let r = 0; r < MAP.rows; r += 1) { ctx.moveTo(gx(0) - 14, gy(r)); ctx.lineTo(gx(MAP.cols - 1) + 14, gy(r)); }
  for (let c = 0; c < MAP.cols; c += 1) { ctx.moveTo(gx(c), gy(0) - 14); ctx.lineTo(gx(c), gy(MAP.rows - 1) + 14); }
  ctx.stroke();
  ctx.setLineDash([]);
  // intersections: small studs
  ctx.fillStyle = 'rgba(150,180,230,0.16)';
  for (let r = 0; r < MAP.rows; r += 1) for (let c = 0; c < MAP.cols; c += 1) ctx.fillRect(gx(c) - 1.5, gy(r) - 1.5, 3, 3);
  ctx.restore();
}

function drawDistricts(ctx) {
  const halfW = MAP.width / 2;
  const halfH = MAP.height / 2;
  ctx.save();
  for (let z = 0; z < 4; z += 1) {
    const x = (z % 2) * halfW;
    const y = Math.floor(z / 2) * halfH;
    ctx.fillStyle = `rgba(${DISTRICT_RGB[z]},0.04)`;
    ctx.fillRect(x, y, halfW, halfH);
  }
  ctx.strokeStyle = 'rgba(140,170,220,0.12)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 8]);
  ctx.beginPath(); ctx.moveTo(halfW, 8); ctx.lineTo(halfW, MAP.height - 8); ctx.moveTo(8, halfH); ctx.lineTo(MAP.width - 8, halfH); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** District names, drawn above streets, trails and routes so nothing hides them (depots and couriers stay on top). */
function drawDistrictLabels(ctx) {
  ctx.save();
  ctx.font = `800 16px ${MONO}`;
  ctx.textBaseline = 'top';
  ctx.shadowColor = '#040913';
  ctx.shadowBlur = 5;
  for (let z = 0; z < 4; z += 1) {
    const right = z % 2 === 1;
    ctx.textAlign = right ? 'right' : 'left';
    ctx.fillStyle = `rgba(${DISTRICT_RGB[z]},0.78)`;
    const tx = right ? MAP.width - 14 : 14;
    const ty = z < 2 ? 10 : MAP.height - 28;
    ctx.fillText(`${DISTRICT_TAGS[z][0]} · ${DISTRICT_TAGS[z][1]}`, tx, ty);
  }
  ctx.restore();
}

function drawTrails(ctx, duel, trailCount) {
  ctx.save();
  for (let j = 0; j < trailCount; j += 1) {
    const t = duel.playings[Math.floor(j / 30)].ticks[j % 30];
    if (!t.winner) continue;
    const order = duel.orders[t.order - 1];
    const p = order.dropoff;
    const col = SEAT[t.winner];
    ctx.fillStyle = rgba(col, 0.42);
    ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgba(col, 0.30);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

function drawOrder(ctx, fs) {
  const { tick, route, progress, pending } = fs;
  const order = route.order;
  const pickup = order.pickup;
  const dropoff = order.dropoff;
  const won = tick.winner !== null && !pending;
  const glow = won ? SEAT[tick.winner] : '#c9d8f2';
  // remaining street leg pickup -> drop-off
  const leg = routePoints(order.pickup.node, order.dropoff.node, (order.parity + 1) % 2);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(214,228,255,0.34)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 7]);
  tracePolyline(ctx, leg);
  ctx.stroke();
  ctx.setLineDash([]);
  // winner travel route
  const winLeg = !pending && tick.winner === 'A' ? route.legA : !pending && tick.winner === 'B' ? route.legB : null;
  if (winLeg && winLeg.length > 0) {
    const col = SEAT[tick.winner];
    ctx.strokeStyle = rgba(col, 0.22);
    ctx.lineWidth = 8;
    tracePolyline(ctx, winLeg); ctx.stroke();
    const done = partialPath(winLeg, progress);
    if (done.length > 1) {
      ctx.shadowColor = col; ctx.shadowBlur = 16;
      ctx.strokeStyle = col; ctx.lineWidth = 3.6;
      tracePolyline(ctx, done); ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }
  // pickup marker
  ctx.fillStyle = '#0a1322';
  ctx.strokeStyle = 'rgba(190,208,240,0.85)';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(pickup.x, pickup.y, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(214,228,255,0.92)';
  ctx.font = `800 12px ${MONO}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('P', pickup.x, pickup.y + 0.5);
  // drop-off marker
  ctx.shadowColor = glow; ctx.shadowBlur = won ? 12 : 0;
  ctx.strokeStyle = glow;
  ctx.lineWidth = 2.6;
  ctx.fillStyle = '#0a1322';
  ctx.beginPath(); ctx.arc(dropoff.x, dropoff.y, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = glow;
  ctx.fillText('D', dropoff.x, dropoff.y + 0.5);
  ctx.restore();
}

function drawDepot(ctx, node, seat, labelAbove) {
  const p = nodeXY(node);
  const col = SEAT[seat];
  const s = 19;
  ctx.save();
  ctx.shadowColor = col; ctx.shadowBlur = 10;
  ctx.fillStyle = '#0a1426';
  roundRect(ctx, p.x - s, p.y - s, s * 2, s * 2, 6);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = col; ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.fillStyle = rgba(col, 0.92);
  ctx.font = `700 11px ${MONO}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`DEPOT ${seat}`, p.x, labelAbove ? p.y - s - 10 : p.y + s + 11);
  ctx.restore();
}

function drawCourier(ctx, pos, seat, moving) {
  const col = SEAT[seat];
  ctx.save();
  if (moving) {
    ctx.strokeStyle = rgba(col, 0.5);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(pos.x, pos.y, 21, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.shadowColor = col; ctx.shadowBlur = 18;
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(pos.x, pos.y, 12.5, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(pos.x, pos.y, 12.5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#04101c';
  ctx.font = `800 14px ${SANS}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(seat, pos.x, pos.y + 1);
  ctx.restore();
}

/** Draw one frame of the city map. Returns the resolved frame state (useful for tests). */
export function drawCityMap(canvas, view) {
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (!cssW || !cssH) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext('2d');
  const scale = Math.min(cssW / MAP.width, cssH / MAP.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);

  // backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, MAP.height);
  bg.addColorStop(0, '#081123');
  bg.addColorStop(1, '#050b17');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, MAP.width, MAP.height);
  drawDistricts(ctx);
  drawStreets(ctx);
  drawBlocks(ctx, view.duel.seed);

  const traj = view.trajectories || seatTrajectories(view.duel);
  const fs = frameState({ ...view, trajectories: traj });
  drawTrails(ctx, view.duel, fs.trailCount);
  drawOrder(ctx, fs);
  drawDistrictLabels(ctx);
  drawDepot(ctx, DEPOT_NODE.A, 'A', true);
  drawDepot(ctx, DEPOT_NODE.B, 'B', false);
  drawCourier(ctx, fs.posA, 'A', fs.moving === 'A');
  drawCourier(ctx, fs.posB, 'B', fs.moving === 'B');
  return fs;
}
