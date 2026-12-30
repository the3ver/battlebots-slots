/**
 * Battle Engine Service for Battlebots-Slots
 * Pure logic for calculations, opponent generation, and combat resolutions
 */
import { BASE_ENERGY_MAX, BASE_ENERGY_REGEN } from '../config/constants.js';
import { ALL_PARTS } from '../data/parts.js';
import { uuid } from '../utils/helpers.js';
import { getActiveSetBonuses } from './workshop.js';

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

function calculateMaxEnergy(parts) {
    const energyCore = Object.values(parts || {}).find(p => p?.slot === 'Energie');
    const coreActive = energyCore && energyCore.currentHP > 0;
    return BASE_ENERGY_MAX + (coreActive ? (energyCore.stats?.maxEnergy || 0) : 0);
}

function calculateEnergyRegen(parts) {
    return Object.values(parts || {}).reduce((sum, part) => {
        if (part && part.currentHP > 0 && typeof part.stats?.energyGen === 'number') {
            return sum + part.stats.energyGen;
        }
        return sum;
    }, BASE_ENERGY_REGEN);
}

export function initOpponentAttackTimers(battleState, startTime = (typeof performance !== 'undefined' ? performance.now() : 0), rng = Math.random) {
    Object.entries(battleState.opponentBattleParts || {}).forEach(([slot, item]) => {
        if (item && item.type === 'Waffe') {
            const cooldown = item.stats?.cooldown || 2000;
            const startDelay = cooldown * rng();
            battleState.lastOpponentAttack[slot] = startTime - cooldown + startDelay;
        }
    });
}

export function setupBattleState(playerRobot, opponentRobot, rng = Math.random) {
    const playerBattleParts = JSON.parse(JSON.stringify(playerRobot));
    const opponentBattleParts = JSON.parse(JSON.stringify(opponentRobot));

    const playerFlags = {
        lastStandUsed: false,
        setReviveUsed: false,
        dashUntil: 0,
        setBonuses: getActiveSetBonuses(playerRobot),
    };
    const opponentFlags = {
        lastStandUsed: false,
        setReviveUsed: false,
        dashUntil: 0,
        setBonuses: getActiveSetBonuses(opponentRobot),
    };

    // 1. Passive Antriebs-Boni (Speed / Tempo) anwenden -> senkt Waffen-Abklingzeit
    const playerLegs = playerBattleParts['Beine'];
    if (playerLegs && playerLegs.stats?.speed) {
        const speedMultiplier = Math.max(0.5, 1 - playerLegs.stats.speed);
        Object.values(playerBattleParts).forEach(weapon => {
            if (weapon?.type === 'Waffe' && weapon.stats?.cooldown) {
                weapon.stats.cooldown = Math.max(200, Math.round(weapon.stats.cooldown * speedMultiplier));
            }
        });
    }

    const opponentLegs = opponentBattleParts['Beine'];
    if (opponentLegs && opponentLegs.stats?.speed) {
        const speedMultiplier = Math.max(0.5, 1 - opponentLegs.stats.speed);
        Object.values(opponentBattleParts).forEach(weapon => {
            if (weapon?.type === 'Waffe' && weapon.stats?.cooldown) {
                weapon.stats.cooldown = Math.max(200, Math.round(weapon.stats.cooldown * speedMultiplier));
            }
        });
    }

    // 2. Cooldown-Reduktionseffekte (z. B. aus Energiekernen)
    Object.values(playerBattleParts).forEach(part => {
        if (part?.special?.effect === 'cooldown_reduction') {
            Object.values(playerBattleParts).forEach(weapon => {
                if (weapon?.type === 'Waffe' && weapon.stats) {
                    weapon.stats.cooldown = Math.max(200, weapon.stats.cooldown - part.special.value);
                }
            });
        }
    });

    Object.values(opponentBattleParts).forEach(part => {
        if (part?.special?.effect === 'cooldown_reduction') {
            Object.values(opponentBattleParts).forEach(weapon => {
                if (weapon?.type === 'Waffe' && weapon.stats) {
                    weapon.stats.cooldown = Math.max(200, weapon.stats.cooldown - part.special.value);
                }
            });
        }
    });

    let playerMaxEnergy = calculateMaxEnergy(playerBattleParts);
    const playerEnergyRegen = calculateEnergyRegen(playerBattleParts);
    let playerCurrentEnergy = playerMaxEnergy;

    let opponentMaxEnergy = calculateMaxEnergy(opponentBattleParts);
    const opponentEnergyRegen = calculateEnergyRegen(opponentBattleParts);
    let opponentCurrentEnergy = opponentMaxEnergy;

    // Initial Boost Effekte (nur aus intakten Teilen)
    const playerBoost = Object.values(playerBattleParts).find(p => p?.special?.effect === 'initial_boost' && p.currentHP > 0);
    if (playerBoost) playerCurrentEnergy *= playerBoost.special.value;

    const opponentBoost = Object.values(opponentBattleParts).find(p => p?.special?.effect === 'initial_boost' && p.currentHP > 0);
    if (opponentBoost) opponentCurrentEnergy *= opponentBoost.special.value;

    const playerStartHP = Object.values(playerRobot).reduce((sum, p) => sum + (p ? (p.currentHP || 0) : 0), 0);

    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    const playerCooldowns = {};
    const opponentCooldowns = {};
    const lastPlayerAttack = {};
    const lastOpponentAttack = {};

    Object.entries(playerBattleParts).forEach(([slot, item]) => {
        if (item && item.type === 'Waffe') {
            playerCooldowns[slot] = 0;
            lastPlayerAttack[slot] = 0;
        }
    });

    Object.entries(opponentBattleParts).forEach(([slot, item]) => {
        if (item && item.type === 'Waffe') {
            opponentCooldowns[slot] = 0;
        }
    });

    const battleState = {
        active: true,
        playerBattleParts,
        opponentBattleParts,
        playerFlags,
        opponentFlags,
        playerMaxEnergy,
        playerEnergyRegen,
        playerCurrentEnergy,
        opponentMaxEnergy,
        opponentEnergyRegen,
        opponentCurrentEnergy,
        playerStartHP,
        playerCooldowns,
        opponentCooldowns,
        lastPlayerAttack,
        lastOpponentAttack,
        playerDashCooldown: 0,
        lastPlayerDash: 0,
        opponentDashCooldown: 0,
        lastOpponentDash: 0,
        lastFrameTime: now
    };

    initOpponentAttackTimers(battleState, now, rng);
    return battleState;
}

