/** Runs the measurements of the balance report on the pool. */
import { runOmission } from './balanceOmission.mjs';
import { ALL_PARTS } from '../js/data/parts.js';
import { ARENAS } from '../js/data/arenas.js';
import { ROBOT_SLOTS } from '../js/services/battleSim.js';
import { BOSS_MATCHUP_BUILDS, summarizeProgressionRuns, summarizeSeedBlocks } from './balanceLadder.mjs';
import { budgetsForPart, summarizeParts } from './balanceParts.mjs';
import { applyOverrides } from './balanceOverrides.mjs';
import { runBalanceSuite, runSeedBlocks, SEED_BLOCK_RUNS } from './balanceSuite.mjs';
import { PROPOSALS } from './balanceProposals.mjs';

// Sized for about a minute on 6 workers, --scale multiplies them
const PAIRS_PER_PART_AND_BUDGET = 50;
const PAIRS_TO_CONFIRM = 250; // fresh pairs for parts the first round flags
const BOSS_FIGHTS = 300;
const TARGET_FIGHTS = 300; // per boss loadout and fixed target
const HUMAN_VS_AI_FIGHTS = 1200;

// Wrong weapon category with (almost) the damage per second of the right one from
// BOSS_MATCHUP_BUILDS, otherwise the same parts, as measured for PR #24
const WRONG_WEAPONS = {
    1: ['Stich', 'wpn004', 'wpn004'],
    2: ['Stich', 'wpn006', 'wpn006'],
    3: ['Klinge', 'wpn009', 'wpn003'],
    4: ['Energie', 'wpn017', 'wpn017'],
    5: ['Stich', 'wpn015', 'wpn018'],
};

export const EQUAL_DPS_BUILDS = Object.fromEntries(Object.entries(WRONG_WEAPONS).map(([arenaId, [label, left, right]]) => {
    const { matching } = BOSS_MATCHUP_BUILDS[arenaId];
    const unsuitable = { label, parts: { ...matching.parts, 'L-Arm': left, 'R-Arm': right } };
    return [arenaId, { matching, unsuitable }];
}));

export function damagePerSecond({ parts }) {
    return ['L-Arm', 'R-Arm'].reduce((sum, slot) => {
        const weapon = ALL_PARTS.find((p) => p.id === parts[slot]);
        return sum + weapon.stats.damage / (weapon.stats.cooldown / 1000);
    }, 0);
}

const bossTask = (pool, arenaId, totalFights, options, overrides) =>
    pool.run({ type: 'boss', arenaId, totalFights, options, overrides });

/** The price steps of a part at the price the overrides give it. */
export function budgetsWith(partId, overrides) {
    const restore = applyOverrides(overrides);
    try {
        return budgetsForPart(ALL_PARTS.find((p) => p.id === partId));
    } finally {
        restore();
    }
}

function partCells(pool, part, pairs, { salt, overrides } = {}) {
    return budgetsWith(part.id, overrides).map((budget) =>
        pool.run({ type: 'part', partId: part.id, budget, pairs, salt, overrides }));
}

/**
 * First round over all parts; whatever looks too strong or weak there is measured again
 * with fresh pairs, which are not pooled with the first ones.
 */
async function measureParts(pool, scale) {
    const round = async (parts, pairs, salt) => Promise.all(parts.flatMap((part) =>
        partCells(pool, part, Math.round(pairs * scale), { salt })));
    const combat = ALL_PARTS.filter((p) => p.type !== 'Werkzeug');
    const rows = summarizeParts(await round(combat, PAIRS_PER_PART_AND_BUDGET));
    const suspects = rows.filter((r) => r.uncorrected).map((r) => r.part);
    const confirmed = summarizeParts(await round(suspects, PAIRS_TO_CONFIRM, 'nachmessung'));
    return { rows, confirmed };
}

async function measureKnowledge(pool, scale) {
    const variants = [
        { ai: 'full', human: 'full' },
        { ai: 'blind', human: 'full' },
        { ai: 'nodash', human: 'full' },
        { ai: 'blind', human: 'blind' },
    ];
    return Promise.all(variants.map(async (overrides) => {
        const [main, ...bosses] = await Promise.all([
            pool.run({
                type: 'mirror',
                overrides,
                spec: { label: 'x', strat1: 'category_human', strat2: 'ai', totalFights: Math.round(HUMAN_VS_AI_FIGHTS * scale) },
            }),
            ...ARENAS.map((a) => bossTask(pool, a.id, Math.round(BOSS_FIGHTS * scale), {}, overrides)),
        ]);
        return { ...overrides, main, bosses };
    }));
}

