/**
 * The balance targets: all matchups, boss checks and ladder runs, measured on a worker pool.
 * Used by `npm run balance` and, with overrides, by `npm run balance:report`.
 */
import { ARENAS } from '../js/data/arenas.js';
import { beginnerBossChecks, runBeginnerBoss } from './balanceBoss1.mjs';
import { FIGHTS_PER_MAIN_PAIR, FIGHTS_PER_SIDE_PAIR, FIGHTS_PER_TIER, TIER_TEMPLATES } from './balanceMirror.mjs';
import {
    COARSE_FIGHTS, FINE_BUILDS, FINE_FIGHTS, listStartBuilds, startChecks, summarizeStartBuilds, winRateByFight,
} from './balanceStart.mjs';
import { omissionChecks, runOmission } from './balanceOmission.mjs';
import { bossChecks, ladderChecks, summarizeProgressionRuns, summarizeSeedBlocks } from './balanceLadder.mjs';

const MAIN_PAIRS = [
    ['Kategorie vs Zufall', 'category_smart', 'random'],
    ['Kategorie vs Immer Rumpf', 'category_smart', 'always_torso'],
    ['Kategorie vs Immer Waffen', 'category_smart', 'always_weapons'],
    ['Kategorie vs Schwächstes Teil', 'category_smart', 'weakest_first'],
    ['Immer Waffen vs Zufall', 'always_weapons', 'random'],
    ['Immer Waffen vs Gegner-KI', 'always_weapons', 'ai'],
    ['Schwächstes Teil vs Zufall', 'weakest_first', 'random'],
    ['Schwächstes Teil vs Gegner-KI', 'weakest_first', 'ai'],
    ['Kategorie (Mensch ~400ms) vs KI', 'category_human', 'ai'],
    ['Gegner-KI vs Zufall', 'ai', 'random'],
    ['Spiegel (Kategorie)', 'category_smart', 'category_smart'],
    ['Spiegel (Gegner-KI)', 'ai', 'ai'],
];

const TIER_PAIRS = [
    ['humanVsAi', 'Mensch vs KI', 'category_human', 'ai'],
    ['catVsWpn', 'Kat vs Waffen', 'category_smart', 'always_weapons'],
    ['catVsTorso', 'Kat vs Rumpf', 'category_smart', 'always_torso'],
    ['catVsWeak', 'Kat vs Schwach', 'category_smart', 'weakest_first'],
];

const PROGRESSION_CHUNK = 20;
// Blocks 1 and 2 are the 200 runs all ladder targets use; the median up to boss 5 also
// takes the other blocks, since a single block of seeds swings by several fights
export const SEED_BLOCK_RUNS = 100;
export const SEED_BLOCK_STARTS = Object.freeze([1, 101, 1001, 5001, 20001]);
const BASE_BLOCKS = 2;
// Random builds per arena for the omission target; npm run balance:report plays many more
const OMISSION_SAMPLE = 10;
const BEGINNER_RUNS = 200;

/** Ladder runs with seeds startSeed..startSeed+count-1, spread over the pool. */
export async function runLadderRuns(pool, { startSeed, count, overrides, options }) {
    const tasks = [];
    for (let i = 0; i < count; i += PROGRESSION_CHUNK) {
        tasks.push(pool.run({
            type: 'progression',
            startSeed: startSeed + i,
            count: Math.min(PROGRESSION_CHUNK, count - i),
            overrides,
            options,
        }));
    }
    return (await Promise.all(tasks)).flat();
}

export function runSeedBlocks(pool, { overrides, options, runsPerBlock = SEED_BLOCK_RUNS, starts = SEED_BLOCK_STARTS } = {}) {
    return Promise.all(starts.map((startSeed) =>
        runLadderRuns(pool, { startSeed, count: runsPerBlock, overrides, options })));
}

/** Every start build of a new player, then the weakest ones again with more fights. */
async function runStartBuilds(pool, { overrides }) {
    const measure = async (builds, fights, chunk) => {
        const tasks = [];
        for (let i = 0; i < builds.length; i += chunk) {
            tasks.push(pool.run({ type: 'start', builds: builds.slice(i, i + chunk), fights, overrides }));
        }
        return (await Promise.all(tasks)).flat();
    };
    const coarse = await measure(listStartBuilds(), COARSE_FIGHTS, 30);
    const weakest = [...coarse].sort((a, b) => a.winPct - b.winPct).slice(0, FINE_BUILDS);
    return summarizeStartBuilds(coarse, await measure(weakest, FINE_FIGHTS, 2));
}