export function performDash(battleState, isPlayer = true, energyCost = 8, cooldown = 5000, duration = 1200, timestamp = (typeof performance !== 'undefined' ? performance.now() : 0)) {
    const parts = isPlayer ? battleState.playerBattleParts : battleState.opponentBattleParts;
    const legs = parts?.['Beine'];
    if (!legs || (typeof legs.currentHP === 'number' && legs.currentHP <= 0)) {
        return { success: false, error: 'Keine funktionierenden Beine vorhanden' };
    }

    const currentEnergy = isPlayer ? battleState.playerCurrentEnergy : battleState.opponentCurrentEnergy;
    if (currentEnergy < energyCost) {
        return { success: false, error: 'Nicht genug Energie für Ausweich-Dash' };
    }

    const lastDash = isPlayer ? (battleState.lastPlayerDash || 0) : (battleState.lastOpponentDash || 0);
    const elapsed = timestamp - lastDash;
    if (elapsed < cooldown && lastDash > 0) {
        return { success: false, error: 'Dash ist noch in Abklingzeit' };
    }

    if (isPlayer) {
        battleState.playerCurrentEnergy -= energyCost;
        battleState.lastPlayerDash = timestamp;
        battleState.playerDashCooldown = cooldown;
    } else {
        battleState.opponentCurrentEnergy -= energyCost;
        battleState.lastOpponentDash = timestamp;
        battleState.opponentDashCooldown = cooldown;
    }

    const flags = isPlayer
        ? (battleState.playerFlags ||= { lastStandUsed: false, setReviveUsed: false, dashUntil: 0, setBonuses: {} })
        : (battleState.opponentFlags ||= { lastStandUsed: false, setReviveUsed: false, dashUntil: 0, setBonuses: {} });
    flags.dashUntil = timestamp + duration;
    return { success: true, legs, duration };
}

