import { GEAR_CAP, GEAR_ORDER, STAT_KEYS, nonnegative, statObject, zeros } from './constants.js';

/** @typedef {{id?: string, slot: string, bonus?: Partial<import('./constants.js').Stats>}} Item */

/** @param {(Item | null)[]} equippedItems */
export function gearBonus(equippedItems = []) {
  if (!Array.isArray(equippedItems)) throw new RangeError('Expected gear array');
  const itemsBySlot = new Map();
  for (const item of equippedItems) {
    if (item === null || item?.slot === 'outfit') continue;
    if (!GEAR_ORDER.includes(item?.slot)) throw new RangeError('Invalid gear slot');
    if (item.bonus === undefined) continue;
    if (!item.bonus || typeof item.bonus !== 'object' || Array.isArray(item.bonus)) throw new RangeError('Invalid gear bonus');
    const totals = itemsBySlot.get(item.slot) ?? zeros();
    STAT_KEYS.forEach((key, i) => {
      const value = Object.hasOwn(item.bonus, key) ? item.bonus[key] : 0;
      if (!nonnegative(value) || !Number.isFinite(totals[i] + value)) throw new RangeError('Invalid gear bonus');
      totals[i] += value;
    });
    itemsBySlot.set(item.slot, totals);
  }

  const total = zeros();
  const cut = {};
  const bySlot = {};
  let remaining = GEAR_CAP.total;
  for (const slot of GEAR_ORDER) {
    const requested = itemsBySlot.get(slot);
    if (!requested) continue;
    const applied = requested.map((value, i) => {
      const got = Math.min(value, Math.max(0, GEAR_CAP.perStat - total[i]), remaining);
      total[i] += got;
      remaining -= got;
      if (value > got) {
        const key = STAT_KEYS[i];
        const excess = (cut[key] ?? 0) + value - got;
        // Suppress arithmetic noise near the caps without rounding away small bonuses.
        if (excess > Number.EPSILON * 4) cut[key] = Number(excess.toPrecision(15));
      }
      return got;
    });
    bySlot[slot] = statObject(applied);
  }
  return { total: statObject(total), bySlot, cut, sum: Number((GEAR_CAP.total - remaining).toPrecision(15)), cap: { ...GEAR_CAP } };
}
