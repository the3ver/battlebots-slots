/**
 * Battle Engine Service for Battlebots-Slots
 * Matchmaking, robot power calculation, and battle reward calculation.
 * Core combat simulation lives in js/services/battleSim.js.
 */
import { ALL_PARTS } from '../data/parts.js';
import { uuid } from '../utils/helpers.js';
import { listPrice } from './pricing.js';
import { withBaseTorso } from '../data/baseTorso.js';

export function getRobotPower(robot) {
    if (!robot) return 0;
    return Object.values(robot).reduce((sum, item) => sum + listPrice(item), 0);
}

export function isWinResult(result) {
    return result === 'win' || result === 'win_tko' || result === 'win_torso';
}

export function resolveOpponentPowerBounds(playerPower, powerRange = null) {
    let minPower = playerPower > 0 ? Math.floor(playerPower * 0.85) : 0;
    let maxPower = playerPower > 0 ? Math.ceil(playerPower * 1.15) : 100;

    if (powerRange && typeof powerRange.min === 'number' && typeof powerRange.max === 'number') {
        const rangeMin = Math.max(0, Math.floor(powerRange.min));
        const rangeMax = Math.max(rangeMin, Math.ceil(powerRange.max));
        minPower = Math.max(rangeMin, Math.min(rangeMax, minPower));
        maxPower = Math.min(rangeMax, Math.max(rangeMin, maxPower));
        if (minPower > maxPower) {
            minPower = maxPower;
        }
    }

    return { minPower, maxPower };
}