export function getEffectiveCooldown(weapon, attackerParts, defenderParts, attackerFlags = null) {
    if (!weapon || !weapon.stats) return 2000;
    let cd = weapon.stats.cooldown || 2000;

    // Check Jagd (3 Teile Waffen des Blutsaugers: +20% Angriffsgeschwindigkeit bei < 50% Gegner-HP)
    const bloodsuckerCount = getBloodsuckerSetCount(attackerParts, attackerFlags);
    if (bloodsuckerCount >= 3 && defenderParts) {
        let defMaxHP = 0;
        let defCurrentHP = 0;
        Object.values(defenderParts).forEach(part => {
            if (part && typeof part.stats?.hp === 'number') {
                defMaxHP += part.stats.hp;
                defCurrentHP += Math.max(0, part.currentHP || 0);
            }
        });

        if (defMaxHP > 0 && (defCurrentHP / defMaxHP) < 0.50) {
            cd = Math.max(200, Math.round(cd * 0.80)); // 20% verkürzte Abklingzeit
        }
    }

    return cd;
}

function getBloodsuckerSetCount(parts, flags = null) {
    if (flags?.setBonuses && typeof flags.setBonuses['Waffen des Blutsaugers'] === 'number') {
        return flags.setBonuses['Waffen des Blutsaugers'];
    }
    if (!parts) return 0;
    const bonuses = getActiveSetBonuses(parts);
    return bonuses['Waffen des Blutsaugers'] || 0;
}

