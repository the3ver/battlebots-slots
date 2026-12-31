/**
 * Boss balance & 200-run full ladder progression simulation for Battlebots-Slots.
 * Imported by scripts/measure-balance.mjs (and runnable standalone).
 */
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { ALL_PARTS } from '../js/data/parts.js';
import { ARENAS, TOTAL_ARENAS, getArenaById } from '../js/data/arenas.js';
import { createBattle, step, mapSimResultForSide } from '../js/services/battleSim.js';
import { generateOpponent, calculateBattleRewards, getRobotPower } from '../js/services/battleEngine.js';
import { generateMarketItems, buyMarketItem } from '../js/services/market.js';
import { equipItem, repairItem, sellItem, calculateRepairCost } from '../js/services/workshop.js';
import {
    createInitialProgression,
    buildBossRobot,
    getArenaRewardMultiplier,
    isBossUnlocked,
    isBossDefeated,
    recordArenaBattleOutcome,
    checkDeadEndStatus,
    applyEmergencyRecovery,
    isRobotBattleReady,
} from '../js/services/progression.js';
import { chooseStrategyInputs, createAiStartDelays } from './balanceStrategies.mjs';

const MAX_TICKS = 4000;
const FIGHTS_PER_BOSS_LOADOUT = 300; // 150 normal + 150 side-swapped
const PROGRESSION_RUNS = 200;
const MAX_FIGHTS_PER_RUN = 150;

function clonePart(id, instanceId) {
    if (!id) return null;
    const base = ALL_PARTS.find((p) => p.id === id);
    if (!base) throw new Error(`Unknown part: ${id}`);
    return {
        ...JSON.parse(JSON.stringify(base)),
        instanceId,
        currentHP: base.stats?.hp ?? 50,
    };
}

function buildRobotFromIds(ids, prefix) {
    return {
        'L-Arm': clonePart(ids['L-Arm'], `${prefix}-larm`),
        'R-Arm': clonePart(ids['R-Arm'], `${prefix}-rarm`),
        'Rumpf': clonePart(ids['Rumpf'], `${prefix}-rumpf`),
        'Beine': clonePart(ids['Beine'], `${prefix}-beine`),
        'Energie': clonePart(ids['Energie'], `${prefix}-energie`),
    };
}

