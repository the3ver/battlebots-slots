/**
 * Battle Engine Service for Battlebots-Slots
 * Matchmaking, robot power calculation, and battle reward calculation.
 * Core combat simulation lives in js/services/battleSim.js.
 */
import { ALL_PARTS } from '../data/parts.js';
import { uuid } from '../utils/helpers.js';

export function getRobotPower(robot) {
    if (!robot) return 0;
    return Object.values(robot).reduce((sum, item) => sum + (item ? (item.cost || 0) : 0), 0);
}

export function generateOpponent(playerRobot, allParts = ALL_PARTS, rng = Math.random) {
    const playerPower = getRobotPower(playerRobot);
    const opponent = {
        'L-Arm': null,
        'R-Arm': null,
        'Rumpf': null,
        'Beine': null,
        'Energie': null,
    };

    // 1. Zähle die vom Spieler ausgerüsteten Slots & Waffen
    const playerSlots = Object.keys(playerRobot || {}).filter(s => playerRobot[s] !== null);
    const playerWeaponCount = (playerRobot?.['L-Arm'] ? 1 : 0) + (playerRobot?.['R-Arm'] ? 1 : 0);
    const playerHasLegs = !!playerRobot?.['Beine'];
    const playerHasEnergy = !!playerRobot?.['Energie'];

    // 2. Ziel-Budget: 85% bis 115% des Spielerwerts (in gleicher Liga/Klasse)
    const powerMultiplier = 0.85 + rng() * 0.3; // 0.85 - 1.15
    const targetPower = Math.max(20, Math.round(playerPower * powerMultiplier));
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

    return opponent;
}

export function calculateBattleRewards(result, opponent, playerStartHP, playerCurrentHP) {
    let baseReward = 0;
    let bonusReward = 0;

    const opponentPower = getRobotPower(opponent);

    if (result === 'win' || result === 'win_tko') {
        baseReward = 50 + Math.round(opponentPower * 0.2);
        const hpLost = Math.max(0, playerStartHP - playerCurrentHP);
        const hpLostPercentage = playerStartHP > 0 ? (hpLost / playerStartHP) : 0;
        bonusReward = Math.max(0, Math.round(baseReward * (1 - hpLostPercentage)));
    } else if (result === 'draw') {
        baseReward = 25;
        bonusReward = 0;
    } else { // 'loss', 'loss_tko', 'surrender'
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