export function handleAttack(
    attackerParts,
    defenderParts,
    weaponSlot,
    attackerEnergyState = null,
    defenderEnergyState = null,
    rng = Math.random,
    timestamp = (typeof performance !== 'undefined' ? performance.now() : 0),
    combatContext = {}
) {
    const events = [];
    const weapon = attackerParts[weaponSlot];
    if (!weapon || !weapon.stats) {
        return { events, success: false };
    }

    const attackerFlags = combatContext?.attackerFlags || null;
    const defenderFlags = combatContext?.defenderFlags || {};
    const defenderAttackTimers = combatContext?.defenderAttackTimers || null;

    // 1. Ausweich-Prüfung (Aktiv Dash oder Passiver Dodge)
    const isDashing = Boolean(defenderFlags.dashUntil && timestamp < defenderFlags.dashUntil);

    const defLegs = defenderParts['Beine'];
    const passiveDodge = (defLegs && defLegs.currentHP > 0 && typeof defLegs.stats?.dodge === 'number') ? defLegs.stats.dodge : 0;

    const dodgePart = Object.values(defenderParts).find(p => p?.special?.effect === 'dodge_chance');
    const specialDodge = (dodgePart && dodgePart.currentHP > 0) ? (dodgePart.special.value || 0) : 0;

    const totalDodgeChance = passiveDodge + specialDodge;

    if (isDashing || (totalDodgeChance > 0 && rng() < totalDodgeChance)) {
        const torso = Object.values(defenderParts).find(p => p?.slot === 'Rumpf') || Object.values(defenderParts).find(p => p);
        if (torso) {
            events.push({ 
                type: 'dodge', 
                targetInstanceId: torso.instanceId, 
                text: isDashing ? 'DASH!' : 'Ausgewichen!' 
            });
        }
        return { events, success: true, dodged: true, isDashing };
    }

    // 2. Ziel ermitteln
    const targetableParts = Object.values(defenderParts).filter(p => p && typeof p.currentHP === 'number' && p.currentHP > 0);
    if (targetableParts.length === 0) {
        return { events, success: false };
    }

    const targetIndex = Math.floor(rng() * targetableParts.length);
    const target = targetableParts[targetIndex];

    // 3. Basisschaden berechnen (80% - 120%)
    let damage = Math.round(weapon.stats.damage * (0.8 + rng() * 0.4));

    // Rüstungsdurchdringung (armor_pierce)
    if (weapon.special?.effect === 'armor_pierce' && target.slot === 'Rumpf') {
        damage = Math.round(damage * weapon.special.value);
    }

    // Rampage: Schaden skaliert mit fehlenden HP des Angreifers
    if (weapon.special?.effect === 'rampage') {
        const attackerTorso = Object.values(attackerParts).find(p => p?.slot === 'Rumpf');
        if (attackerTorso && attackerTorso.stats?.hp) {
            const missingHpPercent = 1 - (attackerTorso.currentHP / attackerTorso.stats.hp);
            const damageMultiplier = 1 + (missingHpPercent * (weapon.special.value - 1));
            damage = Math.round(damage * damageMultiplier);
        }
    }

    // 4. Schadensreflexion (damage_reflect)
    const reflectPart = Object.values(defenderParts).find(p => p?.special?.effect === 'damage_reflect');
    if (reflectPart && reflectPart.currentHP > 0) {
        const reflectDamage = Math.round(damage * reflectPart.special.value);
        const attackerTorso = Object.values(attackerParts).find(p => p?.slot === 'Rumpf');
        if (attackerTorso && reflectDamage > 0) {
            attackerTorso.currentHP = Math.max(0, attackerTorso.currentHP - reflectDamage);
            events.push({
                type: 'reflect',
                targetInstanceId: attackerTorso.instanceId,
                damage: reflectDamage
            });
        }
    }

    // 5. Schaden zufügen
    target.currentHP -= damage;

    // Letztes Gefecht (last_stand)
    if (target.currentHP <= 0 && target.special?.effect === 'last_stand' && !defenderFlags.lastStandUsed) {
        target.currentHP = 1;
        defenderFlags.lastStandUsed = true;
        events.push({
            type: 'last_stand',
            targetInstanceId: target.instanceId,
            text: 'Überlebt!'
        });
    } else if (target.currentHP <= 0 && target.slot === 'Rumpf' && getBloodsuckerSetCount(defenderParts, defenderFlags) >= 4 && !defenderFlags.setReviveUsed) {
        // Unsterblichkeit (4 Teile Waffen des Blutsaugers): Einmalige sofortige Rumpf-Wiederbelebung auf 30% HP
        defenderFlags.setReviveUsed = true;
        const maxTorsoHP = target.stats?.hp || 100;
        const reviveAmount = Math.max(1, Math.round(maxTorsoHP * 0.30));
        target.currentHP = reviveAmount;
        events.push({
            type: 'revive',
            targetInstanceId: target.instanceId,
            healAmount: reviveAmount,
            text: '🩸 WIEDERBELEBT!'
        });
    } else {
        events.push({
            type: 'damage',
            targetInstanceId: target.instanceId,
            damage
        });
    }

    if (target.currentHP <= 0) {
        target.currentHP = 0;
    }

    // 6. Lebensraub (lifesteal) & Durst (2 Teile Waffen des Blutsaugers: +10% Lebensraub)
    let lifestealRate = (weapon.special?.effect === 'lifesteal') ? (weapon.special.value || 0) : 0;
    const attackerBloodsuckerCount = getBloodsuckerSetCount(attackerParts, attackerFlags);
    if (attackerBloodsuckerCount >= 2) {
        lifestealRate += 0.10;
    }

    if (lifestealRate > 0 && damage > 0) {
        const healAmount = Math.round(damage * lifestealRate);
        const torso = Object.values(attackerParts).find(p => p?.slot === 'Rumpf');
        if (torso && torso.stats?.hp && healAmount > 0) {
            torso.currentHP = Math.min(torso.stats.hp, torso.currentHP + healAmount);
            events.push({
                type: 'heal',
                targetInstanceId: torso.instanceId,
                healAmount,
                text: `+${healAmount} 🩸`
            });
        }
    }


    // 7. Energie-Absaugung (energy_drain)
    if (weapon.special?.effect === 'energy_drain') {
        const drainAmount = weapon.special.value;
        if (defenderEnergyState) {
            defenderEnergyState.currentEnergy = Math.max(0, defenderEnergyState.currentEnergy - drainAmount);
        }
        if (attackerEnergyState) {
            const energyCap = Math.max(attackerEnergyState.maxEnergy, attackerEnergyState.currentEnergy);
            attackerEnergyState.currentEnergy = Math.min(energyCap, attackerEnergyState.currentEnergy + drainAmount);
        }
        events.push({
            type: 'energy_drain',
            drainAmount
        });
    }

    // 8. Cooldown Haste (cooldown_haste)
    const hastePart = Object.values(defenderParts).find(p => p?.special?.effect === 'cooldown_haste');
    if (hastePart && hastePart.currentHP > 0 && defenderAttackTimers) {
        Object.keys(defenderAttackTimers).forEach(slot => {
            if (defenderAttackTimers[slot] !== 0) {
                defenderAttackTimers[slot] -= hastePart.special.value;
            }
        });
    }

    return { events, success: true, target, damage };
}

