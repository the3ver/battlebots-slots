/**
 * Which price of an owned part counts. Saves store the price paid on every part, and
 * catalog prices change between versions.
 */
import { ALL_PARTS } from '../data/parts.js';

const CATALOG = new Map(ALL_PARTS.map((p) => [p.id, p]));

/** Current price, for bot strength (matchmaking, rewards) and for "best part first". */
export function listPrice(item) {
    return CATALOG.get(item?.id)?.cost ?? (item?.cost || 0);
}

/**
 * Price that selling and repairing are based on: the lower of paid and current price.
 * So a part never sells for more than was paid, nor for more than a new one would.
 */
export function resaleBasis(item) {
    return Math.min(item.cost, CATALOG.get(item.id)?.cost ?? item.cost);
}
