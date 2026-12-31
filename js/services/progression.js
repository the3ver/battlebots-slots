/**
 * Arena Ladder Progression, Boss Instantiation & Dead-End Recovery Service.
 * Pure domain logic — no DOM access, no direct storage calls.
 */
import { ALL_PARTS } from '../data/parts.js';
import { ARENAS, TOTAL_ARENAS, getArenaById } from '../data/arenas.js';
import { isWinResult } from './battleEngine.js';
import { calculateRepairCost, calculateSellPrice } from './workshop.js';
import { uuid } from '../utils/helpers.js';

export const EMERGENCY_WEAPON_ID = 'wpn001';
export const EMERGENCY_TORSO_ID = 'arm001';

export function createInitialProgression() {
    return {
        highestUnlockedArena: 1,
        selectedArenaId: 1,
        arenaWins: {},
        defeatedBosses: [],
        completedLadder: false,
    };
}

export function normalizeProgression(player) {
    const raw = player?.progression;
    const base = createInitialProgression();
    if (!raw || typeof raw !== 'object') {
        if (player && typeof player === 'object') {
            player.progression = base;
        }
        return base;
    }

    const highestUnlocked = Number.isInteger(raw.highestUnlockedArena)
        ? Math.max(1, Math.min(TOTAL_ARENAS, raw.highestUnlockedArena))
        : 1;
    const selected = Number.isInteger(raw.selectedArenaId)
        ? Math.max(1, Math.min(highestUnlocked, raw.selectedArenaId))
        : highestUnlocked;

    const arenaWins = {};
    if (raw.arenaWins && typeof raw.arenaWins === 'object' && !Array.isArray(raw.arenaWins)) {
        for (const [key, val] of Object.entries(raw.arenaWins)) {
            const numKey = Number(key);
            if (Number.isInteger(numKey) && numKey >= 1 && numKey <= TOTAL_ARENAS && Number.isInteger(val) && val >= 0) {
                arenaWins[String(numKey)] = val;
            }
        }
    }

    const defeatedBosses = Array.isArray(raw.defeatedBosses)
        ? [...new Set(raw.defeatedBosses.filter((id) => Number.isInteger(id) && id >= 1 && id <= TOTAL_ARENAS))]
        : [];

    const normalized = {
        highestUnlockedArena: highestUnlocked,
        selectedArenaId: selected,
        arenaWins,
        defeatedBosses,
        completedLadder: Boolean(raw.completedLadder || defeatedBosses.includes(TOTAL_ARENAS)),
    };

    if (player && typeof player === 'object') {
        player.progression = normalized;
    }
    return normalized;
}

export function getArenaWins(progression, arenaId) {
    const raw = progression?.arenaWins?.[String(arenaId)];
    return Number.isInteger(raw) && raw >= 0 ? raw : 0;
}

export function isArenaUnlocked(progression, arenaId) {
    const highest = progression?.highestUnlockedArena || 1;
    return arenaId >= 1 && arenaId <= highest;
}

export function isBossDefeated(progression, arenaId) {
    return Array.isArray(progression?.defeatedBosses) && progression.defeatedBosses.includes(arenaId);
}

export function isBossUnlocked(progression, arenaId) {
    const arena = getArenaById(arenaId);
    if (!arena) return false;
    if (!isArenaUnlocked(progression, arenaId)) return false;
    return isBossDefeated(progression, arenaId) || getArenaWins(progression, arenaId) >= arena.winsRequired;
}

export function selectArena(player, arenaId) {
    const prog = normalizeProgression(player);
    if (!isArenaUnlocked(prog, arenaId)) {
        return { success: false, error: 'Arena ist noch gesperrt.' };
    }
    prog.selectedArenaId = arenaId;
    return { success: true, selectedArenaId: arenaId };
}

function createPartInstance(partId, allParts = ALL_PARTS, instancePrefix = null) {
    if (!partId) return null;
    const base = allParts.find((p) => p.id === partId);
    if (!base) return null;
    return {
        ...JSON.parse(JSON.stringify(base)),
        instanceId: instancePrefix ? `${instancePrefix}-${partId}` : uuid(),
        currentHP: base.stats?.hp ?? 50,
    };
}

export function buildBossRobot(arenaId, allParts = ALL_PARTS) {
    const arena = getArenaById(arenaId);
    if (!arena?.boss) return null;
    const robot = {
        'L-Arm': null,
        'R-Arm': null,
        'Rumpf': null,
        'Beine': null,
        'Energie': null,
    };
    for (const [slot, partId] of Object.entries(arena.boss.parts)) {
        if (partId) {
            robot[slot] = createPartInstance(partId, allParts, arena.boss.id);
        }
    }
    return robot;
}

export function getArenaRewardMultiplier(arenaId, progression) {
    const arena = getArenaById(arenaId);
    if (!arena) return 1;
    const baseMult = arena.rewardMultiplier || 1;
    const highest = progression?.highestUnlockedArena || 1;
    // Earlier already-cleared arenas remain playable, but pay slightly less than pushing forward
    if (arenaId < highest) {
        return Number((baseMult * 0.75).toFixed(2));
    }
    return baseMult;
}

