/**
 * Boss balance & 200-run full ladder progression simulation for Battlebots-Slots.
 * Imported by scripts/measure-balance.mjs (and runnable standalone).
 */
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { ALL_PARTS } from '../js/data/parts.js';
import { RARITY_CONFIG } from '../js/config/rarity.js';
import { ARENAS, TOTAL_ARENAS, getArenaById } from '../js/data/arenas.js';
import { createBattle, step, mapSimResultForSide } from '../js/services/battleSim.js';
import { generateOpponent, calculateBattleRewards, getRobotPower, isWinResult } from '../js/services/battleEngine.js';
import { generateMarketItems, buyMarketItem } from '../js/services/market.js';
import { equipItem, unequipItem, repairItem, sellItem, calculateRepairCost, calculateSellPrice } from '../js/services/workshop.js';
import {
    createInitialProgression,
    buildBossRobot,
    getArenaRewardMultiplier,
    isBossUnlocked,
    isBossDefeated,
    recordArenaBattleOutcome,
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
        // Recommended power ~120 C (Boss Eisenschädel: strong Rumpf, no Energie)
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
        // Recommended power ~320 C (Boss Klingen-Tänzer: dual Klinge + Magnet-Schweber)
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
        // Recommended power ~2050 C (Boss Omega-Titan, Unzerstörbarer Kern + Phasen-Teleporter + Vibro-Klinge)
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
        won: isWinResult(mapped),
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

// --- Simulated player: repairs first, keeps a repair reserve, fills all five slots,
// upgrades the weakest slot, carries the category the next boss is weak to ---

const BUILD_ORDER = ['L-Arm', 'R-Arm', 'Rumpf', 'Beine', 'Energie'];
const REPAIR_ORDER = ['Rumpf', 'L-Arm', 'R-Arm', 'Beine', 'Energie'];
const REPAIR_RESERVE = 0.2; // share of the bot value kept for the next repair bill

const slotType = (slot) => (slot === 'L-Arm' || slot === 'R-Arm') ? 'Arm' : slot;

// Energy a weapon needs per second compared to what the robot's core supplies
function isStarved(weapon, robot) {
    if (!weapon.stats.energyCost) return false;
    const demand = weapon.stats.energyCost / (weapon.stats.cooldown / 1000);
    return demand > (robot.Energie?.stats.energyGen ?? 0) / 2 + 1;
}

function partValue(part, arena, robot) {
    if (!part) return 0;
    if (part.type !== 'Waffe') return part.cost;
    const matches = arena.boss.recommendedCategories.includes(part.category);
    return part.cost * (matches ? 1.35 : 1) * (isStarved(part, robot) ? 0.4 : 1);
}

function repairEquipped(player) {
    for (const slot of REPAIR_ORDER) {
        const part = player.robot[slot];
        if (part && calculateRepairCost(part, player.tools) <= player.credits) {
            repairItem(player, part.instanceId);
        }
    }
}

function equipBestFromInventory(player, arena) {
    for (const slot of BUILD_ORDER) {
        const current = player.robot[slot];
        const currentValue = current && current.currentHP > 0 ? partValue(current, arena, player.robot) : 0;
        const [best] = player.inventory
            .filter((p) => p.slot === slotType(slot) && p.currentHP > 0)
            .sort((a, b) => partValue(b, arena, player.robot) - partValue(a, arena, player.robot));
        if (best && partValue(best, arena, player.robot) > currentValue) {
            equipItem(player, best.instanceId, slot);
        }
    }
}

// A destroyed part that is too expensive to repair still raises the opponents' strength:
// trade it in and put the money into parts that work
function scrapWrecks(player) {
    for (const [slot, part] of Object.entries(player.robot)) {
        if (part && part.currentHP <= 0) unequipItem(player, slot);
    }
    sellSpares(player);
    repairEquipped(player);
}

function sellSpares(player) {
    for (const item of [...player.inventory]) {
        sellItem(player, item.instanceId);
    }
}

function botValue(robot) {
    return Object.values(robot).reduce((s, p) => s + (p && !p.loaner ? p.cost : 0), 0);
}

function pickPurchase(player, market, arena) {
    const reserve = Math.round(botValue(player.robot) * REPAIR_RESERVE);
    let best = null;
    for (const item of market) {
        if (item.type === 'Werkzeug') continue;
        const rich = player.credits >= item.cost * 3;
        for (const slot of BUILD_ORDER.filter((s) => slotType(s) === item.slot)) {
            const current = player.robot[slot];
            const usable = current && !current.loaner ? current : null;
            const tradeIn = usable ? calculateSellPrice(usable, player.tools) : 0;
            // Empty slots come first; spending the reserve is fine to fill them
            const empty = !usable;
            if (item.cost > player.credits + tradeIn - (empty ? 0 : reserve)) continue;
            // No single part may eat the budget of the other four
            if (!rich && item.cost > Math.max(60, arena.recommendedPower * 0.3)) continue;
            const gain = partValue(item, arena, player.robot) - partValue(usable, arena, player.robot);
            if (!empty && (gain <= 0 || (!rich && gain < partValue(usable, arena, player.robot) * 0.2))) continue;
            const score = gain + (empty ? 1000 - BUILD_ORDER.indexOf(slot) * 100 : 0);
            if (!best || score > best.score) best = { item, slot, score, tradeIn };
        }
    }
    return best;
}

// Money left over: repair discounts pay off for a rich player
function buyTools(player, market) {
    for (const item of market) {
        const owned = player.tools.some((t) => t.id === item.id);
        if (item.type === 'Werkzeug' && !owned && player.credits >= item.cost * 3) {
            buyMarketItem(player, ALL_PARTS, item.id);
        }
    }
}

// Keeps losing with a single weapon: trade the most expensive other part for a second one
function freeMoneyForWeapon(player) {
    const weapons = ['L-Arm', 'R-Arm'].filter((s) => player.robot[s]).length;
    if (weapons === 2) return;
    const [slot] = ['Rumpf', 'Beine', 'Energie']
        .filter((s) => player.robot[s] && !player.robot[s].loaner && player.robot[s].cost >= 40)
        .sort((a, b) => player.robot[b].cost - player.robot[a].cost);
    if (!slot) return;
    unequipItem(player, slot);
    sellSpares(player);
}

// Not battle ready: drop a torso that cannot be repaired, repair or buy a weapon and
// sell everything else for it if the credits alone do not reach
function buyBare(player, market) {
    if (player.robot.Rumpf && player.robot.Rumpf.currentHP <= 0) {
        unequipItem(player, 'Rumpf');
        sellSpares(player);
    }
    if (isRobotBattleReady(player.robot)) return;
    repairEquipped(player);
    if (isRobotBattleReady(player.robot)) return;
    for (const slot of Object.keys(player.robot)) {
        if (player.robot[slot]?.type !== 'Waffe') unequipItem(player, slot);
    }
    sellSpares(player);
    repairEquipped(player);
    if (isRobotBattleReady(player.robot)) return;
    const [weapon] = market
        .filter((p) => p.type === 'Waffe')
        .sort((a, b) => a.cost - b.cost);
    if (!weapon) return;
    for (const slot of Object.keys(player.robot)) unequipItem(player, slot);
    sellSpares(player);
    const bought = buyMarketItem(player, ALL_PARTS, weapon.id);
    if (bought.success) equipItem(player, bought.item.instanceId, 'L-Arm');
}

function simulatePlayerShopAndEquip(player, arena, rng, lossStreak) {
    // The game creates the offer right after the fight, before anything is sold or repaired
    const creditsAfterFight = player.credits;

    equipBestFromInventory(player, arena);
    sellSpares(player);
    repairEquipped(player);
    scrapWrecks(player);
    if (lossStreak >= 3) freeMoneyForWeapon(player);

    const origRandom = Math.random;
    Math.random = rng;
    let market;
    try {
        market = generateMarketItems(ALL_PARTS, 6, RARITY_CONFIG, creditsAfterFight);
    } finally {
        Math.random = origRandom;
    }

    buyTools(player, market);
    let offer = [...market];
    for (let pick = pickPurchase(player, offer, arena); pick; pick = pickPurchase(player, offer, arena)) {
        const current = player.robot[pick.slot];
        if (current) {
            unequipItem(player, pick.slot);
            if (!current.loaner) sellItem(player, current.instanceId);
        }
        const bought = buyMarketItem(player, ALL_PARTS, pick.item.id);
        if (!bought.success) break;
        equipItem(player, bought.item.instanceId, pick.slot);
        offer = offer.filter((p) => p !== pick.item);
    }
    repairEquipped(player);

    if (!isRobotBattleReady(player.robot)) buyBare(player, market);

    // Dead end against the current market: free loaner
    let usedEmergency = false;
    if (!isRobotBattleReady(player.robot)) {
        usedEmergency = applyEmergencyRecovery(player, market, ALL_PARTS).success;
    }

    return { usedEmergency };
}

// Decides with what the ladder shows, own strength against the recommended one: goes back
// while labelled "Unterlegen" (< 0.75). After defeats or with broken parts it earns money
// where the bot is labelled "Stark überlegen" (> 1.2).
function chooseArena(player, losses) {
    const power = getRobotPower(player.robot);
    const damaged = Object.values(player.robot).some((p) => p && p.currentHP <= 0);
    const farming = damaged || losses >= 2;
    let id = player.progression.highestUnlockedArena;
    while (id > 1) {
        if (power >= getArenaById(id).recommendedPower * (farming ? 1.2 : 0.75)) break;
        id--;
    }
    return getArenaById(id);
}

function isReadyForBoss(player, arena) {
    if (!isBossUnlocked(player.progression, arena.id) || isBossDefeated(player.progression, arena.id)) return false;
    const parts = Object.values(player.robot).filter(Boolean);
    if (parts.some((p) => p.currentHP < p.stats.hp * 0.9)) return false;
    const hasMatchingWeapon = parts.some(
        (p) => p.type === 'Waffe' && arena.boss.recommendedCategories.includes(p.category)
    );
    return getRobotPower(player.robot) >= arena.recommendedPower * (hasMatchingWeapon ? 0.85 : 1.1);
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
    let lossStreak = 0;

    while (fights < MAX_FIGHTS_PER_RUN && !player.progression.completedLadder) {
        const goal = getArenaById(player.progression.highestUnlockedArena);

        const { usedEmergency } = simulatePlayerShopAndEquip(player, goal, rng, lossStreak);
        if (usedEmergency) emergencyRecoveries++;

        if (!isRobotBattleReady(player.robot)) {
            deadEnd = true;
            break;
        }

        const arena = chooseArena(player, lossStreak);
        const fightBoss = isReadyForBoss(player, goal);
        const arenaId = fightBoss ? goal.id : arena.id;
        const playerPower = getRobotPower(player.robot);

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
        lossStreak = isWinResult(result) ? 0 : lossStreak + 1;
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
