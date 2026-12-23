// BotArena duel-log export, import and verification (format botarena.duel/1).
//   exportDuelJson(duel)      pretty JSON text of the complete log (orders, both playings, every bid)
//   verifyDuelLogJson(log)    shape + hash + re-simulation check; returns the rebuilt duel when it passes
//   importDuelJson(text)      parse + verify text pasted or loaded from a .json file
//   duelFileName(duel)        stable file name for the download
import { createDuel, verifyDuelLog, RULES, hashDuelLog } from './engine.js';
import { botById } from './bots.js';

/** Pretty-printed, complete duel log. Deterministic: the same duel always exports byte-identical text. */
export function exportDuelJson(duel) {
  return `${JSON.stringify(duel, null, 2)}\n`;
}

/** Download file name carrying seed and both bot ids. */
export function duelFileName(duel) {
  return `botarena-seed${duel.seed}-${duel.bots.X}-vs-${duel.bots.Y}.json`;
}

/** Rebuild a duel from seed + bot ids with the real engine (the "same seed, same bots" replay). */
export function rebuildDuel(botX, botY, seed) {
  return createDuel(botX, botY, seed);
}

/**
 * Verify a parsed log object. Unknown bot ids can still pass the hash check, but only built-in bots
 * can be re-simulated from the seed. Returns { ok, hashOk, replayOk, error, log, rebuilt, message }.
 */
export function verifyDuelLogJson(log) {
  const known = log && log.bots && botById(log.bots.X) && botById(log.bots.Y);
  const rebuild = known ? (x, y, seed) => createDuel(x, y, seed) : undefined;
  const check = verifyDuelLog(log, rebuild);
  if (check.error) return { ...check, ok: false, log, rebuilt: null, message: check.error };
  if (!check.hashOk) {
    return { ...check, ok: false, log, rebuilt: null, message: `hash mismatch: log says ${String(log.hash)}, content hashes to ${check.recomputed}` };
  }
  if (check.replayOk === false) {
    return { ...check, ok: false, log, rebuilt: null, message: 're-simulation from seed differs from this log (the content was not produced by the built-in bots)' };
  }
  if (!known) {
    return { ...check, log, rebuilt: null, message: `hash verified; replay skipped because ${!botById(log.bots.X) ? log.bots.X : log.bots.Y} is not a built-in bot` };
  }
  const rebuilt = rebuild(log.bots.X, log.bots.Y, log.seed);
  return {
    ...check, ok: true, log, rebuilt,
    message: `hash verified and re-simulation from seed ${log.seed} produced the identical log (${rebuilt.hash})`,
  };
}

/** Parse and verify JSON text. Never throws: failures come back as { ok: false, error }. */
export function importDuelJson(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { ok: false, hashOk: false, replayOk: false, error: `not valid JSON: ${err instanceof Error ? err.message : 'parse error'}`, log: null, rebuilt: null, message: 'not valid JSON' };
  }
  const result = verifyDuelLogJson(parsed);
  return result.ok ? result : { ...result, error: result.message };
}

/** Fresh check of one duel (shape, stored hash, re-simulation) for the replay screen badges. */
export function checkDuel(duel) {
  const known = botById(duel.bots.X) && botById(duel.bots.Y);
  const hashOk = hashDuelLog(duel) === duel.hash;
  const rebuilt = known ? createDuel(duel.bots.X, duel.bots.Y, duel.seed) : null;
  const replayOk = rebuilt ? rebuilt.hash === duel.hash : null;
  return { hashOk, replayOk, format: RULES.format, rebuilt };
}
