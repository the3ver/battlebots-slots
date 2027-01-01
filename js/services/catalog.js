/**
 * Reads saved parts with the values of today's catalog. Saves store every part with the
 * stats it had when it was bought; nothing here writes them back.
 */
import { ALL_PARTS } from '../data/parts.js';

export const CATALOG = new Map(ALL_PARTS.map((p) => [p.id, p]));

/**
 * The part as it counts today. Kept from the save: instance, current HP, paid price and
 * maximum HP (current HP is measured against it; parts older than 1.3.8 have far less).
 * The emergency loaner and unknown parts stay as saved.
 */
export function currentPart(item) {
    const part = item && !item.loaner && CATALOG.get(item.id);
    if (!part) return item;
    const { name, type, slot, rarity, category, setName, special, stats } = part;
    return {
        ...item,
        name, type, slot, rarity, category, setName, special,
        ...(stats && { stats: { ...stats, hp: item.stats?.hp ?? stats.hp } }),
    };
}

/** All slots of a robot through currentPart. */
export function currentRobot(robot) {
    return Object.fromEntries(Object.entries(robot || {}).map(([slot, item]) => [slot, currentPart(item)]));
}
