/**
 * Boss 1 against a beginner, with the bots the beginner runs actually bring to their first
 * boss fight (after the arena wins that unlock it).
 */
import { getArenaById } from '../js/data/arenas.js';
import { buildMeasuredBoss } from './balanceOverrides.mjs';
import { buildRobotFromIds, runBossFight, median } from './balanceLadder.mjs';

export const BEGINNER_BOSS_RANGE = Object.freeze([10, 30]);
const FIGHTS_PER_BOT = 6;

export function firstBossBots(runs) {
    return runs.map((run) => run.fightLog.find((f) => f.isBoss)?.bot).filter(Boolean);
}

/** One pool task: wins of some bots against boss 1. */
export function measureBeginnerBoss(bots, firstSeed) {
    const { windupMs } = getArenaById(1).boss;
    let wins = 0;
    let fights = 0;
    bots.forEach((ids, i) => {
        for (let k = 0; k < FIGHTS_PER_BOT; k++) {
            const res = runBossFight(buildRobotFromIds(ids, 'p'), buildMeasuredBoss(1), firstSeed + i * FIGHTS_PER_BOT + k,
                { windupMs, strategy: 'beginner' });
            if (res.won) wins++;
            fights++;
        }
    });
    return { wins, fights };
}

export async function runBeginnerBoss(pool, runs, { overrides } = {}) {
    const bots = firstBossBots(runs);
    const tasks = [];
    for (let i = 0; i < bots.length; i += 10) {
        tasks.push(pool.run({ type: 'beginnerBoss', bots: bots.slice(i, i + 10), firstSeed: 40_000 + i * FIGHTS_PER_BOT, overrides }));
    }
    const parts = await Promise.all(tasks);
    const wins = parts.reduce((s, p) => s + p.wins, 0);
    const fights = parts.reduce((s, p) => s + p.fights, 0);
    const toBoss = runs.map((r) => r.fightsToBoss1 ?? Infinity).sort((a, b) => a - b);
    return {
        runs: runs.length,
        bots: bots.length,
        fights,
        winPct: (wins / fights) * 100,
        medianFights: median(toBoss),
        p90Fights: toBoss[Math.floor(toBoss.length * 0.9)],
    };
}

export function beginnerBossChecks({ bots, winPct }) {
    const [min, max] = BEGINNER_BOSS_RANGE;
    return [{
        name: `Boss 1: Anfänger mit Bot nach 5 Siegen (${bots} Läufe) ${min}..${max}%`,
        ok: winPct >= min && winPct <= max,
        value: `${winPct.toFixed(1)}%`,
    }];
}
