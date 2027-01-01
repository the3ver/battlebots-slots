/**
 * Win share per part between full robots of equal total value. Both sides are played by the
 * simulated human (category targeting, reaction delay, dash), each pair of robots fights
 * twice with swapped sides. A part that costs more leaves less for the other four slots, so
 * the share says whether it is worth its price.
 */
import { ALL_PARTS } from '../js/data/parts.js';
import { createBattle, step } from '../js/services/battleSim.js';
import { chooseStrategyInputs } from './balanceStrategies.mjs';
import { buildRobotFromIds, isStarved } from './balanceLadder.mjs';
import { judgeWinShare, meanInterval } from './balanceStats.mjs';

export const PART_BUDGETS = Object.freeze([150, 320, 650, 1150, 2050]); // recommended arena power
export const BUDGET_TOLERANCE = 0.05;
// A part is measured in a budget if it costs this share of it; above that the rest is junk
export const PRICE_SHARE = Object.freeze({ min: 0.025, max: 0.4 });
const MAX_TICKS = 4000;

export function budgetsForPart(part) {
    return PART_BUDGETS.filter((b) => part.cost >= b * PRICE_SHARE.min && part.cost <= b * PRICE_SHARE.max);
}

const cache = new Map();
const cached = (key, build) => {
    if (!cache.has(key)) cache.set(key, build());
    return cache.get(key);
};

/** All sensible full robots inside the budget window: two weapons, torso, legs, core. */
export function buildsForBudget(budget, parts = ALL_PARTS) {
    const of = (slot) => parts.filter((p) => p.slot === slot);
    const arms = of('Arm');
    const builds = [];
    for (let i = 0; i < arms.length; i++) {
        for (let j = i; j < arms.length; j++) {
            for (const core of of('Energie')) {
                // Same rule as the simulated shopper: no weapon its core cannot feed
                const robot = { Energie: core };
                if (isStarved(arms[i], robot) || isStarved(arms[j], robot)) continue;
                for (const torso of of('Rumpf')) {
                    for (const legs of of('Beine')) {
                        const cost = arms[i].cost + arms[j].cost + torso.cost + legs.cost + core.cost;
                        if (Math.abs(cost - budget) <= budget * BUDGET_TOLERANCE) {
                            builds.push([arms[i].id, arms[j].id, torso.id, legs.id, core.id]);
                        }
                    }
                }
            }
        }
    }
    return builds;
}

const toRobot = ([l, r, torso, legs, core], prefix) =>
    buildRobotFromIds({ 'L-Arm': l, 'R-Arm': r, Rumpf: torso, Beine: legs, Energie: core }, prefix);

function fight(a, b, seed) {
    const sim = createBattle({ robotA: toRobot(a, 'a'), robotB: toRobot(b, 'b'), seed });
    while (!sim.ended && sim.tick < MAX_TICKS) {
        step(sim, {
            a: chooseStrategyInputs(sim, 'a', 'category_human'),
            b: chooseStrategyInputs(sim, 'b', 'category_human'),
        });
    }
    return sim.result?.winner ?? null;
}

function hashSeed(text) {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
}

function randomFrom(seed) {
    let a = seed;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Everything buildsForBudget reads: overrides may change any of it
const buildSetKey = (budget) => `${budget}:${ALL_PARTS
    .map((p) => [p.cost, p.stats?.energyCost, p.stats?.cooldown, p.stats?.energyGen].join('/'))
    .join()}`;

/**
 * One score per robot pair: share of the decided fights won by the robot with the part.
 * Another `salt` draws other robot pairs and fights.
 */
export function measurePartInBudget(partId, budget, pairs, salt = '') {
    const key = buildSetKey(budget);
    const builds = cached(key, () => buildsForBudget(budget));
    const [own, other] = cached(`${key}:${partId}`, () => {
        const has = builds.filter((b) => b.includes(partId));
        return [has, builds.filter((b) => !b.includes(partId))];
    });
    const scores = [];
    if (own.length === 0 || other.length === 0) return { partId, budget, scores, fights: 0, draws: 0 };

    const random = randomFrom(hashSeed(`${partId}:${budget}${salt && `:${salt}`}`));
    const pick = (list) => list[Math.floor(random() * list.length)];
    let draws = 0;
    for (let i = 0; i < pairs; i++) {
        const mine = pick(own);
        const theirs = pick(other);
        const seed = Math.floor(random() * 0xFFFFFFFF);
        const results = [fight(mine, theirs, seed), fight(theirs, mine, seed)];
        const wins = (results[0] === 'a') + (results[1] === 'b');
        const decided = results.filter(Boolean).length;
        draws += 2 - decided;
        if (decided > 0) scores.push(wins / decided);
    }
    return { partId, budget, scores, fights: pairs * 2, draws };
}

/** Cells of all budgets to one row per part. */
export function summarizeParts(cells, parts = ALL_PARTS, { comparisons } = {}) {
    const rows = parts
        .map((part) => {
            const own = cells.filter((c) => c.partId === part.id && c.scores.length > 0);
            const total = meanInterval(own.flatMap((c) => c.scores));
            return {
                part,
                ...total,
                fights: own.reduce((s, c) => s + c.fights, 0),
                draws: own.reduce((s, c) => s + c.draws, 0),
                byBudget: Object.fromEntries(own.map((c) => [c.budget, meanInterval(c.scores).mean])),
            };
        })
        .filter((row) => row.n > 0);
    // Without a given number every measured part is one comparison
    const family = comparisons ?? rows.length;
    return rows.map((row) => ({
        ...row,
        uncorrected: judgeWinShare(row),
        verdict: judgeWinShare(row, { comparisons: family }),
    }));
}