// Matching-strength player builds per arena: one with recommended weapon category, one with unsuitable category.
export const BOSS_MATCHUP_BUILDS = {
    1: {
        // Recommended power ~120 C (Boss Eisenschädel = 127 C, strong Rumpf, no Energie)
        matching: {
            label: 'Schlag',
            parts: { 'L-Arm': 'wpn002', 'R-Arm': 'wpn002', 'Rumpf': 'arm002', 'Beine': 'leg001', 'Energie': 'pwr001' }, // 30+30+40+15+10 = 125
        },
        unsuitable: {
            label: 'Stich',
            parts: { 'L-Arm': 'wpn004', 'R-Arm': 'wpn001', 'Rumpf': 'arm002', 'Beine': 'leg001', 'Energie': 'pwr001' }, // 35+20+40+15+10 = 120
        },
    },
    2: {
        // Recommended power ~320 C (Boss Klingen-Tänzer = 327 C, dual Klinge + Sprungfedern)
        matching: {
            label: 'Energie',
            parts: { 'L-Arm': 'wpn005', 'R-Arm': 'wpn005', 'Rumpf': 'arm004', 'Beine': 'leg004', 'Energie': 'pwr004' }, // 70+70+60+50+80 = 330
        },
        unsuitable: {
            label: 'Stich',
            parts: { 'L-Arm': 'wpn006', 'R-Arm': 'wpn004', 'Rumpf': 'arm005', 'Beine': 'leg004', 'Energie': 'pwr004' }, // 80+35+85+50+80 = 330
        },
    },
    3: {
        // Recommended power ~650 C (Boss Volt-Wächter, Flammenwerfer + Plasma-Werfer + Kaltfusion)
        matching: {
            label: 'Stich',
            parts: { 'L-Arm': 'wpn006', 'R-Arm': 'wpn006', 'Rumpf': 'arm008', 'Beine': 'leg007', 'Energie': 'pwr006' }, // 80+80+190+110+140 = 600
        },
        unsuitable: {
            label: 'Klinge',
            parts: { 'L-Arm': 'wpn009', 'R-Arm': 'wpn009', 'Rumpf': 'arm007', 'Beine': 'leg007', 'Energie': 'pwr006' }, // 120+120+130+110+140 = 620
        },
    },
    4: {
        // Recommended power ~1150 C (Boss Graf Eisenfang, Vampir-Set 4/4)
        matching: {
            label: 'Stich',
            parts: { 'L-Arm': 'wpn015', 'R-Arm': 'wpn006', 'Rumpf': 'arm009', 'Beine': 'leg008', 'Energie': 'pwr008' }, // 380+80+280+160+290 = 1190
        },
        unsuitable: {
            label: 'Energie',
            parts: { 'L-Arm': 'wpn013', 'R-Arm': 'wpn008', 'Rumpf': 'arm009', 'Beine': 'leg008', 'Energie': 'pwr010' }, // 300+110+280+160+400 = 1250
        },
    },
    5: {
        // Recommended power ~2050 C (Boss Omega-Titan, Unzerstörbarer Kern + Phasen-Teleporter + Ionen-Disruptor)
        matching: {
            label: 'Klinge',
            parts: { 'L-Arm': 'wpn016', 'R-Arm': 'wpn014', 'Rumpf': 'arm011', 'Beine': 'leg010', 'Energie': 'pwr010' }, // 450+350+420+400+400 = 2020
        },
        unsuitable: {
            label: 'Energie',
            parts: { 'L-Arm': 'wpn017', 'R-Arm': 'wpn013', 'Rumpf': 'arm011', 'Beine': 'leg010', 'Energie': 'pwr010' }, // 580+300+420+400+400 = 2100
        },
    },
};

function runBossFight(playerRobot, bossRobot, seed, swapped = false) {
    const robotA = swapped ? bossRobot : playerRobot;
    const robotB = swapped ? playerRobot : bossRobot;
    const stratA = swapped ? 'ai' : 'category_human';
    const stratB = swapped ? 'category_human' : 'ai';

    const sim = createBattle({ robotA, robotB, seed });
    const startDelaysA = stratA === 'ai' ? createAiStartDelays(sim, 'a', seed) : null;
    const startDelaysB = stratB === 'ai' ? createAiStartDelays(sim, 'b', seed) : null;

    while (!sim.ended && sim.tick < MAX_TICKS) {
        step(sim, {
            a: chooseStrategyInputs(sim, 'a', stratA, { startDelays: startDelaysA }),
            b: chooseStrategyInputs(sim, 'b', stratB, { startDelays: startDelaysB }),
        });
    }

    const playerSide = swapped ? 'b' : 'a';
    const mapped = mapSimResultForSide(sim.result, playerSide);
    return {
        won: mapped === 'win' || mapped === 'win_tko' || mapped === 'win_torso',
        draw: mapped === 'draw',
        durationSec: sim.timeMs / 1000,
    };
}

