/** Runs the measurements of the balance report on the pool. */
import { ALL_PARTS } from '../js/data/parts.js';
import { ARENAS } from '../js/data/arenas.js';
import { ROBOT_SLOTS } from '../js/services/battleSim.js';
import { BOSS_MATCHUP_BUILDS, summarizeProgressionRuns, summarizeSeedBlocks } from './balanceLadder.mjs';
import { budgetsForPart, summarizeParts } from './balanceParts.mjs';
import { runBalanceSuite, runSeedBlocks, SEED_BLOCK_RUNS } from './balanceSuite.mjs';
import { PROPOSALS } from './balanceProposals.mjs';

// Sized for about a minute on 6 workers, --scale multiplies them
const PAIRS_PER_PART_AND_BUDGET = 50;
const BOSS_FIGHTS = 300;
const TARGET_FIGHTS = 300; // per boss loadout and fixed target
const HUMAN_VS_AI_FIGHTS = 1200;

const build = (label, [l, r, torso, legs, core]) =>
    ({ label, parts: { 'L-Arm': l, 'R-Arm': r, Rumpf: torso, Beine: legs, Energie: core } });

// Right and wrong weapon category with (almost) the same damage per second and otherwise
// the same parts, as measured for PR #24
export const EQUAL_DPS_BUILDS = {
    1: { matching: build('Schlag', ['wpn002', 'wpn002', 'arm002', 'leg001', 'pwr001']), unsuitable: build('Stich', ['wpn004', 'wpn004', 'arm002', 'leg001', 'pwr001']) },
    2: { matching: build('Energie', ['wpn005', 'wpn005', 'arm004', 'leg004', 'pwr004']), unsuitable: build('Stich', ['wpn006', 'wpn006', 'arm004', 'leg004', 'pwr004']) },
    3: { matching: build('Stich', ['wpn006', 'wpn006', 'arm008', 'leg007', 'pwr006']), unsuitable: build('Klinge', ['wpn009', 'wpn003', 'arm008', 'leg007', 'pwr006']) },
    4: { matching: build('Stich', ['wpn015', 'wpn006', 'arm009', 'leg008', 'pwr008']), unsuitable: build('Energie', ['wpn017', 'wpn017', 'arm009', 'leg008', 'pwr008']) },
    5: { matching: build('Klinge', ['wpn016', 'wpn014', 'arm011', 'leg010', 'pwr010']), unsuitable: build('Stich', ['wpn015', 'wpn018', 'arm011', 'leg010', 'pwr010']) },
};

export function damagePerSecond({ parts }) {
    return ['L-Arm', 'R-Arm'].reduce((sum, slot) => {
        const weapon = ALL_PARTS.find((p) => p.id === parts[slot]);
        return sum + weapon.stats.damage / (weapon.stats.cooldown / 1000);
    }, 0);
}

const bossTask = (pool, arenaId, totalFights, options, overrides) =>
    pool.run({ type: 'boss', arenaId, totalFights, options, overrides });

async function measureParts(pool, scale) {
    const pairs = Math.round(PAIRS_PER_PART_AND_BUDGET * scale);
    const cells = await Promise.all(ALL_PARTS.filter((p) => p.type !== 'Werkzeug').flatMap((part) =>
        budgetsForPart(part).map((budget) => pool.run({ type: 'part', partId: part.id, budget, pairs }))));
    return summarizeParts(cells);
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

async function measureProposals(pool, scale) {
    const variants = [{ id: 'Ist', title: 'Ist-Stand', overrides: {} }, ...PROPOSALS];
    const pairs = Math.round(PAIRS_PER_PART_AND_BUDGET * scale);
    const results = [];
    // One after the other: each variant already fills the pool
    for (const variant of variants) {
        const changed = Object.keys(variant.overrides.parts || {});
        const [suite, bosses, cells] = await Promise.all([
            runBalanceSuite(pool, { overrides: variant.overrides }),
            Promise.all([3, 4].map((id) => measureBossPairs(pool, id, scale, variant.overrides))),
            Promise.all(ALL_PARTS.filter((p) => changed.includes(p.id)).flatMap((part) => budgetsForPart(part)
                .map((budget) => pool.run({ type: 'part', partId: part.id, budget, pairs, overrides: variant.overrides })))),
        ]);
        results.push({ ...variant, checks: suite.checks, boss5: suite.boss5, bosses, parts: summarizeParts(cells) });
    }
    return results;
}

export async function collectReport(pool, { scale = 1, proposals = false } = {}) {
    const runsPerBlock = Math.round(SEED_BLOCK_RUNS * scale);
    const bossFights = Math.round(BOSS_FIGHTS * scale);
    const [parts, blocks, bossBuilds, wrongWeapon, knowledge] = await Promise.all([
        measureParts(pool, scale),
        runSeedBlocks(pool, { runsPerBlock, options: { log: true } }),
        Promise.all(ARENAS.map((a) => bossTask(pool, a.id, bossFights, { builds: BOSS_MATCHUP_BUILDS[a.id] }))),
        measureWrongWeapon(pool, scale),
        measureKnowledge(pool, scale),
    ]);
    const runs = blocks.flat();
    return {
        scale,
        parts,
        bossBuilds,
        bossFights,
        wrongWeapon,
        knowledge,
        boss5: summarizeSeedBlocks(blocks),
        ladder: summarizeProgressionRuns(runs),
        fights: runs.flatMap((r) => r.fightLog),
        proposals: proposals ? await measureProposals(pool, scale) : null,
    };
}
