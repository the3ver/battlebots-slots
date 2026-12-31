/**
 * Arena Ladder Progression, Boss Instantiation & Dead-End Recovery Service.
 * Pure domain logic — no DOM access, no direct storage calls.
 */
import { ALL_PARTS } from '../data/parts.js';
import { ARENAS, TOTAL_ARENAS, getArenaById } from '../data/arenas.js';
import { isWinResult } from './battleEngine.js';
import { calculateRepairCost, calculateSellPrice } from './workshop.js';
import { getCheapestWeaponCost } from './market.js';
import { uuid } from '../utils/helpers.js';

export const EMERGENCY_WEAPON_ID = 'wpn001';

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

    const defeatedBosses = Array.isArray(raw.defeatedBosses)
        ? [...new Set(raw.defeatedBosses.filter((id) => Number.isInteger(id) && id >= 1 && id <= TOTAL_ARENAS))]
        : [];
    // A defeated boss always opens the next arena, whatever the stored value says
    const stored = Number.isInteger(raw.highestUnlockedArena) ? raw.highestUnlockedArena : 1;
    const highestUnlocked = Math.max(1, Math.min(TOTAL_ARENAS, Math.max(stored, ...defeatedBosses.map((id) => id + 1))));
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

    const normalized = {
        highestUnlockedArena: highestUnlocked,
        selectedArenaId: selected,
        arenaWins,
        defeatedBosses,
        completedLadder: defeatedBosses.includes(TOTAL_ARENAS),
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
    const arena = getArenaById(arenaId);
    if (!arena) throw new Error(`Unbekannte Arena: ${arenaId}`);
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

const isIntact = (part) => Boolean(part && (part.currentHP ?? 0) > 0);
const isWeapon = (part) => part?.type === 'Waffe';

/**
 * A robot can enter a battle without losing on tick 0 with >= 1 intact weapon
 * and, if a Rumpf is equipped, an intact one.
 */
export function isRobotBattleReady(robot) {
    if (!robot) return false;
    const hasIntactWeapon = ['L-Arm', 'R-Arm'].some((slot) => isWeapon(robot[slot]) && isIntact(robot[slot]));
    return hasIntactWeapon && (!robot['Rumpf'] || isIntact(robot['Rumpf']));
}

/**
 * Can the player get battle ready by own means? Equipping and unequipping are free (so a
 * broken Rumpf never blocks), every other part may be sold, then a weapon repaired or bought.
 * Without a market offer yet (empty after a reload) the whole catalog counts.
 */
function canBecomeBattleReady(player, marketItems, allParts) {
    const tools = player.tools || [];
    const owned = [...Object.values(player.robot || {}), ...(player.inventory || [])].filter(Boolean);
    const weapons = owned.filter(isWeapon);
    if (weapons.some(isIntact)) return true;

    const credits = player.credits || 0;
    const fundsKeeping = (kept) => owned.reduce(
        (sum, part) => (part === kept ? sum : sum + calculateSellPrice(part, tools)),
        credits
    );
    const offer = marketItems?.length ? marketItems : allParts;

    return weapons.some((w) => calculateRepairCost(w, tools) <= fundsKeeping(w))
        || offer.some((item) => isWeapon(item) && item.cost <= fundsKeeping(null));
}

/** Dead end (Sackgasse): not battle ready and no way to get there by own means. */
export function checkDeadEndStatus(player, marketItems = null, allParts = ALL_PARTS) {
    if (!player || isRobotBattleReady(player.robot) || canBecomeBattleReady(player, marketItems, allParts)) {
        return { isDeadEnd: false, reason: null };
    }
    const ownsWeapon = [...Object.values(player.robot || {}), ...(player.inventory || [])].some(isWeapon);
    return {
        isDeadEnd: true,
        reason: ownsWeapon ? 'broken_weapons' : 'no_weapon',
        // Enough credits for a weapon, only the current offer has none the player can pay
        marketLacksWeapon: (player.credits || 0) >= getCheapestWeaponCost(allParts),
    };
}

/**
 * Free emergency loaner weapon so a player can NEVER get stuck. A broken Rumpf moves to
 * the inventory (an intact own one replaces it, a bot without Rumpf may fight). Own broken
 * parts stay unrepaired and the loaner has no sell value (see calculateSellPrice), so the
 * help cannot be turned into credits or free repairs.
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

    let message = 'Leihwaffe einsatzbereit!';
    const takeFromInventory = (matches) => {
        const index = player.inventory.findIndex((p) => p && matches(p));
        return index === -1 ? null : player.inventory.splice(index, 1)[0];
    };
    const equip = (slot, part) => {
        if (player.robot[slot]) player.inventory.push(player.robot[slot]);
        player.robot[slot] = part;
    };

    const arms = ['L-Arm', 'R-Arm'];
    if (!arms.some((slot) => isWeapon(player.robot[slot]) && isIntact(player.robot[slot]))) {
        // An intact own weapon first, then an earlier loaner (restored), else a new loaner
        let weapon = takeFromInventory((p) => isWeapon(p) && isIntact(p))
            || takeFromInventory((p) => isWeapon(p) && p.loaner);
        if (!weapon) {
            weapon = createPartInstance(EMERGENCY_WEAPON_ID, allParts);
            weapon.loaner = true;
            message = `Leihwaffe "${weapon.name}" erhalten`;
        }
        if (weapon.loaner) weapon.currentHP = weapon.stats.hp;
        equip('L-Arm', weapon);
    }

    if (player.robot['Rumpf'] && !isIntact(player.robot['Rumpf'])) {
        equip('Rumpf', takeFromInventory((p) => p.slot === 'Rumpf' && isIntact(p)));
        message += ' · Kaputten Rumpf abgelegt';
    }

    return { success: true, reason: status.reason, message };
}