export function measureBossArena(arenaId, totalFights = FIGHTS_PER_BOSS_LOADOUT) {
    const arena = getArenaById(arenaId);
    const buildCfg = BOSS_MATCHUP_BUILDS[arenaId];
    const half = Math.floor(totalFights / 2);

    const runSet = (partIds, seedOffset) => {
        let wins = 0;
        let losses = 0;
        let draws = 0;
        let totalDur = 0;
        for (let i = 0; i < totalFights; i++) {
            const swapped = i >= half;
            const playerBot = buildRobotFromIds(partIds, 'p');
            const bossBot = buildBossRobot(arenaId, ALL_PARTS);
            const res = runBossFight(playerBot, bossBot, seedOffset + i, swapped);
            totalDur += res.durationSec;
            if (res.won) wins++;
            else if (res.draw) draws++;
            else losses++;
        }
        const decided = wins + losses;
        return {
            winPct: decided > 0 ? (wins / decided) * 100 : 0,
            wins,
            losses,
            draws,
            avgDurationSec: totalDur / totalFights,
        };
    };

    const matching = runSet(buildCfg.matching.parts, arenaId * 10000);
    const unsuitable = runSet(buildCfg.unsuitable.parts, arenaId * 10000 + 5000);

    return {
        arenaId,
        arenaName: arena.name,
        bossName: arena.boss.name,
        bossPower: getRobotPower(buildBossRobot(arenaId, ALL_PARTS)),
        recommendedPower: arena.recommendedPower,
        matchingLabel: buildCfg.matching.label,
        matchingPower: getRobotPower(buildRobotFromIds(buildCfg.matching.parts, 'm')),
        matchingWinPct: matching.winPct,
        unsuitableLabel: buildCfg.unsuitable.label,
        unsuitablePower: getRobotPower(buildRobotFromIds(buildCfg.unsuitable.parts, 'u')),
        unsuitableWinPct: unsuitable.winPct,
        deltaPct: matching.winPct - unsuitable.winPct,
        avgDurationSec: matching.avgDurationSec,
    };
}

function createMulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function simulatePlayerShopAndEquip(player, targetArena, rng) {
    // 1. Repair damaged equipped parts if affordable
    for (const part of Object.values(player.robot)) {
        if (!part) continue;
        const cost = calculateRepairCost(part, player.tools);
        if (cost > 0 && player.credits >= cost) {
            repairItem(player, part.instanceId);
        }
    }

    // 2. Equip any better intact parts already in inventory (e.g. boss rewards)
    const preferredCats = targetArena.boss.recommendedCategories || [];
    const scorePart = (part) => {
        if (!part) return 0;
        let score = part.cost || 0;
        if (part.type === 'Waffe' && preferredCats.includes(part.category)) {
            score *= 1.35;
        }
        return score;
    };

    const slotsOrder = ['L-Arm', 'Rumpf', 'Beine', 'Energie', 'R-Arm'];
    const equipBestFromInventory = () => {
        for (const slot of slotsOrder) {
            const wantSlot = (slot === 'L-Arm' || slot === 'R-Arm') ? 'Arm' : slot;
            const current = player.robot[slot];
            const candidates = player.inventory
                .filter((p) => p && p.slot === wantSlot && (p.currentHP ?? 0) > 0)
                .sort((a, b) => scorePart(b) - scorePart(a));
            if (candidates.length > 0 && (!current || (current.currentHP ?? 0) <= 0 || scorePart(candidates[0]) > scorePart(current) * 1.05)) {
                equipItem(player, candidates[0].instanceId, slot);
            }
        }
    };

    equipBestFromInventory();

    // 3. Sell obsolete inventory parts to fund upgrades
    for (const item of [...player.inventory]) {
        const slot = item.slot === 'Arm' ? 'L-Arm' : item.slot;
        const equipped = player.robot[slot];
        if (equipped && scorePart(equipped) >= scorePart(item)) {
            if (item.slot === 'Arm' && !player.robot['R-Arm']) continue;
            sellItem(player, item.instanceId);
        }
    }

    // 3b. Repair again after selling obsolete inventory
    for (const part of Object.values(player.robot)) {
        if (!part) continue;
        const cost = calculateRepairCost(part, player.tools);
        if (cost > 0 && player.credits >= cost) {
            repairItem(player, part.instanceId);
        }
    }

    // 4. Generate market items
    const origRandom = Math.random;
    Math.random = rng;
    let market;
    try {
        market = generateMarketItems(ALL_PARTS, 6);
    } finally {
        Math.random = origRandom;
    }

    // Buy best affordable upgrades (up to 2 per visit)
    for (let buys = 0; buys < 2; buys++) {
        let bestCandidate = null;
        let bestGain = 0;

        for (const item of market) {
            if (item.type === 'Werkzeug') continue;
            if (item.cost > player.credits) continue;
            if (item.cost > targetArena.recommendedPower * 0.7 && getRobotPower(player.robot) < targetArena.recommendedPower * 0.4) {
                continue;
            }

            let targetSlot = item.slot;
            if (item.slot === 'Arm') {
                if (!player.robot['L-Arm']) targetSlot = 'L-Arm';
                else if (!player.robot['R-Arm']) targetSlot = 'R-Arm';
                else {
                    targetSlot = scorePart(player.robot['L-Arm']) <= scorePart(player.robot['R-Arm']) ? 'L-Arm' : 'R-Arm';
                }
            }

            const current = player.robot[targetSlot];
            const currentBroken = Boolean(current && (current.currentHP ?? 0) <= 0);
            const currentScore = currentBroken ? 0 : scorePart(current);
            const newScore = scorePart(item);
            const emptyBonus = (!current || currentBroken) ? (targetSlot === 'L-Arm' ? 200 : targetSlot === 'Rumpf' ? 120 : 40) : 0;
            const gain = (newScore - currentScore) + emptyBonus;

            if (gain > bestGain && (newScore > currentScore * 1.15 || !current || currentBroken)) {
                bestGain = gain;
                bestCandidate = item;
            }
        }

        if (!bestCandidate) break;
        const buyRes = buyMarketItem(player, ALL_PARTS, bestCandidate.id);
        if (!buyRes.success) break;
        equipBestFromInventory();
    }

    // 5. Final check: if dead end against current market, apply free emergency recovery
    let usedEmergency = false;
    if (!isRobotBattleReady(player.robot)) {
        if (checkDeadEndStatus(player, market, ALL_PARTS).isDeadEnd) {
            const res = applyEmergencyRecovery(player, market, ALL_PARTS);
            if (res.success) usedEmergency = true;
        }
    }

    return { usedEmergency };
}