function measureWrongWeapon(pool, scale) {
    return Promise.all(ARENAS.map(async (arena) => {
        const builds = EQUAL_DPS_BUILDS[arena.id];
        const targets = await Promise.all([null, ...ROBOT_SLOTS].map(async (fixedTarget) => ({
            fixedTarget,
            result: await bossTask(pool, arena.id, Math.round(TARGET_FIGHTS * scale), { builds, fixedTarget }),
        })));
        return { arena, builds, targets };
    }));
}

/** Boss pairs of one variant: the fixed builds of `npm run balance` and the equal-DPS ones. */
async function measureBossPairs(pool, arenaId, scale, overrides) {
    const fights = Math.round(BOSS_FIGHTS * 2 * scale);
    const [standard, equal] = await Promise.all([
        bossTask(pool, arenaId, fights, {}, overrides),
        bossTask(pool, arenaId, fights, { builds: EQUAL_DPS_BUILDS[arenaId] }, overrides),
    ]);
    return { arenaId, standard, equal, fights };
}

/** Price steps a part can be measured in both as it is and with the overrides. */
export function comparisonBudgets(partId, overrides) {
    const after = budgetsWith(partId, overrides);
    return budgetsWith(partId, {}).filter((budget) => after.includes(budget));
}

async function measureProposals(pool, scale) {
    const variants = [{ id: 'Ist', title: 'Ist-Stand', overrides: {} }, ...PROPOSALS];
    const pairs = Math.round(PAIRS_TO_CONFIRM * scale);
    const results = [];
    // One after the other: each variant already fills the pool
    for (const variant of variants) {
        const changed = Object.keys(variant.overrides.parts || {});
        // The changed parts before and after: same pairs, same price steps
        const measureChanged = (overrides) => Promise.all(changed.flatMap((id) =>
            comparisonBudgets(id, variant.overrides).map((budget) =>
                pool.run({ type: 'part', partId: id, budget, pairs, overrides }))));
        const [suite, bosses, cells, cellsBefore] = await Promise.all([
            runBalanceSuite(pool, { overrides: variant.overrides }),
            Promise.all([3, 4].map((id) => measureBossPairs(pool, id, scale, variant.overrides))),
            measureChanged(variant.overrides),
            measureChanged({}),
        ]);
        results.push({ ...variant, checks: suite.checks, boss5: suite.boss5, bosses, parts: summarizeParts(cells), partsBefore: summarizeParts(cellsBefore) });
    }
    return results;
}

// Far more builds per arena than the omission target in npm run balance plays
const OMISSION_SAMPLE = 60;

export async function collectReport(pool, { scale = 1, proposals = false } = {}) {
    const runsPerBlock = Math.round(SEED_BLOCK_RUNS * scale);
    const bossFights = Math.round(BOSS_FIGHTS * scale);
    const [partRounds, blocks, bossBuilds, wrongWeapon, knowledge, omission] = await Promise.all([
        measureParts(pool, scale),
        runSeedBlocks(pool, { runsPerBlock, options: { log: true } }),
        Promise.all(ARENAS.map((a) => bossTask(pool, a.id, bossFights, { builds: BOSS_MATCHUP_BUILDS[a.id] }))),
        measureWrongWeapon(pool, scale),
        measureKnowledge(pool, scale),
        runOmission(pool, { sample: Math.round(OMISSION_SAMPLE * scale) }),
    ]);
    const runs = blocks.flat();
    return {
        scale,
        parts: partRounds.rows,
        confirmed: partRounds.confirmed,
        bossBuilds,
        bossFights,
        wrongWeapon,
        knowledge,
        omission,
        boss5: summarizeSeedBlocks(blocks),
        ladder: summarizeProgressionRuns(runs),
        fights: runs.flatMap((r) => r.fightLog),
        proposals: proposals ? await measureProposals(pool, scale) : null,
    };
}
