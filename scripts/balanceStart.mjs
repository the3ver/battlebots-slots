/**
 * The first fight of a new player: every battle ready bot that 100 C can buy, played like a
 * beginner (BEGINNER_TUNING) against the opponent the game builds in arena 1.
 */
import { ALL_PARTS } from '../js/data/parts.js';
import { getArenaById } from '../js/data/arenas.js';
import { createBattle, step } from '../js/services/battleSim.js';
import { generateArenaOpponent } from '../js/services/battleEngine.js';
import { chooseStrategyInputs, createAiStartDelays } from './balanceStrategies.mjs';
import { buildRobotFromIds, createMulberry32 } from './balanceLadder.mjs';

export const START_CREDITS = 100;
const MAX_TICKS = 4000;

/** All part choices up to `budget`: one or two weapons, every other slot filled or empty. */
export function listStartBuilds(budget = START_CREDITS, allParts = ALL_PARTS) {
    const inSlot = (slot) => allParts.filter((p) => p.slot === slot);
    const arms = inSlot('Arm');
    let builds = arms.flatMap((first, i) => [
        [first],
        ...arms.slice(i).map((second) => [first, second]),
    ]).map(([l, r]) => ({ parts: [l, r], ids: { 'L-Arm': l.id, 'R-Arm': r?.id ?? null } }));
    for (const slot of ['Rumpf', 'Beine', 'Energie']) {
        builds = builds.flatMap((build) => [null, ...inSlot(slot)].map((part) => ({
            parts: [...build.parts, part],
            ids: { ...build.ids, [slot]: part?.id ?? null },
        })));
    }
    return builds
        .map(({ parts, ids }) => ({ ids, cost: parts.reduce((sum, p) => sum + (p?.cost ?? 0), 0) }))
        .filter(({ cost }) => cost <= budget);
}

/** Win rate in percent of one start build over `fights` first fights. */
export function measureFirstFight(ids, fights) {
    const arena = getArenaById(1);
    let wins = 0;
    for (let seed = 1; seed <= fights; seed++) {
        const robot = buildRobotFromIds(ids, 'p');
        const opponent = generateArenaOpponent(robot, arena, ALL_PARTS, createMulberry32(seed));
        const sim = createBattle({ robotA: robot, robotB: opponent, seed });
        const startDelays = createAiStartDelays(sim, 'b', seed);
        while (!sim.ended && sim.tick < MAX_TICKS) {
            step(sim, {
                a: chooseStrategyInputs(sim, 'a', 'beginner'),
                b: chooseStrategyInputs(sim, 'b', 'ai', { startDelays, rookie: arena.rookie }),
            });
        }
        if (sim.result?.winner === 'a') wins++;
    }
    return (wins / fights) * 100;
}

// A few fights per build give the mean. The smallest value of so many noisy samples would
// be far too low, so the weakest builds of the first pass are measured again.
export const COARSE_FIGHTS = 40;
export const FINE_FIGHTS = 400;
export const FINE_BUILDS = 24;

/** Win rates of some start builds, one pool task. */
export function measureStartBuilds(builds, fights) {
    return builds.map(({ ids }) => ({ ids, winPct: measureFirstFight(ids, fights) }));
}

export function summarizeStartBuilds(results, remeasured) {
    const weakest = remeasured.reduce((min, r) => (r.winPct < min.winPct ? r : min));
    return {
        builds: results.length,
        minPct: weakest.winPct,
        weakest: weakest.ids,
        meanPct: results.reduce((sum, r) => sum + r.winPct, 0) / results.length,
    };
}

export function startChecks({ builds, minPct, meanPct }) {
    return [
        {
            name: `Erster Kampf (Anfänger, ${builds} Startaufbauten): jeder >= 50%`,
            ok: minPct >= 50,
            value: `${minPct.toFixed(1)}%`,
        },
        {
            name: 'Erster Kampf (Anfänger): Mittel 65..75%',
            ok: meanPct >= 65 && meanPct <= 75,
            value: `${meanPct.toFixed(1)}%`,
        },
    ];
}

/** Win rate per fight number of full runs played like a beginner (boss fights included). */
export function winRateByFight(runs, fights = 5) {
    return Array.from({ length: fights }, (_, i) => {
        const played = runs.map((run) => run.fightLog[i]).filter(Boolean);
        return (played.filter((fight) => fight.won).length / played.length) * 100;
    });
}