export function simulateSingleProgressionRun(seed) {
    const rng = createMulberry32(seed * 7919 + 13);
    const player = {
        credits: 100,
        inventory: [],
        tools: [],
        robot: { 'L-Arm': null, 'R-Arm': null, 'Rumpf': null, 'Beine': null, 'Energie': null },
        progression: createInitialProgression(),
    };

    let fights = 0;
    let fightsToBoss1 = null;
    let fightsToBoss5 = null;
    let emergencyRecoveries = 0;
    let deadEnd = false;

    while (fights < MAX_FIGHTS_PER_RUN && !player.progression.completedLadder) {
        const arenaId = player.progression.highestUnlockedArena;
        const arena = getArenaById(arenaId);

        const { usedEmergency } = simulatePlayerShopAndEquip(player, arena, rng);
        if (usedEmergency) emergencyRecoveries++;

        if (!isRobotBattleReady(player.robot)) {
            deadEnd = true;
            break;
        }

        const playerPower = getRobotPower(player.robot);
        const bossReady = isBossUnlocked(player.progression, arenaId) && !isBossDefeated(player.progression, arenaId);
        // Challenge boss once unlocked and bot is at least ~75% of recommended power (or in Arena 1 >= 65%)
        const minBossPowerRatio = arenaId === 1 ? 0.65 : 0.78;
        const fightBoss = bossReady && playerPower >= arena.recommendedPower * minBossPowerRatio;

        const opponent = fightBoss
            ? buildBossRobot(arenaId, ALL_PARTS)
            : generateOpponent(player.robot, ALL_PARTS, rng, { powerRange: arena.powerRange });

        fights++;
        const simSeed = (seed * 1000 + fights) >>> 0;
        const sim = createBattle({ robotA: player.robot, robotB: opponent, seed: simSeed });
        const startDelaysB = createAiStartDelays(sim, 'b', simSeed);

        while (!sim.ended && sim.tick < MAX_TICKS) {
            step(sim, {
                a: chooseStrategyInputs(sim, 'a', 'category_human'),
                b: chooseStrategyInputs(sim, 'b', 'ai', { startDelays: startDelaysB }),
            });
        }

        const result = mapSimResultForSide(sim.result, 'a') || 'loss';
        const simPartsA = sim.sides.a.parts;
        for (const slot of Object.keys(player.robot)) {
            if (player.robot[slot]) {
                player.robot[slot].currentHP = simPartsA[slot] ? simPartsA[slot].currentHP : 0;
            }
        }

        const playerCurrentHP = Object.values(player.robot).reduce((s, p) => s + (p ? p.currentHP : 0), 0);
        const playerStartHP = sim.sides.a.startHP;
        const rewardMult = getArenaRewardMultiplier(arenaId, player.progression);
        const rewards = calculateBattleRewards(result, opponent, playerStartHP, playerCurrentHP, { rewardMultiplier: rewardMult });
        player.credits += rewards.totalReward;

        const outcome = recordArenaBattleOutcome(player, { arenaId, isBoss: fightBoss, result }, ALL_PARTS);
        if (outcome.bossDefeatedFirstTime && arenaId === 1 && fightsToBoss1 === null) {
            fightsToBoss1 = fights;
        }
        if (outcome.bossDefeatedFirstTime && arenaId === TOTAL_ARENAS && fightsToBoss5 === null) {
            fightsToBoss5 = fights;
        }
    }

    return {
        completed: player.progression.completedLadder,
        deadEnd,
        fights,
        fightsToBoss1,
        fightsToBoss5,
        emergencyRecoveries,
        highestArena: player.progression.highestUnlockedArena,
    };
}