/**
 * Applies ladder progression after a battle completes.
 * Defeats NEVER remove progress. First-time boss victory unlocks the next arena
 * and grants a one-time bonus (credits + part).
 */
export function recordArenaBattleOutcome(player, { arenaId, isBoss = false, result }, allParts = ALL_PARTS) {
    const prog = normalizeProgression(player);
    const arena = getArenaById(arenaId) || ARENAS[0];
    const won = isWinResult(result);

    const summary = {
        arenaId: arena.id,
        arenaName: arena.name,
        isBoss: Boolean(isBoss),
        won,
        winsBefore: getArenaWins(prog, arena.id),
        winsAfter: getArenaWins(prog, arena.id),
        winsRequired: arena.winsRequired,
        bossNewlyUnlocked: false,
        bossDefeatedFirstTime: false,
        nextArenaUnlocked: null,
        ladderCompletedFirstTime: false,
        bossBonusCredits: 0,
        bossBonusPart: null,
    };

    if (!won) {
        return summary;
    }

    if (!isBoss) {
        const wasUnlocked = isBossUnlocked(prog, arena.id);
        const nextWins = summary.winsBefore + 1;
        prog.arenaWins[String(arena.id)] = nextWins;
        summary.winsAfter = nextWins;
        summary.bossNewlyUnlocked = !wasUnlocked && nextWins >= arena.winsRequired;
        return summary;
    }

    // Boss defeated
    const alreadyDefeated = isBossDefeated(prog, arena.id);
    if (!alreadyDefeated) {
        prog.defeatedBosses.push(arena.id);
        summary.bossDefeatedFirstTime = true;

        const reward = arena.boss?.reward;
        if (reward) {
            if (typeof reward.credits === 'number' && reward.credits > 0) {
                player.credits = (player.credits || 0) + reward.credits;
                summary.bossBonusCredits = reward.credits;
            }
            if (reward.partId) {
                const partInstance = createPartInstance(reward.partId, allParts);
                if (partInstance) {
                    if (!Array.isArray(player.inventory)) player.inventory = [];
                    player.inventory.push(partInstance);
                    summary.bossBonusPart = partInstance;
                }
            }
        }

        if (arena.id < TOTAL_ARENAS && prog.highestUnlockedArena < arena.id + 1) {
            prog.highestUnlockedArena = arena.id + 1;
            prog.selectedArenaId = arena.id + 1;
            summary.nextArenaUnlocked = getArenaById(arena.id + 1);
        }

        if (arena.id === TOTAL_ARENAS && !prog.completedLadder) {
            prog.completedLadder = true;
            summary.ladderCompletedFirstTime = true;
        }
    }

    return summary;
}

/**
 * Checks whether the player's currently equipped robot can enter a battle
 * without losing immediately on tick 0 (needs >= 1 intact weapon and, if equipped, an intact Rumpf).
 */
export function isRobotBattleReady(robot) {
    if (!robot) return false;
    const hasIntactWeapon = ['L-Arm', 'R-Arm'].some((slot) => {
        const p = robot[slot];
        return Boolean(p && p.type === 'Waffe' && typeof p.currentHP === 'number' && p.currentHP > 0);
    });
    if (!hasIntactWeapon) return false;

    const torso = robot['Rumpf'];
    if (torso && (typeof torso.currentHP !== 'number' || torso.currentHP <= 0)) {
        return false;
    }
    return true;
}

/**
 * Determines whether the player is in a dead end (Sackgasse):
 * cannot assemble a fight-ready robot from equipped parts, inventory,
 * affordable repairs, or currently available affordable market weapons.
 */