export function updateCombatTick(battleState, deltaTime) {
    const prevPlayerMax = battleState.playerMaxEnergy;
    const prevOpponentMax = battleState.opponentMaxEnergy;

    battleState.playerMaxEnergy = calculateMaxEnergy(battleState.playerBattleParts);
    battleState.playerEnergyRegen = calculateEnergyRegen(battleState.playerBattleParts);

    battleState.opponentMaxEnergy = calculateMaxEnergy(battleState.opponentBattleParts);
    battleState.opponentEnergyRegen = calculateEnergyRegen(battleState.opponentBattleParts);

    if (battleState.playerMaxEnergy < prevPlayerMax) {
        battleState.playerCurrentEnergy = Math.min(battleState.playerCurrentEnergy, battleState.playerMaxEnergy);
    }
    if (battleState.playerCurrentEnergy < battleState.playerMaxEnergy) {
        battleState.playerCurrentEnergy = Math.min(
            battleState.playerMaxEnergy,
            battleState.playerCurrentEnergy + battleState.playerEnergyRegen * deltaTime
        );
    }

    if (battleState.opponentMaxEnergy < prevOpponentMax) {
        battleState.opponentCurrentEnergy = Math.min(battleState.opponentCurrentEnergy, battleState.opponentMaxEnergy);
    }
    if (battleState.opponentCurrentEnergy < battleState.opponentMaxEnergy) {
        battleState.opponentCurrentEnergy = Math.min(
            battleState.opponentMaxEnergy,
            battleState.opponentCurrentEnergy + battleState.opponentEnergyRegen * deltaTime
        );
    }

    // Frame-basierte Effekte (shield_recharge, self_repair)
    const applyTickEffects = (parts, currentEnergy) => {
        Object.values(parts).forEach(part => {
            if (!part || !part.stats || typeof part.currentHP !== 'number' || part.currentHP <= 0) return;

            if (part.special?.effect === 'shield_recharge' && currentEnergy > 0) {
                part.currentHP = Math.min(part.stats.hp, part.currentHP + part.special.value * deltaTime);
            }
            if (part.special?.effect === 'self_repair') {
                Object.values(parts).forEach(p_to_repair => {
                    if (p_to_repair && p_to_repair.stats && typeof p_to_repair.currentHP === 'number' && p_to_repair.currentHP > 0) {
                        p_to_repair.currentHP = Math.min(p_to_repair.stats.hp, p_to_repair.currentHP + part.special.value * deltaTime);
                    }
                });
            }
        });
    };

    applyTickEffects(battleState.playerBattleParts, battleState.playerCurrentEnergy);
    applyTickEffects(battleState.opponentBattleParts, battleState.opponentCurrentEnergy);
}

export function checkEndCondition(playerParts, opponentParts) {
    if (!playerParts || !opponentParts) return null;

    const isPlayerAlive = Object.values(playerParts).some(p => p && typeof p.currentHP === 'number' && p.currentHP > 0);
    const isOpponentAlive = Object.values(opponentParts).some(p => p && typeof p.currentHP === 'number' && p.currentHP > 0);

    // 1. Roboter komplett zerstört
    if (!isPlayerAlive) return 'loss';
    if (!isOpponentAlive) return 'win';

    // 2. Waffen-Verfügbarkeit prüfen (T.K.O. / Wehrlosigkeit)
    const playerHasWeapon = Object.values(playerParts).some(p => p?.type === 'Waffe' && typeof p.currentHP === 'number' && p.currentHP > 0);
    const opponentHasWeapon = Object.values(opponentParts).some(p => p?.type === 'Waffe' && typeof p.currentHP === 'number' && p.currentHP > 0);

    // Beide ohne Waffen -> Unentschieden
    if (!playerHasWeapon && !opponentHasWeapon) return 'draw';

    // Gegner ohne Waffen -> Sofortiges T.K.O. / Sieg für den Spieler!
    if (!opponentHasWeapon) return 'win_tko';

    // Spieler ohne Waffen -> Niederlage durch Entwaffnung
    if (!playerHasWeapon) return 'loss_tko';

    return null;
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