export function median(values) {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function runProgressionBatch(startSeed = 1, count = PROGRESSION_RUNS) {
    const runs = [];
    for (let i = 0; i < count; i++) {
        runs.push(simulateSingleProgressionRun(startSeed + i));
    }
    return runs;
}

// A run that never reached the boss counts as "above the fight limit"
function quantile(values, q) {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length * q)];
}

export function formatFights(value) {
    return value === Infinity ? `>${MAX_FIGHTS_PER_RUN}` : String(value);
}

export function summarizeProgressionRuns(runs) {
    const boss1Fights = runs.map((r) => r.fightsToBoss1 ?? Infinity);
    const boss5Fights = runs.map((r) => r.fightsToBoss5 ?? Infinity);
    const completed = runs.filter((r) => r.completed).length;

    return {
        totalRuns: runs.length,
        completed,
        completedPct: (completed / runs.length) * 100,
        deadEnds: runs.filter((r) => r.deadEnd).length,
        totalEmergencies: runs.reduce((s, r) => s + r.emergencyRecoveries, 0),
        medianBoss1: median(boss1Fights),
        medianBoss5: median(boss5Fights),
        p10Boss1: quantile(boss1Fights, 0.1),
        p90Boss1: quantile(boss1Fights, 0.9),
        p10Boss5: quantile(boss5Fights, 0.1),
        p90Boss5: quantile(boss5Fights, 0.9),
    };
}

export function bossChecks(bossResults) {
    return bossResults.flatMap((b) => {
        const minUnsuitable = b.arenaId === 1 ? 15 : 10;
        const name = `Boss ${b.arenaId} (${b.bossName})`;
        return [
            {
                name: `${name}: Mensch passend 40..60%`,
                ok: b.matchingWinPct >= 40 && b.matchingWinPct <= 60,
                value: `${b.matchingWinPct.toFixed(1)}%`,
            },
            {
                name: `${name}: Passend >= Unpassend +10pp`,
                ok: b.deltaPct >= 10,
                value: `${b.deltaPct >= 0 ? '+' : ''}${b.deltaPct.toFixed(1)}pp (${b.matchingWinPct.toFixed(1)}% vs ${b.unsuitableWinPct.toFixed(1)}%)`,
            },
            {
                name: `${name}: Unpassend >= ${minUnsuitable}%`,
                ok: b.unsuitableWinPct >= minUnsuitable,
                value: `${b.unsuitableWinPct.toFixed(1)}%`,
            },
        ];
    });
}