export function checkDeadEndStatus(player, marketItems = null, allParts = ALL_PARTS) {
    if (!player) return { isDeadEnd: false, reason: null };

    const robot = player.robot || {};
    const inventory = Array.isArray(player.inventory) ? player.inventory : [];
    const tools = Array.isArray(player.tools) ? player.tools : [];
    const credits = typeof player.credits === 'number' ? player.credits : 0;

    // Already battle-ready?
    if (isRobotBattleReady(robot)) {
        return { isDeadEnd: false, reason: null };
    }

    const allOwnedParts = [
        ...Object.values(robot).filter(Boolean),
        ...inventory.filter(Boolean),
    ];

    const weapons = allOwnedParts.filter((p) => p.type === 'Waffe');
    const hasIntactWeapon = weapons.some((w) => (w.currentHP ?? 0) > 0);
    const equippedTorsoBroken = Boolean(robot['Rumpf'] && (robot['Rumpf'].currentHP ?? 0) <= 0);
    const hasIntactInventoryTorso = inventory.some((p) => p && p.slot === 'Rumpf' && (p.currentHP ?? 0) > 0);

    // If we have an intact weapon and torso is either intact, absent, or swappable from inventory
    if (hasIntactWeapon && (!equippedTorsoBroken || hasIntactInventoryTorso)) {
        return { isDeadEnd: false, reason: null };
    }

    // Minimum cost to get an intact weapon
    let weaponFixCost = 0;
    if (!hasIntactWeapon) {
        const minWeaponRepair = weapons.length > 0
            ? Math.min(...weapons.map((w) => calculateRepairCost(w, tools)))
            : Infinity;

        const marketPool = Array.isArray(marketItems) ? marketItems : allParts;
        const cheapestAvailableWeapon = marketPool
            .filter((p) => p && p.type === 'Waffe' && typeof p.cost === 'number')
            .reduce((min, p) => Math.min(min, p.cost), Infinity);

        weaponFixCost = Math.min(minWeaponRepair, cheapestAvailableWeapon);
    }

    // Minimum cost to fix broken equipped torso (if no intact torso in inventory)
    let torsoFixCost = 0;
    if (equippedTorsoBroken && !hasIntactInventoryTorso) {
        torsoFixCost = calculateRepairCost(robot['Rumpf'], tools);
    }

    const totalNeeded = weaponFixCost + torsoFixCost;
    if (Number.isFinite(totalNeeded) && credits >= totalNeeded) {
        return { isDeadEnd: false, reason: null };
    }

    // Can the player sell spare inventory items (excluding the weapon they'd need to repair) to afford it?
    if (weapons.length === 0 && Number.isFinite(totalNeeded)) {
        const sellableValue = inventory.reduce((sum, p) => sum + calculateSellPrice(p, tools), 0);
        if (credits + sellableValue >= totalNeeded) {
            return { isDeadEnd: false, reason: null };
        }
    }

    if (weapons.length === 0) {
        return { isDeadEnd: true, reason: 'no_weapon' };
    }
    if (!hasIntactWeapon) {
        return { isDeadEnd: true, reason: 'broken_weapons' };
    }
    return { isDeadEnd: true, reason: 'broken_torso' };
}

/**
 * Applies free emergency recovery in Arena 1 so a player can NEVER get stuck:
 * - Repairs broken equipped parts (or best owned weapon/torso) for free,
 * - Or supplies & equips a free starter Notfall-Bot (Rostiger Bohrer + Schrottplatten) if missing.
 */
export function applyEmergencyRecovery(player, marketItems = null, allParts = ALL_PARTS) {
    const status = checkDeadEndStatus(player, marketItems, allParts);
    if (!status.isDeadEnd) {
        return { success: false, error: 'Kein Notfall — dein Bot ist einsatzbereit oder reparabel.' };
    }

    if (!player.robot) {
        player.robot = { 'L-Arm': null, 'R-Arm': null, 'Rumpf': null, 'Beine': null, 'Energie': null };
    }
    if (!Array.isArray(player.inventory)) {
        player.inventory = [];
    }

    const actions = [];

    // 1. Repair all broken equipped parts for free
    let repairedCount = 0;
    for (const part of Object.values(player.robot)) {
        if (part && part.stats && typeof part.stats.hp === 'number' && (part.currentHP ?? 0) < part.stats.hp) {
            part.currentHP = part.stats.hp;
            repairedCount++;
        }
    }

    // 2. Ensure player has an equipped intact weapon
    const hasEquippedWeapon = ['L-Arm', 'R-Arm'].some((slot) => {
        const p = player.robot[slot];
        return Boolean(p && p.type === 'Waffe' && (p.currentHP ?? 0) > 0);
    });

    if (!hasEquippedWeapon) {
        // Check inventory for any weapon, repair & equip it
        const invWeaponIdx = player.inventory.findIndex((p) => p && p.type === 'Waffe');
        if (invWeaponIdx !== -1) {
            const [wpn] = player.inventory.splice(invWeaponIdx, 1);
            if (wpn.stats?.hp) wpn.currentHP = wpn.stats.hp;
            player.robot['L-Arm'] = wpn;
            repairedCount++;
        } else {
            // Grant free emergency weapon
            const emergencyWeapon = createPartInstance(EMERGENCY_WEAPON_ID, allParts);
            if (emergencyWeapon) {
                player.robot['L-Arm'] = emergencyWeapon;
                actions.push(`Notfall-Waffe "${emergencyWeapon.name}" erhalten`);
            }
        }
    }

    // 3. Ensure player has an equipped intact torso if missing
    if (!player.robot['Rumpf']) {
        const invTorsoIdx = player.inventory.findIndex((p) => p && p.slot === 'Rumpf');
        if (invTorsoIdx !== -1) {
            const [torso] = player.inventory.splice(invTorsoIdx, 1);
            if (torso.stats?.hp) torso.currentHP = torso.stats.hp;
            player.robot['Rumpf'] = torso;
            repairedCount++;
        } else {
            const emergencyTorso = createPartInstance(EMERGENCY_TORSO_ID, allParts);
            if (emergencyTorso) {
                player.robot['Rumpf'] = emergencyTorso;
                actions.push(`Notfall-Rumpf "${emergencyTorso.name}" erhalten`);
            }
        }
    }

    if (repairedCount > 0) {
        actions.unshift(`${repairedCount} Teil(e) kostenlos notrepariert`);
    }

    // Keep player on Arena 1 if needed, never take away unlocked progress
    normalizeProgression(player);

    return {
        success: true,
        reason: status.reason,
        message: actions.join(' · ') || 'Notfall-Bot einsatzbereit!',
    };
}