export function generateOpponent(playerRobot, allParts = ALL_PARTS, rng = Math.random, options = {}) {
    const playerPower = getRobotPower(playerRobot);
    const opponent = {
        'L-Arm': null,
        'R-Arm': null,
        'Rumpf': null,
        'Beine': null,
        'Energie': null,
    };

    // 1. Zähle die vom Spieler ausgerüsteten Slots & Waffen
    // Der Rumpf zählt immer mit: ohne gekauften tritt der Basis-Rumpf an
    const playerSlots = Object.values(withBaseTorso(playerRobot)).filter(Boolean);
    const playerWeaponCount = (playerRobot?.['L-Arm'] ? 1 : 0) + (playerRobot?.['R-Arm'] ? 1 : 0);
    const playerHasLegs = !!playerRobot?.['Beine'];
    const playerHasEnergy = !!playerRobot?.['Energie'];

    // 2. Ziel-Budget: 85% bis 115% des Spielerwerts, optional begrenzt durch Arena-Spanne
    const { minPower, maxPower } = resolveOpponentPowerBounds(playerPower, options?.powerRange || null);
    const powerMultiplier = 0.85 + rng() * 0.3; // 0.85 - 1.15
    const rawTarget = Math.max(20, Math.round(playerPower * powerMultiplier));
    const targetPower = options?.powerRange
        ? Math.max(minPower, Math.min(maxPower, rawTarget))
        : rawTarget;
    let remainingBudget = targetPower;
    let currentPower = 0;

    // 3. Bestimme die Slots, die der Gegner belegen soll
    const slotsToFill = ['Rumpf', 'L-Arm'];

    // Zweite Waffe nur, wenn der Spieler auch 2 Waffen führt und das Budget ausreicht
    if (playerWeaponCount >= 2 && remainingBudget >= 60) {
        slotsToFill.push('R-Arm');
    }

    // Beine spiegeln
    if (playerHasLegs || playerSlots.length >= 3) {
        slotsToFill.push('Beine');
    }

    // Energie-Kern spiegeln
    if (playerHasEnergy || playerSlots.length >= 4) {
        slotsToFill.push('Energie');
    }

    // Höchste Rarity-Stufe ermitteln, die der Spieler besitzt
    const rarityRanks = { gewöhnlich: 1, selten: 2, super_selten: 3, episch: 4, legendär: 5 };
    const maxPlayerRarityRank = Object.values(playerRobot || {}).reduce((max, part) => {
        if (!part) return max;
        return Math.max(max, rarityRanks[part.rarity] || 1);
    }, 1);

    // 4. Teile für jeden Slot auswählen, die ins Budget und die Rarity-Klasse passen
    for (let i = 0; i < slotsToFill.length; i++) {
        const slot = slotsToFill[i];
        const partType = (slot === 'L-Arm' || slot === 'R-Arm') ? 'Arm' : slot;
        const slotsRemaining = slotsToFill.length - i;
        const idealSlotBudget = Math.max(15, Math.round(remainingBudget / slotsRemaining));
        const maxCostForThisSlot = Math.max(15, remainingBudget - (slotsRemaining - 1) * 10);

        // Kandidaten filtern
        let candidates = allParts.filter(p =>
            p.slot === partType &&
            p.type !== 'Werkzeug' &&
            p.cost <= maxCostForThisSlot &&
            (rarityRanks[p.rarity] || 1) <= maxPlayerRarityRank + 1
        );

        // Fallback: Wenn keine Kandidaten im Budget, nimm das günstigste Teil des Typs
        if (candidates.length === 0) {
            const allOfSlot = allParts.filter(p => p.slot === partType && p.type !== 'Werkzeug');
            if (allOfSlot.length > 0) {
                const cheapest = allOfSlot.reduce((min, p) => p.cost < min.cost ? p : min, allOfSlot[0]);
                candidates = [cheapest];
            }
        }

        if (candidates.length > 0) {
            // Sortiere nach Nähe zum idealen Slot-Budget
            candidates.sort((a, b) => Math.abs(a.cost - idealSlotBudget) - Math.abs(b.cost - idealSlotBudget));
            const pickIndex = Math.floor(rng() * Math.min(2, candidates.length));
            const chosen = candidates[pickIndex];

            opponent[slot] = {
                ...chosen,
                instanceId: uuid(),
                currentHP: chosen.stats?.hp || 50
            };
            currentPower += chosen.cost;
            remainingBudget = Math.max(0, targetPower - currentPower);
        }
    }

    // 5. Nachjustierung (Issue #13): stelle sicher, dass das Gegner-Budget in [minPower, maxPower] liegt
    if ((playerPower > 0 || options?.powerRange) && (currentPower < minPower || currentPower > maxPower)) {
        const adjustTowardsBounds = (allowHigherRarity) => {
            for (let iter = 0; iter < 12; iter++) {
                if (currentPower >= minPower && currentPower <= maxPower) break;
                const needHigher = currentPower < minPower;
                let bestSwap = null;
                let bestDist = Infinity;

                for (const slot of slotsToFill) {
                    const currentPart = opponent[slot];
                    if (!currentPart) continue;
                    const partType = (slot === 'L-Arm' || slot === 'R-Arm') ? 'Arm' : slot;
                    const pool = allParts.filter(p =>
                        p.slot === partType &&
                        p.type !== 'Werkzeug' &&
                        p.id !== currentPart.id &&
                        (allowHigherRarity || (rarityRanks[p.rarity] || 1) <= maxPlayerRarityRank + 1)
                    );

                    for (const candidate of pool) {
                        const newPower = currentPower - currentPart.cost + candidate.cost;
                        if (needHigher && candidate.cost <= currentPart.cost) continue;
                        if (!needHigher && candidate.cost >= currentPart.cost) continue;
                        if (needHigher && newPower > maxPower) continue;
                        if (!needHigher && newPower < minPower) continue;

                        const dist = Math.abs(newPower - targetPower);
                        if (dist < bestDist) {
                            bestDist = dist;
                            bestSwap = { slot, candidate, newPower };
                        }
                    }
                }

                if (!bestSwap) break;
                opponent[bestSwap.slot] = {
                    ...bestSwap.candidate,
                    instanceId: uuid(),
                    currentHP: bestSwap.candidate.stats?.hp || 50,
                };
                currentPower = bestSwap.newPower;
            }
        };

        adjustTowardsBounds(false);
        if (currentPower < minPower || currentPower > maxPower) {
            adjustTowardsBounds(true);
        }
    }

    return opponent;
}

export function calculateBattleRewards(result, opponent, playerStartHP, playerCurrentHP, options = {}) {
    let baseReward = 0;
    let bonusReward = 0;

    const opponentPower = getRobotPower(opponent);
    const rewardMultiplier = typeof options?.rewardMultiplier === 'number' && options.rewardMultiplier > 0
        ? options.rewardMultiplier
        : 1;

    if (isWinResult(result)) {
        baseReward = Math.round((50 + Math.round(opponentPower * 0.2)) * rewardMultiplier);
        const hpLost = Math.max(0, playerStartHP - playerCurrentHP);
        const hpLostPercentage = playerStartHP > 0 ? (hpLost / playerStartHP) : 0;
        bonusReward = Math.max(0, Math.round(baseReward * (1 - hpLostPercentage)));
    } else if (result === 'draw') {
        baseReward = Math.round(25 * rewardMultiplier);
        bonusReward = 0;
    } else { // 'loss', 'loss_tko', 'loss_torso', 'surrender'
        baseReward = 10;
        bonusReward = 0;
    }

    return {
        result,
        baseReward,
        bonusReward,
        totalReward: baseReward + bonusReward
    };
}