export function ladderChecks(summary) {
    return [
        {
            name: 'Durchlauf: Median bis Boss 1 (5..10 Kämpfe)',
            ok: summary.medianBoss1 >= 5 && summary.medianBoss1 <= 10,
            value: formatFights(summary.medianBoss1),
        },
        {
            name: 'Durchlauf: P90 bis Boss 1 (<= 20 Kämpfe)',
            ok: summary.p90Boss1 <= 20,
            value: formatFights(summary.p90Boss1),
        },
        {
            name: 'Durchlauf: Median bis Boss 5 über alle Läufe (30..60 Kämpfe)',
            ok: summary.medianBoss5 >= 30 && summary.medianBoss5 <= 60,
            value: formatFights(summary.medianBoss5),
        },
        {
            name: `Durchlauf: mindestens 90 % schaffen Boss 5 in ${MAX_FIGHTS_PER_RUN} Kämpfen`,
            ok: summary.completedPct >= 90,
            value: `${summary.completed}/${summary.totalRuns}`,
        },
        {
            name: `Durchlauf: Nie eine Sackgasse (${summary.totalRuns} Läufe)`,
            ok: summary.deadEnds === 0,
            value: `${summary.deadEnds} Sackgassen`,
        },
    ];
}

function runWorkerTask(workerData) {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./balanceWorker.mjs', import.meta.url), { workerData });
        worker.on('message', resolve);
        worker.on('error', reject);
        worker.on('exit', (code) => {
            if (code !== 0) reject(new Error(`Balance worker exited with code ${code}`));
        });
    });
}

export async function runLadderMeasurementsParallel({
    fightsPerBossLoadout = FIGHTS_PER_BOSS_LOADOUT,
    progressionRuns = PROGRESSION_RUNS,
} = {}) {
    const cpuCount = Math.max(2, Math.min(8, os.cpus().length || 4));
    const batchCount = Math.min(cpuCount, 8);
    const baseSize = Math.floor(progressionRuns / batchCount);
    const remainder = progressionRuns % batchCount;

    const bossPromises = ARENAS.map((arena) =>
        runWorkerTask({ task: 'boss', arenaId: arena.id, totalFights: fightsPerBossLoadout })
    );

    const progPromises = [];
    let seedCursor = 1;
    for (let i = 0; i < batchCount; i++) {
        const count = baseSize + (i < remainder ? 1 : 0);
        if (count > 0) {
            progPromises.push(runWorkerTask({ task: 'progression', startSeed: seedCursor, count }));
            seedCursor += count;
        }
    }

    const [bossResults, progBatches] = await Promise.all([
        Promise.all(bossPromises),
        Promise.all(progPromises),
    ]);

    const allRuns = progBatches.flat();
    return {
        bossResults,
        progressionSummary: summarizeProgressionRuns(allRuns),
    };
}

// Standalone quick run if executed directly
if (process.argv[1] && process.argv[1].endsWith('balanceLadder.mjs')) {
    const t0 = performance.now();
    const { bossResults, progressionSummary } = await runLadderMeasurementsParallel();
    console.log('=== Boss-Balance (je 300 Kämpfe, Mensch ~400ms vs Boss-KI) ===');
    for (const res of bossResults) {
        console.log(
            `Arena ${res.arenaId} (${res.bossName}, ${res.bossPower}C): ` +
            `Passend [${res.matchingLabel}, ${res.matchingPower}C]=${res.matchingWinPct.toFixed(1)}% | ` +
            `Unpassend [${res.unsuitableLabel}, ${res.unsuitablePower}C]=${res.unsuitableWinPct.toFixed(1)}% | ` +
            `Delta=${res.deltaPct >= 0 ? '+' : ''}${res.deltaPct.toFixed(1)}pp`
        );
    }
    console.log('\n=== Durchlauf-Simulation (200 Läufe ab 100 C) ===');
    console.log(progressionSummary);
    console.log(`Laufzeit: ${((performance.now() - t0) / 1000).toFixed(2)}s`);
}
