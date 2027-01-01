/**
 * Runtime overrides for balance measurements. Values live only in the measuring thread,
 * game files stay untouched.
 *
 * {
 *   parts:            { wpn008: { damage: 20 } },        // values as written in js/data/parts.js
 *   bossParts:        { 3: { 'R-Arm': 'wpn005' } },      // boss loadout in js/data/arenas.js
 *   rewardMultiplier: { 4: 2.4 },
 *   winsRequired:     { 5: 2 },                          // at most the value in arenas.js
 *   marketWeight:     { episch: 8 },                     // js/config/rarity.js
 *   ai:    'full' | 'blind' | 'nodash',                  // see balanceStrategies.mjs
 *   human: 'full' | 'blind',
 * }
 */
import { ALL_PARTS } from '../js/data/parts.js';
import { RARITY_CONFIG } from '../js/config/rarity.js';
import { getSlotHpMultiplier } from '../js/data/weaponEffectiveness.js';
import { getArenaById } from '../js/data/arenas.js';
import { buildBossRobot } from '../js/services/progression.js';
import { setStrategyKnowledge } from './balanceStrategies.mjs';

const STAT_KEYS = ['damage', 'cooldown', 'hp', 'dodge', 'speed', 'energyCost', 'energyGen', 'maxEnergy'];
let active = {};

function findPart(id) {
    const part = ALL_PARTS.find((p) => p.id === id);
    if (!part) throw new Error(`Unknown part: ${id}`);
    return part;
}

// Writes the values into the shared game data and notes in `undo` how to take each back
function write(overrides, undo) {
    for (const [id, changes] of Object.entries(overrides.parts || {})) {
        const part = findPart(id);
        const { stats, cost, special } = part;
        const hadSpecial = 'special' in part;
        undo.push(() => {
            Object.assign(part, { stats, cost });
            if (hadSpecial) part.special = special;
            else delete part.special;
        });
        part.stats = { ...stats };
        for (const [key, value] of Object.entries(changes)) {
            if (key === 'cost') part.cost = value;
            else if (key === 'special') part.special = { ...special, value };
            else if (!STAT_KEYS.includes(key)) throw new Error(`Unknown stat: ${key}`);
            else part.stats[key] = key === 'hp' ? Math.round(value * getSlotHpMultiplier(part.slot)) : value;
        }
    }
    for (const [rarity, weight] of Object.entries(overrides.marketWeight || {})) {
        const entry = RARITY_CONFIG[rarity];
        if (!entry) throw new Error(`Unknown rarity: ${rarity}`);
        const previous = entry.marketWeight;
        undo.push(() => { entry.marketWeight = previous; });
        entry.marketWeight = weight;
    }
    for (const id of Object.values(overrides.bossParts || {}).flatMap((slots) => Object.values(slots))) {
        findPart(id);
    }
    for (const [arenaId, wins] of Object.entries(overrides.winsRequired || {})) {
        if (wins > getArenaById(Number(arenaId)).winsRequired) {
            throw new Error('winsRequired can only be lowered');
        }
    }
}

/**
 * Applies the overrides and returns a function that restores the previous values.
 * Invalid overrides change nothing.
 */
export function applyOverrides(overrides = {}) {
    const undo = [];
    const revert = () => undo.splice(0).reverse().forEach((fn) => fn());
    try {
        write(overrides, undo);
    } catch (error) {
        revert();
        throw error;
    }
    const previous = active;
    active = overrides;
    setStrategyKnowledge(overrides);
    return () => {
        revert();
        active = previous;
        setStrategyKnowledge(previous);
    };
}

/** The boss robot of the game, with the loadout changes of the active overrides. */
export function buildMeasuredBoss(arenaId) {
    const robot = buildBossRobot(arenaId, ALL_PARTS);
    for (const [slot, id] of Object.entries(active.bossParts?.[arenaId] || {})) {
        const part = findPart(id);
        robot[slot] = { ...structuredClone(part), instanceId: `boss_${arenaId}-${slot}`, currentHP: part.stats.hp };
    }
    return robot;
}

export function getRewardFactor(arenaId) {
    const value = active.rewardMultiplier?.[arenaId];
    return value === undefined ? 1 : value / getArenaById(arenaId).rewardMultiplier;
}

/** Arena wins to credit on first entry so that only `winsRequired` fights remain. */
export function getWinsHeadStart(arenaId) {
    const value = active.winsRequired?.[arenaId];
    return value === undefined ? 0 : getArenaById(arenaId).winsRequired - value;
}
