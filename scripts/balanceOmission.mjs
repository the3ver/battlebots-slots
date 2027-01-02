/**
 * Leaving a part out must not pay off in normal fights from arena 2 on: skilled play, each
 * build against the same build without one part. The opponent is the one the game builds.
 */
import { ALL_PARTS } from '../js/data/parts.js';
import { getArenaById } from '../js/data/arenas.js';
import { createBattle, step } from '../js/services/battleSim.js';
import { generateArenaOpponent } from '../js/services/battleEngine.js';
import { chooseStrategyInputs, createAiStartDelays } from './balanceStrategies.mjs';
import { BOSS_MATCHUP_BUILDS, buildRobotFromIds, createMulberry32 } from './balanceLadder.mjs';

export const OMISSION_ARENAS = Object.freeze([2, 3, 4, 5]);
export const OMITTED_SLOTS = Object.freeze(['R-Arm', 'Rumpf', 'Beine', 'Energie']);
export const MAX_GAIN = 10;
const COARSE_FIGHTS = 100;
// Of many noisy pairs some look far better by chance: every pair above this is measured
// again with more fights and other seeds, and only that value counts
const RECHECK_ABOVE = 5;
const FINE_FIGHTS = 800;
const FINE_SEED = 100_001;
const MAX_TICKS = 4000;

/** `count` random full builds worth what the arena allows, plus half as many with a gap. */
export function listOmissionBases(arenaId, count) {
    const { powerRange } = getArenaById(arenaId);
    const rng = createMulberry32(arenaId * 977);
    const inSlot = (slot) => ALL_PARTS.filter((p) => p.slot === slot);
    const pools = { 'L-Arm': inSlot('Arm'), 'R-Arm': inSlot('Arm'), Rumpf: inSlot('Rumpf'), Beine: inSlot('Beine'), Energie: inSlot('Energie') };
    const draw = () => {
        for (;;) {
            const picks = Object.entries(pools).map(([slot, pool]) => [slot, pool[Math.floor(rng() * pool.length)]]);
            const value = picks.reduce((sum, [, part]) => sum + part.cost, 0);
            if (value >= powerRange.min && value <= powerRange.max) {
                return Object.fromEntries(picks.map(([slot, part]) => [slot, part.id]));
            }
        }
    };
    const full = Array.from({ length: count }, draw);
    const gapped = Array.from({ length: Math.ceil(count / 2) }, (_, i) =>
        ({ ...draw(), [OMITTED_SLOTS[i % OMITTED_SLOTS.length]]: null }));
    return [...full, ...gapped];
}

/** Win rate in percent of one build over `fights` normal fights in the arena. */
export function measureBuild(ids, arenaId, fights, firstSeed = 1) {
    const arena = getArenaById(arenaId);
    let wins = 0;
    for (let seed = firstSeed; seed < firstSeed + fights; seed++) {
        const robot = buildRobotFromIds(ids, 'p');
        const opponent = generateArenaOpponent(robot, arena, ALL_PARTS, createMulberry32(seed));
        const sim = createBattle({ robotA: robot, robotB: opponent, seed });
        const startDelays = createAiStartDelays(sim, 'b', seed);
        while (!sim.ended && sim.tick < MAX_TICKS) {
            step(sim, {
                a: chooseStrategyInputs(sim, 'a', 'category_human'),
                b: chooseStrategyInputs(sim, 'b', 'ai', { startDelays }),
            });
        }
        if (sim.result?.winner === 'a') wins++;
    }
    return (wins / fights) * 100;
}

/** One pool task. */
export function measureBuilds(jobs) {
    return jobs.map(({ ids, arenaId, fights, firstSeed }) => measureBuild(ids, arenaId, fights, firstSeed));
}

/**
 * The fixed test builds of every arena and `sample` random ones, each against itself without
 * one part. Returns per arena the largest gain for every omitted slot.
 */
export async function runOmission(pool, { sample, overrides } = {}) {
    const measure = async (jobs, chunk) => {
        const tasks = [];
        for (let i = 0; i < jobs.length; i += chunk) {
            tasks.push(pool.run({ type: 'builds', jobs: jobs.slice(i, i + chunk), overrides }));
        }
        return (await Promise.all(tasks)).flat();
    };
    return Promise.all(OMISSION_ARENAS.map(async (arenaId) => {
        const fixed = Object.values(BOSS_MATCHUP_BUILDS[arenaId]).map((b) => b.parts);
        const bases = [...fixed, ...listOmissionBases(arenaId, sample)];
        const pairs = bases.flatMap((ids) => OMITTED_SLOTS.filter((slot) => ids[slot])
            .map((slot) => ({ ids, slot, without: { ...ids, [slot]: null } })));
        const builds = [...bases, ...pairs.map((p) => p.without)];
        const rates = await measure(builds.map((ids) => ({ ids, arenaId, fights: COARSE_FIGHTS })), 8);
        pairs.forEach((pair, i) => {
            pair.from = rates[bases.indexOf(pair.ids)];
            pair.to = rates[bases.length + i];
        });
        const close = pairs.filter((p) => p.to - p.from > RECHECK_ABOVE);
        const again = await measure(close.flatMap((p) => [p.ids, p.without]
            .map((ids) => ({ ids, arenaId, fights: FINE_FIGHTS, firstSeed: FINE_SEED }))), 2);
        close.forEach((pair, i) => [pair.from, pair.to] = again.slice(2 * i, 2 * i + 2));

        const worst = Object.fromEntries(OMITTED_SLOTS.map((slot) => [slot, pairs
            .filter((p) => p.slot === slot)
            .reduce((max, p) => (p.to - p.from > max.to - max.from ? p : max))]));
        return {
            arenaId,
            pairs: pairs.length,
            fullPct: rates.slice(fixed.length, fixed.length + sample).reduce((s, v) => s + v, 0) / sample,
            worst,
        };
    }));
}

export function omissionChecks(results) {
    return results.map(({ arenaId, pairs, worst }) => {
        const [slot, pair] = Object.entries(worst)
            .reduce((max, entry) => (entry[1].to - entry[1].from > max[1].to - max[1].from ? entry : max));
        const gain = pair.to - pair.from;
        return {
            name: `Arena ${arenaId}: ein Teil weglassen bringt höchstens +${MAX_GAIN} Punkte (${pairs} Paare)`,
            ok: gain <= MAX_GAIN,
            value: `${gain >= 0 ? '+' : ''}${gain.toFixed(1)}pp ohne ${slot} (${pair.from.toFixed(0)}% -> ${pair.to.toFixed(0)}%)`,
        };
    });
}