export async function runBalanceSuite(pool, { overrides } = {}) {
    const mirror = (spec) => pool.run({ type: 'mirror', spec, overrides });

    const mainPromise = Promise.all(MAIN_PAIRS.map(([label, strat1, strat2]) =>
        mirror({
            label,
            strat1,
            strat2,
            totalFights: strat1 === strat2 ? FIGHTS_PER_SIDE_PAIR : FIGHTS_PER_MAIN_PAIR,
        })));
    const tierPromise = Promise.all(Object.keys(TIER_TEMPLATES).map(async (tier) => {
        const results = await Promise.all(TIER_PAIRS.map(([, label, strat1, strat2]) =>
            mirror({ label: `${tier}: ${label}`, strat1, strat2, tier, totalFights: FIGHTS_PER_TIER })));
        return { tier, ...Object.fromEntries(TIER_PAIRS.map(([key], i) => [key, results[i]])) };
    }));
    const bossPromise = Promise.all(ARENAS.map((arena) =>
        pool.run({ type: 'boss', arenaId: arena.id, overrides })));

    const beginnerPromise = runLadderRuns(pool, {
        startSeed: 1, count: BEGINNER_RUNS, overrides, options: { log: true, playerStrategy: 'beginner', untilBoss1: true },
    });
    const beginnerBossPromise = beginnerPromise.then((runs) => runBeginnerBoss(pool, runs, { overrides }));

    const [mainResults, tierResults, bossResults, blocks, startSummary, beginnerRuns, omission, beginnerBoss] = await Promise.all([
        mainPromise,
        tierPromise,
        bossPromise,
        runSeedBlocks(pool, { overrides }),
        runStartBuilds(pool, { overrides }),
        beginnerPromise,
        runOmission(pool, { sample: OMISSION_SAMPLE, overrides }),
        beginnerBossPromise,
    ]);
    const progressionSummary = summarizeProgressionRuns(blocks.slice(0, BASE_BLOCKS).flat());
    const boss5 = summarizeSeedBlocks(blocks);
    const beginnerByFight = winRateByFight(beginnerRuns.slice(0, SEED_BLOCK_RUNS));
    const results = { mainResults, tierResults, bossResults, progressionSummary, boss5, startSummary, beginnerByFight, omission, beginnerBoss };
    return { ...results, checks: evaluateTargets(results) };
}

export function evaluateTargets({ mainResults, tierResults, bossResults, progressionSummary, boss5, startSummary, omission, beginnerBoss }) {
    const byLabel = Object.fromEntries(mainResults.map((r) => [r.label, r]));
    const overallAvgDuration = mainResults.reduce((s, r) => s + r.avgDurationSec, 0) / mainResults.length;
    const humanVsAi = byLabel['Kategorie (Mensch ~400ms) vs KI'];
    const mirrorCat = byLabel['Spiegel (Kategorie)'];
    const mirrorAi = byLabel['Spiegel (Gegner-KI)'];
    const pct = (v) => `${v.toFixed(1)}%`;
    const winAtLeast = (name, result, min) => ({ name, ok: result.strat1Pct >= min, value: pct(result.strat1Pct) });

    return [
        winAtLeast('Kategorie vs Zufall >= 60%', byLabel['Kategorie vs Zufall'], 60),
        winAtLeast('Kategorie vs Immer Rumpf >= 50%', byLabel['Kategorie vs Immer Rumpf'], 50),
        winAtLeast('Kategorie vs Immer Waffen >= 50%', byLabel['Kategorie vs Immer Waffen'], 50),
        winAtLeast('Kategorie vs Schwächstes Teil >= 50%', byLabel['Kategorie vs Schwächstes Teil'], 50),
        { name: 'Mensch-Kategorie vs KI 55..70%', ok: humanVsAi.strat1Pct >= 55 && humanVsAi.strat1Pct <= 70, value: pct(humanVsAi.strat1Pct) },
        { name: 'Ø Kampfdauer gesamt 20..60s', ok: overallAvgDuration >= 20 && overallAvgDuration <= 60, value: `${overallAvgDuration.toFixed(1)}s` },
        { name: 'Ø Kampfdauer typischer Spieler (Mensch vs KI) 25..45s', ok: humanVsAi.avgDurationSec >= 25 && humanVsAi.avgDurationSec <= 45, value: `${humanVsAi.avgDurationSec.toFixed(1)}s` },
        { name: 'Enden Rumpf & TKO je >= 30% (Mensch vs KI)', ok: humanVsAi.torsoPct >= 30 && humanVsAi.tkoPct >= 30, value: `Rumpf ${humanVsAi.torsoPct.toFixed(0)}% / TKO ${humanVsAi.tkoPct.toFixed(0)}%` },
        { name: 'Seite A/B 50% ±3% (Spiegel Kategorie)', ok: Math.abs(mirrorCat.sideAPct - 50) <= 3, value: `A ${pct(mirrorCat.sideAPct)} / B ${pct(mirrorCat.sideBPct)}` },
        { name: 'Seite A/B 50% ±3% (Spiegel KI)', ok: Math.abs(mirrorAi.sideAPct - 50) <= 3, value: `A ${pct(mirrorAi.sideAPct)} / B ${pct(mirrorAi.sideBPct)}` },
        ...tierResults.flatMap((t) => [
            winAtLeast(`${t.tier}: Kat vs Waffen >= 50%`, t.catVsWpn, 50),
            winAtLeast(`${t.tier}: Kat vs Rumpf >= 50%`, t.catVsTorso, 50),
            winAtLeast(`${t.tier}: Kat vs Schwach >= 50%`, t.catVsWeak, 50),
            { name: `${t.tier}: Mensch vs KI 55..70%`, ok: t.humanVsAi.strat1Pct >= 55 && t.humanVsAi.strat1Pct <= 70, value: pct(t.humanVsAi.strat1Pct) },
        ]),
        ...bossChecks(bossResults),
        ...ladderChecks(progressionSummary, boss5),
        ...startChecks(startSummary),
        ...omissionChecks(omission),
        ...beginnerBossChecks(beginnerBoss),
    ];
}
