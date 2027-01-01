/**
 * Which price of an owned part counts. Saves store the price paid on every part, and
 * catalog prices change between versions.
 */
import { CATALOG } from './catalog.js';

/** Current price, for bot strength (matchmaking, rewards) and for "best part first". */
export function listPrice(item) {
    return CATALOG.get(item?.id)?.cost ?? (item?.cost || 0);
}

/**
 * Price that selling and repairing are based on: the lower of paid and current price.
 * So a part never sells for more than was paid, nor for more than a new one would.
 * Saves may lack a price: then the current one counts, 0 for an unknown part.
 */
export function resaleBasis(item) {
    const current = CATALOG.get(item.id)?.cost;
    return Math.min(item.cost ?? current ?? 0, current ?? Infinity);
}
