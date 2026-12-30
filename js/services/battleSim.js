/**
 * Pure deterministic battle simulation for Battlebots-Slots.
 * Zero DOM, zero wall-clock (performance.now/Date.now), zero Math.random.
 * State is a plain JSON-serializable object with symmetric sides 'a' and 'b'.
 */
import { BASE_ENERGY_MAX, BASE_ENERGY_REGEN } from '../config/constants.js';
import { AI_TUNING, getCategoryMultiplier, isStrongAgainst } from '../data/weaponEffectiveness.js';
import { getActiveSetBonuses } from './workshop.js';

export const TICK_MS = 50;
export const DASH_ENERGY_COST = 8;
export const DASH_COOLDOWN_MS = 5000;
export const DASH_DURATION_MS = 1200;
export const ROBOT_SLOTS = ['L-Arm', 'R-Arm', 'Rumpf', 'Beine', 'Energie'];

const SLOT_RULES = {
    'L-Arm': { expectedSlot: 'Arm', expectedType: 'Waffe' },
    'R-Arm': { expectedSlot: 'Arm', expectedType: 'Waffe' },
    'Rumpf': { expectedSlot: 'Rumpf', expectedType: 'Panzerung' },
    'Beine': { expectedSlot: 'Beine', expectedType: 'Antrieb' },
    'Energie': { expectedSlot: 'Energie', expectedType: 'Energie' },
};

function isPlainObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function assertNonNegativeFinite(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        throw new Error(`Invalid battle input: ${label} must be a finite non-negative number`);
    }
}

function normalizeSeed(seed) {
    if (typeof seed === 'number') {
        if (!Number.isInteger(seed) || seed < 0 || seed > 0xFFFFFFFF) {
            throw new Error('Invalid seed: number seed must be an integer between 0 and 2^32 - 1');
        }
        return seed >>> 0;
    }
    if (typeof seed === 'string') {
        if (seed.length === 0) {
            throw new Error('Invalid seed: string seed must not be empty');
        }
        let h = 2166136261 >>> 0;
        for (let i = 0; i < seed.length; i++) {
            h ^= seed.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return h >>> 0;
    }
    throw new Error('Invalid seed: must be an integer in [0, 2^32 - 1] or a non-empty string');
}

function validateAndNormalizeParts(robot, sideLabel) {
    if (!isPlainObject(robot)) {
        throw new Error(`Invalid robot (${sideLabel}): expected a plain object`);
    }

    for (const key of Object.keys(robot)) {
        if (!Object.prototype.hasOwnProperty.call(SLOT_RULES, key)) {
            throw new Error(`Invalid robot (${sideLabel}): unknown slot "${key}"`);
        }
    }

    const parts = {};
    for (const slot of ROBOT_SLOTS) {
        const raw = robot[slot];
        if (raw === null || raw === undefined) {
            parts[slot] = null;
            continue;
        }
        if (!isPlainObject(raw)) {
            throw new Error(`Invalid robot (${sideLabel}): part in slot "${slot}" must be an object or null`);
        }

        const { expectedSlot, expectedType } = SLOT_RULES[slot];
        if (raw.slot !== undefined && raw.slot !== expectedSlot) {
            throw new Error(`Invalid robot (${sideLabel}): part in "${slot}" has incompatible slot "${raw.slot}"`);
        }
        if (raw.type !== undefined && raw.type !== expectedType) {
            throw new Error(`Invalid robot (${sideLabel}): part in "${slot}" has incompatible type "${raw.type}"`);
        }

        assertNonNegativeFinite(raw.currentHP, `${sideLabel}.${slot}.currentHP`);

        if (!isPlainObject(raw.stats)) {
            throw new Error(`Invalid robot (${sideLabel}): part in "${slot}" must have a stats object`);
        }
        for (const [statKey, statVal] of Object.entries(raw.stats)) {
            assertNonNegativeFinite(statVal, `${sideLabel}.${slot}.stats.${statKey}`);
        }

        if (raw.cost !== undefined) {
            assertNonNegativeFinite(raw.cost, `${sideLabel}.${slot}.cost`);
        }

        if (raw.special !== undefined && raw.special !== null) {
            if (!isPlainObject(raw.special)) {
                throw new Error(`Invalid robot (${sideLabel}): ${slot}.special must be an object`);
            }
            if (raw.special.value !== undefined) {
                assertNonNegativeFinite(raw.special.value, `${sideLabel}.${slot}.special.value`);
            }
        }

        parts[slot] = JSON.parse(JSON.stringify(raw));
    }

    return parts;
}

function getActiveEnergyCore(parts) {
    const core = parts?.['Energie'];
    return (core && core.currentHP > 0) ? core : null;
}

/**
 * Deterministic Mulberry32 PRNG step. Mutates state.rng (uint32) and returns [0, 1).
 */
function nextRandom(state) {
    let t = (state.rng + 0x6D2B79F5) >>> 0;
    state.rng = t;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function calculateEnergyRegen(parts) {
    return Object.values(parts || {}).reduce((sum, part) => {
        if (part && part.currentHP > 0 && typeof part.stats?.energyGen === 'number') {
            return sum + part.stats.energyGen;
        }
        return sum;
    }, BASE_ENERGY_REGEN);
}

function createSideState(robot, sideLabel) {
    const parts = validateAndNormalizeParts(robot, sideLabel);
    const setBonuses = getActiveSetBonuses(parts);

    // 1. Passive Antriebs-Boni (Speed / Tempo) -> senkt Waffen-Abklingzeit
    const legs = parts['Beine'];
    if (legs && legs.stats?.speed) {
        const speedMultiplier = Math.max(0.5, 1 - legs.stats.speed);
        Object.values(parts).forEach(weapon => {
            if (weapon?.type === 'Waffe' && weapon.stats?.cooldown) {
                weapon.stats.cooldown = Math.max(200, Math.round(weapon.stats.cooldown * speedMultiplier));
            }
        });
    }

    // 2. Cooldown-Reduktionseffekte (z. B. aus Energiekernen)
    Object.values(parts).forEach(part => {
        if (part?.special?.effect === 'cooldown_reduction') {
            Object.values(parts).forEach(weapon => {
                if (weapon?.type === 'Waffe' && weapon.stats) {
                    weapon.stats.cooldown = Math.max(200, weapon.stats.cooldown - part.special.value);
                }
            });
        }
    });

    const activeEnergyCore = getActiveEnergyCore(parts);
    const maxEnergy = BASE_ENERGY_MAX + (activeEnergyCore ? (activeEnergyCore.stats?.maxEnergy || 0) : 0);
    const energyRegen = calculateEnergyRegen(parts);
    let currentEnergy = maxEnergy;

    // Initial Boost Effekte (nur aus intakten Teilen)
    const boostPart = Object.values(parts).find(
        p => p && p.currentHP > 0 && p.special?.effect === 'initial_boost'
    );
    if (boostPart) {
        currentEnergy *= boostPart.special.value;
    }

    const startHP = Object.values(parts).reduce(
        (sum, p) => sum + (p && typeof p.currentHP === 'number' ? Math.max(0, p.currentHP) : 0),
        0
    );

    const lastAttackMs = {};
    Object.entries(parts).forEach(([slot, item]) => {
        if (item && item.type === 'Waffe') {
            lastAttackMs[slot] = null;
        }
    });

    return {
        parts,
        maxEnergy,
        currentEnergy,
        energyRegen,
        lastAttackMs,
        lastDashMs: null,
        dashUntilMs: 0,
        lastStandUsed: false,
        setReviveUsed: false,
        setBonuses,
        startHP,
    };
}

/**
 * Creates a fresh, JSON-serializable battle simulation state.
 * Sides 'a' and 'b' are completely symmetric.
 */
export function createBattle({ robotA, robotB, seed = 1 } = {}) {
    const normalizedSeed = normalizeSeed(seed);
    return {
        tick: 0,
        timeMs: 0,
        tickMs: TICK_MS,
        seed: normalizedSeed,
        rng: normalizedSeed,
        ended: false,
        result: null,
        sides: {
            a: createSideState(robotA, 'robotA'),
            b: createSideState(robotB, 'robotB'),
        },
    };
}

function assertSideFlags(sideState, label = 'side') {
    if (!sideState || typeof sideState !== 'object') {
        throw new Error(`Invalid battle state: missing ${label}`);
    }
    if (typeof sideState.lastStandUsed !== 'boolean') {
        throw new Error(`Invalid battle state: missing ${label}.lastStandUsed`);
    }
    if (typeof sideState.setReviveUsed !== 'boolean') {
        throw new Error(`Invalid battle state: missing ${label}.setReviveUsed`);
    }
    if (typeof sideState.dashUntilMs !== 'number' || !Number.isFinite(sideState.dashUntilMs)) {
        throw new Error(`Invalid battle state: missing ${label}.dashUntilMs`);
    }
    if (!sideState.setBonuses || typeof sideState.setBonuses !== 'object' || Array.isArray(sideState.setBonuses)) {
        throw new Error(`Invalid battle state: missing ${label}.setBonuses`);
    }
}

function getBloodsuckerSetCount(sideState) {
    if (!sideState || !sideState.setBonuses || typeof sideState.setBonuses !== 'object' || Array.isArray(sideState.setBonuses)) {
        throw new Error('Invalid battle state: missing sideState.setBonuses');
    }
    return sideState.setBonuses['Waffen des Blutsaugers'] || 0;
}

export function getEffectiveCooldown(weapon, attackerSide, defenderSide) {
    if (!weapon || !weapon.stats) return 2000;
    let cd = weapon.stats.cooldown || 2000;

    // Jagd (3 Teile Waffen des Blutsaugers): +20% Angriffsgeschwindigkeit bei < 50% Gegner-HP
    if (getBloodsuckerSetCount(attackerSide) >= 3 && defenderSide?.parts) {
        let defMaxHP = 0;
        let defCurrentHP = 0;
        Object.values(defenderSide.parts).forEach(part => {
            if (part && typeof part.stats?.hp === 'number') {
                defMaxHP += part.stats.hp;
                defCurrentHP += Math.max(0, part.currentHP || 0);
            }
        });

        if (defMaxHP > 0 && (defCurrentHP / defMaxHP) < 0.50) {
            cd = Math.max(200, Math.round(cd * 0.80));
        }
    }

    return cd;
}

export function getWeaponCooldownProgress(state, side, slot) {
    const attacker = state?.sides?.[side];
    const defender = state?.sides?.[side === 'a' ? 'b' : 'a'];
    const weapon = attacker?.parts?.[slot];
    if (!weapon || weapon.type !== 'Waffe' || !weapon.stats) {
        return { remainingMs: 0, totalMs: 0, progressPct: 0, ready: false };
    }
    const totalMs = getEffectiveCooldown(weapon, attacker, defender);
    const lastAttack = attacker.lastAttackMs[slot];
    if (lastAttack === null || lastAttack === undefined) {
        return { remainingMs: 0, totalMs, progressPct: 100, ready: true };
    }
    const elapsed = state.timeMs - lastAttack;
    const remainingMs = Math.max(0, totalMs - elapsed);
    const progressPct = Math.max(0, Math.min(100, (elapsed / totalMs) * 100));
    return { remainingMs, totalMs, progressPct, ready: elapsed >= totalMs };
}

export function getDashCooldownProgress(state, side) {
    const sideState = state?.sides?.[side];
    const legs = sideState?.parts?.['Beine'];
    if (!legs) {
        return { remainingMs: 0, totalMs: DASH_COOLDOWN_MS, progressPct: 0, ready: false };
    }
    const lastDash = sideState.lastDashMs;
    if (lastDash === null || lastDash === undefined) {
        return { remainingMs: 0, totalMs: DASH_COOLDOWN_MS, progressPct: 100, ready: true };
    }
    const elapsed = state.timeMs - lastDash;
    const remainingMs = Math.max(0, DASH_COOLDOWN_MS - elapsed);
    const progressPct = Math.max(0, Math.min(100, (elapsed / DASH_COOLDOWN_MS) * 100));
    return { remainingMs, totalMs: DASH_COOLDOWN_MS, progressPct, ready: elapsed >= DASH_COOLDOWN_MS };
}

function syncEnergyCaps(sideState) {
    const prevMaxEnergy = sideState.maxEnergy;
    const energyCore = sideState.parts?.['Energie'];
    const activeCore = getActiveEnergyCore(sideState.parts);
    const newMaxEnergy = BASE_ENERGY_MAX + (activeCore ? (activeCore.stats?.maxEnergy || 0) : 0);

    sideState.maxEnergy = newMaxEnergy;
    sideState.energyRegen = calculateEnergyRegen(sideState.parts);

    if ((newMaxEnergy < prevMaxEnergy || (energyCore && !activeCore)) && sideState.currentEnergy > newMaxEnergy) {
        sideState.currentEnergy = newMaxEnergy;
    }
}

function applyPassiveTick(sideState, dt) {
    syncEnergyCaps(sideState);

    if (sideState.currentEnergy < sideState.maxEnergy) {
        sideState.currentEnergy = Math.min(
            sideState.maxEnergy,
            sideState.currentEnergy + sideState.energyRegen * dt
        );
    }

    // Frame-basierte Effekte (shield_recharge, self_repair)
    Object.values(sideState.parts).forEach(part => {
        if (!part || !part.stats || typeof part.currentHP !== 'number' || part.currentHP <= 0) return;

        if (part.special?.effect === 'shield_recharge' && sideState.currentEnergy > 0) {
            part.currentHP = Math.min(part.stats.hp, part.currentHP + part.special.value * dt);
        }
        if (part.special?.effect === 'self_repair') {
            Object.values(sideState.parts).forEach(targetPart => {
                if (targetPart && targetPart.stats && typeof targetPart.currentHP === 'number' && targetPart.currentHP > 0) {
                    targetPart.currentHP = Math.min(targetPart.stats.hp, targetPart.currentHP + part.special.value * dt);
                }
            });
        }
    });
}

function processDash(state, side, events) {
    const sideState = state.sides[side];
    const legs = sideState.parts?.['Beine'];
    if (!legs || (typeof legs.currentHP === 'number' && legs.currentHP <= 0)) {
        return;
    }
    if (sideState.currentEnergy < DASH_ENERGY_COST) {
        return;
    }
    if (sideState.lastDashMs !== null && (state.timeMs - sideState.lastDashMs) < DASH_COOLDOWN_MS) {
        return;
    }

    sideState.currentEnergy -= DASH_ENERGY_COST;
    sideState.lastDashMs = state.timeMs;
    sideState.dashUntilMs = state.timeMs + DASH_DURATION_MS;

    events.push({
        type: 'dash',
        side,
        slot: 'Beine',
        targetInstanceId: legs.instanceId,
        durationMs: DASH_DURATION_MS,
        text: 'DASH! 💨',
    });
}

function findPartEntry(parts, predicate) {
    return Object.entries(parts || {}).find(([, p]) => p && predicate(p)) || null;
}

function resolveAttackTarget(state, defender, requestedTargetSlot = null) {
    if (
        typeof requestedTargetSlot === 'string' &&
        Object.prototype.hasOwnProperty.call(SLOT_RULES, requestedTargetSlot)
    ) {
        const requested = defender.parts?.[requestedTargetSlot];
        if (requested && typeof requested.currentHP === 'number' && requested.currentHP > 0) {
            return [requestedTargetSlot, requested];
        }
    }

    const targetableEntries = Object.entries(defender.parts).filter(
        ([, p]) => p && typeof p.currentHP === 'number' && p.currentHP > 0
    );
    if (targetableEntries.length === 0) {
        return null;
    }

    const targetIndex = Math.floor(nextRandom(state) * targetableEntries.length);
    return targetableEntries[targetIndex];
}

function calculateAttackDamage(state, weapon, attacker, target, targetSlot) {
    // Basisschaden berechnen (80% - 120%)
    let damage = Math.round(weapon.stats.damage * (0.8 + nextRandom(state) * 0.4));

    // Waffenkategorie-Stärke (kein Abzug sonst)
    const categoryMultiplier = getCategoryMultiplier(weapon.category, targetSlot);
    const strong = categoryMultiplier > 1;
    if (categoryMultiplier !== 1) {
        damage = Math.round(damage * categoryMultiplier);
    }

    // Rüstungsdurchdringung (armor_pierce)
    if (weapon.special?.effect === 'armor_pierce' && target.slot === 'Rumpf') {
        damage = Math.round(damage * weapon.special.value);
    }

    // Rampage: Schaden skaliert mit fehlenden HP des Angreifers
    if (weapon.special?.effect === 'rampage') {
        const attackerTorsoEntry = findPartEntry(attacker.parts, p => p.slot === 'Rumpf');
        const attackerTorso = attackerTorsoEntry?.[1];
        if (attackerTorso && attackerTorso.stats?.hp) {
            const missingHpPercent = 1 - (attackerTorso.currentHP / attackerTorso.stats.hp);
            const damageMultiplier = 1 + (missingHpPercent * (weapon.special.value - 1));
            damage = Math.round(damage * damageMultiplier);
        }
    }

    return { damage, strong };
}

function processAttack(state, attackerSide, weaponSlot, events, requestedTargetSlot = null) {
    if (typeof weaponSlot !== 'string') return;
    const defenderSide = attackerSide === 'a' ? 'b' : 'a';
    const attacker = state.sides[attackerSide];
    const defender = state.sides[defenderSide];

    const weapon = attacker.parts?.[weaponSlot];
    if (!weapon || weapon.type !== 'Waffe' || !weapon.stats || typeof weapon.currentHP !== 'number' || weapon.currentHP <= 0) {
        return;
    }

    const effectiveCooldown = getEffectiveCooldown(weapon, attacker, defender);
    const lastAttack = attacker.lastAttackMs[weaponSlot];
    if (lastAttack !== null && lastAttack !== undefined && (state.timeMs - lastAttack) < effectiveCooldown) {
        return;
    }

    const energyCost = weapon.stats.energyCost || 0;
    if (attacker.currentEnergy < energyCost) {
        return;
    }

    attacker.currentEnergy -= energyCost;
    attacker.lastAttackMs[weaponSlot] = state.timeMs;

    // 1. Ausweich-Prüfung (Aktiv Dash oder Passiver Dodge)
    const isDashing = Boolean(defender.dashUntilMs > 0 && state.timeMs < defender.dashUntilMs);
    const defLegs = defender.parts['Beine'];
    const passiveDodge = (defLegs && defLegs.currentHP > 0 && typeof defLegs.stats?.dodge === 'number') ? defLegs.stats.dodge : 0;
    const dodgeEntry = findPartEntry(defender.parts, p => p.special?.effect === 'dodge_chance');
    const specialDodge = (dodgeEntry && dodgeEntry[1].currentHP > 0) ? (dodgeEntry[1].special.value || 0) : 0;
    const totalDodgeChance = passiveDodge + specialDodge;

    if (isDashing || (totalDodgeChance > 0 && nextRandom(state) < totalDodgeChance)) {
        const torsoEntry = findPartEntry(defender.parts, p => p.slot === 'Rumpf') || findPartEntry(defender.parts, () => true);
        if (torsoEntry) {
            events.push({
                type: 'dodge',
                side: attackerSide,
                slot: weaponSlot,
                targetSide: defenderSide,
                targetSlot: torsoEntry[0],
                targetInstanceId: torsoEntry[1].instanceId,
                isDashing,
                text: isDashing ? 'DASH!' : 'Ausgewichen!',
            });
        }
        return;
    }

    // 2. Ziel ermitteln
    const targetEntry = resolveAttackTarget(state, defender, requestedTargetSlot);
    if (!targetEntry) {
        return;
    }
    const [targetSlot, target] = targetEntry;

    // 3. Schaden berechnen
    const { damage, strong } = calculateAttackDamage(state, weapon, attacker, target, targetSlot);

    // 4. Schadensreflexion (damage_reflect)
    const reflectEntry = findPartEntry(defender.parts, p => p.special?.effect === 'damage_reflect');
    if (reflectEntry && reflectEntry[1].currentHP > 0) {
        const reflectDamage = Math.round(damage * reflectEntry[1].special.value);
        const attackerTorsoEntry = findPartEntry(attacker.parts, p => p.slot === 'Rumpf');
        if (attackerTorsoEntry && reflectDamage > 0) {
            const [attackerTorsoSlot, attackerTorso] = attackerTorsoEntry;
            attackerTorso.currentHP = Math.max(0, attackerTorso.currentHP - reflectDamage);
            events.push({
                type: 'reflect',
                side: defenderSide,
                slot: reflectEntry[0],
                targetSide: attackerSide,
                targetSlot: attackerTorsoSlot,
                targetInstanceId: attackerTorso.instanceId,
                damage: reflectDamage,
            });
        }
    }

    // 5. Schaden zufügen
    target.currentHP -= damage;

    // Letztes Gefecht (last_stand)
    if (target.currentHP <= 0 && target.special?.effect === 'last_stand' && !defender.lastStandUsed) {
        target.currentHP = 1;
        defender.lastStandUsed = true;
        events.push({
            type: 'last_stand',
            side: attackerSide,
            slot: weaponSlot,
            targetSide: defenderSide,
            targetSlot,
            targetInstanceId: target.instanceId,
            damage,
            strong,
            text: 'Überlebt!',
        });
    } else if (
        target.currentHP <= 0 &&
        target.slot === 'Rumpf' &&
        getBloodsuckerSetCount(defender) >= 4 &&
        !defender.setReviveUsed
    ) {
        // Unsterblichkeit (4 Teile Waffen des Blutsaugers): Einmalige sofortige Rumpf-Wiederbelebung auf 30% HP
        defender.setReviveUsed = true;
        const maxTorsoHP = target.stats?.hp || 100;
        const reviveAmount = Math.max(1, Math.round(maxTorsoHP * 0.30));
        target.currentHP = reviveAmount;
        events.push({
            type: 'revive',
            side: attackerSide,
            slot: weaponSlot,
            targetSide: defenderSide,
            targetSlot,
            targetInstanceId: target.instanceId,
            healAmount: reviveAmount,
            text: '🩸 WIEDERBELEBT!',
        });
    } else {
        events.push({
            type: 'damage',
            side: attackerSide,
            slot: weaponSlot,
            targetSide: defenderSide,
            targetSlot,
            targetInstanceId: target.instanceId,
            damage,
            strong,
        });
    }

    if (target.currentHP <= 0) {
        target.currentHP = 0;
        if (target.slot === 'Energie') {
            syncEnergyCaps(defender);
        }
    }

    // 6. Lebensraub (lifesteal) & Durst (2 Teile Waffen des Blutsaugers: +10% Lebensraub)
    let lifestealRate = (weapon.special?.effect === 'lifesteal') ? (weapon.special.value || 0) : 0;
    if (getBloodsuckerSetCount(attacker) >= 2) {
        lifestealRate += 0.10;
    }

    if (lifestealRate > 0 && damage > 0) {
        const healAmount = Math.round(damage * lifestealRate);
        const torsoEntry = findPartEntry(attacker.parts, p => p.slot === 'Rumpf');
        if (torsoEntry && torsoEntry[1].stats?.hp && healAmount > 0) {
            const [torsoSlot, torso] = torsoEntry;
            torso.currentHP = Math.min(torso.stats.hp, torso.currentHP + healAmount);
            events.push({
                type: 'heal',
                side: attackerSide,
                slot: weaponSlot,
                targetSide: attackerSide,
                targetSlot: torsoSlot,
                targetInstanceId: torso.instanceId,
                healAmount,
                text: `+${healAmount} 🩸`,
            });
        }
    }

    // 7. Energie-Absaugung (energy_drain)
    if (weapon.special?.effect === 'energy_drain') {
        const drainAmount = weapon.special.value;
        defender.currentEnergy = Math.max(0, defender.currentEnergy - drainAmount);
        const energyCap = Math.max(attacker.maxEnergy, attacker.currentEnergy);
        attacker.currentEnergy = Math.min(energyCap, attacker.currentEnergy + drainAmount);
        events.push({
            type: 'energy_drain',
            side: attackerSide,
            slot: weaponSlot,
            targetSide: defenderSide,
            drainAmount,
        });
    }

    // 8. Cooldown Haste (cooldown_haste)
    const hasteEntry = findPartEntry(defender.parts, p => p.special?.effect === 'cooldown_haste');
    if (hasteEntry && hasteEntry[1].currentHP > 0) {
        const hasteValue = hasteEntry[1].special.value || 0;
        Object.keys(defender.lastAttackMs).forEach(slot => {
            if (defender.lastAttackMs[slot] !== null) {
                defender.lastAttackMs[slot] -= hasteValue;
            }
        });
    }
}

function evaluateSideDefeat(parts) {
    const isAlive = Object.values(parts).some(p => p && typeof p.currentHP === 'number' && p.currentHP > 0);
    if (!isAlive) return 'destroyed';

    const torso = parts['Rumpf'];
    if (torso && typeof torso.currentHP === 'number' && torso.currentHP <= 0) {
        return 'torso';
    }

    const hasWeapon = Object.values(parts).some(p => p?.type === 'Waffe' && typeof p.currentHP === 'number' && p.currentHP > 0);
    if (!hasWeapon) return 'tko';

    return null;
}

export function checkEndCondition(partsA, partsB) {
    if (!partsA || !partsB) return null;

    const defeatA = evaluateSideDefeat(partsA);
    const defeatB = evaluateSideDefeat(partsB);

    if (defeatA && defeatB) return { winner: null, reason: 'draw' };
    if (defeatA) return { winner: 'b', reason: defeatA };
    if (defeatB) return { winner: 'a', reason: defeatB };

    return null;
}

export function mapSimResultForSide(result, side = 'a') {
    if (!result) return null;
    if (result.winner === null) return 'draw';
    const won = result.winner === side;
    if (result.reason === 'tko') {
        return won ? 'win_tko' : 'loss_tko';
    }
    if (result.reason === 'torso') {
        return won ? 'win_torso' : 'loss_torso';
    }
    return won ? 'win' : 'loss';
}

function hasDashAction(list) {
    if (!Array.isArray(list)) return false;
    for (let i = 0; i < list.length; i++) {
        const action = list[i];
        if (action && typeof action === 'object' && action.type === 'dash') {
            return true;
        }
    }
    return false;
}

function collectExecutableAttacks(state, side, list) {
    if (!Array.isArray(list)) return [];
    const attacker = state.sides[side];
    const defender = state.sides[side === 'a' ? 'b' : 'a'];
    const seenSlots = new Set();
    const executable = [];
    let availableEnergy = attacker.currentEnergy;

    for (let i = 0; i < list.length; i++) {
        const action = list[i];
        if (!action || typeof action !== 'object' || action.type !== 'attack') continue;
        const slot = action.slot;
        if (typeof slot !== 'string' || seenSlots.has(slot)) continue;
        if (!Object.prototype.hasOwnProperty.call(attacker.parts, slot)) continue;

        const weapon = attacker.parts[slot];
        if (!weapon || weapon.type !== 'Waffe' || !weapon.stats || typeof weapon.currentHP !== 'number' || weapon.currentHP <= 0) {
            continue;
        }

        const effectiveCooldown = getEffectiveCooldown(weapon, attacker, defender);
        const lastAttack = attacker.lastAttackMs[slot];
        if (lastAttack !== null && lastAttack !== undefined && (state.timeMs - lastAttack) < effectiveCooldown) {
            continue;
        }

        const energyCost = weapon.stats.energyCost || 0;
        if (availableEnergy < energyCost) {
            continue;
        }

        seenSlots.add(slot);
        availableEnergy -= energyCost;
        const targetSlot = typeof action.targetSlot === 'string' ? action.targetSlot : null;
        executable.push({ type: 'attack', slot, targetSlot });
    }

    return executable;
}

/**
 * Advances the simulation by exactly one fixed step (state.tickMs).
 *
 * Resolution order per tick (documented & symmetric):
 * 1. Advance tick counter & simulation time (timeMs = tick * tickMs).
 * 2. Apply passive tick effects (energy regen, shield_recharge, self_repair) to sides 'a' and 'b'.
 * 3. Process at most one 'dash' input per side for 'a' and 'b' (simultaneous dashes protect against attacks in the same tick).
 * 4. Filter 'attack' inputs to executable actions (valid slot, intact weapon, ready cooldown, sufficient energy;
 *    at most one action per slot per side per tick) so invalid inputs never consume RNG:
 *    - When both sides have executable attacks in the same tick, the starting side is chosen via deterministic PRNG
 *      (nextRandom(state) < 0.5 ? ['a', 'b'] : ['b', 'a']) and attacks are interleaved round-robin
 *      so neither side has a structural first-mover advantage.
 *    - Invalid inputs (cooldown, energy, destroyed part, unknown slot/type) are silently ignored.
 * 5. Evaluate end condition once after all actions in the tick; if ended, emit 'end' event.
 *
 * @param {object} state - Battle state created by createBattle()
 * @param {{ a?: Array<{type: string, slot?: string}>, b?: Array<{type: string, slot?: string}> }} [inputs]
 * @returns {Array<object>} Events produced during this tick
 */
export function step(state, inputs = {}) {
    if (!state || state.ended) return [];
    assertSideFlags(state.sides?.a, 'sides.a');
    assertSideFlags(state.sides?.b, 'sides.b');

    const events = [];
    state.tick += 1;
    state.timeMs = state.tick * state.tickMs;
    const dt = state.tickMs / 1000;

    // 1. Passive tick effects (independent per side)
    applyPassiveTick(state.sides.a, dt);
    applyPassiveTick(state.sides.b, dt);

    const rawA = inputs?.a;
    const rawB = inputs?.b;

    // 2. Dashes resolve before attacks (at most one per side per tick)
    if (hasDashAction(rawA)) {
        processDash(state, 'a', events);
    }
    if (hasDashAction(rawB)) {
        processDash(state, 'b', events);
    }

    // 3. Attacks: filter to executable actions first so invalid inputs never touch RNG
    const attacksA = collectExecutableAttacks(state, 'a', rawA);
    const attacksB = collectExecutableAttacks(state, 'b', rawB);

    if (attacksA.length > 0 && attacksB.length > 0) {
        const order = nextRandom(state) < 0.5 ? ['a', 'b'] : ['b', 'a'];
        const queues = { a: attacksA, b: attacksB };
        const maxLen = Math.max(attacksA.length, attacksB.length);
        for (let i = 0; i < maxLen; i++) {
            for (const side of order) {
                if (i < queues[side].length) {
                    const action = queues[side][i];
                    processAttack(state, side, action.slot, events, action.targetSlot);
                }
            }
        }
    } else if (attacksA.length > 0) {
        for (const action of attacksA) {
            processAttack(state, 'a', action.slot, events, action.targetSlot);
        }
    } else if (attacksB.length > 0) {
        for (const action of attacksB) {
            processAttack(state, 'b', action.slot, events, action.targetSlot);
        }
    }

    // 4. End condition check
    const endResult = checkEndCondition(state.sides.a.parts, state.sides.b.parts);
    if (endResult) {
        state.ended = true;
        state.result = endResult;
        events.push({
            type: 'end',
            winner: endResult.winner,
            reason: endResult.reason,
        });
    }

    return events;
}

/**
 * Pure deterministic hash roll in [0, 1) derived from seed, tick, side, and salt.
 * Does not mutate state.rng and is symmetric across sides 'a' and 'b'.
 */
function aiRoll(seed, tick, side, salt) {
    let h = (seed >>> 0) ^ Math.imul((tick + 1) >>> 0, 0x9E3779B1);
    h ^= (side === 'b' ? 0x85EBCA6B : 0xC2B2AE35);
    h ^= Math.imul((salt + 1) >>> 0, 0x27D4EB2F);
    h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D) >>> 0;
    h = Math.imul(h ^ (h >>> 12), 0x297A2D39) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function getIntactEntries(parts) {
    return ROBOT_SLOTS
        .map((slot) => [slot, parts?.[slot]])
        .filter(([, p]) => p && typeof p.currentHP === 'number' && p.currentHP > 0);
}

function pickFocusedCategoryTarget(attackerParts, defenderParts) {
    const intact = getIntactEntries(defenderParts);
    if (intact.length === 0) return null;

    const myWeapons = ['L-Arm', 'R-Arm']
        .map((s) => attackerParts?.[s])
        .filter((w) => w && w.type === 'Waffe' && typeof w.currentHP === 'number' && w.currentHP > 0 && w.stats);
    if (myWeapons.length === 0) return intact[0][0];

    const weaponDps = (w) => (w.stats.damage || 10) / ((w.stats.cooldown || 2000) / 1000);
    const totalDpsFor = (slot) => myWeapons.reduce(
        (sum, w) => sum + weaponDps(w) * getCategoryMultiplier(w.category, slot),
        0
    );

    const torso = defenderParts?.['Rumpf'] && defenderParts['Rumpf'].currentHP > 0 ? defenderParts['Rumpf'] : null;
    const arms = ['L-Arm', 'R-Arm']
        .map((s) => [s, defenderParts?.[s]])
        .filter(([, p]) => p && typeof p.currentHP === 'number' && p.currentHP > 0);

    const ttkTorso = torso ? torso.currentHP / Math.max(1, totalDpsFor('Rumpf')) : Infinity;
    const armsTotalHp = arms.reduce((s, [, p]) => s + p.currentHP, 0);
    // Disarming the first weapon halves enemy DPS, so Arms path is slightly more valuable than raw HP sum
    const ttkArms = arms.length > 0 ? (armsTotalHp * 0.85) / Math.max(1, totalDpsFor(arms[0][0])) : Infinity;

    const legs = defenderParts?.['Beine'] && defenderParts['Beine'].currentHP > 0 ? defenderParts['Beine'] : null;
    if (legs && myWeapons.some((w) => isStrongAgainst(w.category, 'Beine'))) {
        const ttkLegs = legs.currentHP / Math.max(1, totalDpsFor('Beine'));
        if (ttkLegs < Math.min(ttkTorso, ttkArms) * 0.45 && (legs.stats?.dodge || 0) >= 0.12) {
            return 'Beine';
        }
    }

    const core = defenderParts?.['Energie'] && defenderParts['Energie'].currentHP > 0 ? defenderParts['Energie'] : null;
    const enemyUsesEnergy = arms.some(([, w]) => (w.stats?.energyCost || 0) > 0);
    if (core && enemyUsesEnergy && myWeapons.some((w) => isStrongAgainst(w.category, 'Energie'))) {
        const ttkCore = core.currentHP / Math.max(1, totalDpsFor('Energie'));
        if (ttkCore < Math.min(ttkTorso, ttkArms) * 0.45) {
            return 'Energie';
        }
    }

    if (ttkArms < ttkTorso && arms.length > 0) {
        arms.sort((a, b) => a[1].currentHP - b[1].currentHP);
        return arms[0][0];
    }
    if (torso) return 'Rumpf';
    if (arms.length > 0) {
        arms.sort((a, b) => a[1].currentHP - b[1].currentHP);
        return arms[0][0];
    }
    return intact[0][0];
}

function hasIncomingThreat(state, attackerSide, defenderSide) {
    const enemy = state.sides[defenderSide];
    const self = state.sides[attackerSide];
    if (!enemy?.parts) return false;

    for (const slot of ['L-Arm', 'R-Arm']) {
        const w = enemy.parts[slot];
        if (!w || w.type !== 'Waffe' || !w.stats || typeof w.currentHP !== 'number' || w.currentHP <= 0) continue;
        const cost = w.stats.energyCost || 0;
        if (enemy.currentEnergy < cost) continue;
        const cd = getEffectiveCooldown(w, enemy, self);
        const last = enemy.lastAttackMs[slot];
        const remaining = (last === null || last === undefined) ? 0 : Math.max(0, cd - (state.timeMs - last));
        if (remaining <= 250) {
            return true;
        }
    }
    return false;
}

/**
 * Pure deterministic AI policy for `side`.
 * Supports strategies:
 * - 'ai' (default): focused category targeting and reactive dash with realistic imperfection (error rate & reaction delay).
 * - 'category_smart': focused category targeting (best win-condition / utility counter for bot's loadout), no error rate.
 * - 'category_human': focused category targeting with human reaction delay (~400ms) and occasional missed dash.
 * - 'always_torso': always targets 'Rumpf' (fallback: random when absent).
 * - 'always_weapons': always targets lowest-HP intact enemy weapon (fallback: Rumpf).
 * - 'weakest_first': always targets intact enemy part with lowest currentHP.
 * - 'random': no targetSlot (random target), no dash.
 *
 * Optionally respects `options.startDelays` ({ [slot]: delayMs }) so the Arena opponent
 * waits its initial start offset after countdown.
 */
export function chooseInputs(state, side, options = {}) {
    if (!state || state.ended) return [];
    const defenderSide = side === 'a' ? 'b' : 'a';
    const attacker = state.sides?.[side];
    const defender = state.sides?.[defenderSide];
    if (!attacker || !defender) return [];

    const strategy = options?.strategy || 'ai';
    const startDelays = options?.startDelays || null;
    const actions = [];
    let availableEnergy = attacker.currentEnergy;

    // 1. Reactive Dash for 'ai', 'category_human', and opt-in options.useDash
    const shouldConsiderDash = strategy === 'ai' || strategy === 'category_human' || Boolean(options?.useDash);
    if (shouldConsiderDash) {
        const legs = attacker.parts?.['Beine'];
        const legsIntact = Boolean(legs && typeof legs.currentHP === 'number' && legs.currentHP > 0);
        const dashReady = attacker.lastDashMs === null || (state.timeMs - attacker.lastDashMs) >= DASH_COOLDOWN_MS;
        const isDashing = Boolean(attacker.dashUntilMs > 0 && state.timeMs < attacker.dashUntilMs);
        if (legsIntact && dashReady && !isDashing && availableEnergy >= DASH_ENERGY_COST) {
            if (hasIncomingThreat(state, side, defenderSide)) {
                const dashChance = strategy === 'ai'
                    ? AI_TUNING.dashChancePerTick
                    : (strategy === 'category_human' ? AI_TUNING.humanDashChancePerTick : 0.25);
                if (aiRoll(state.seed, state.tick, side, 101) < dashChance) {
                    actions.push({ type: 'dash' });
                    availableEnergy -= DASH_ENERGY_COST;
                }
            }
        }
    }

    // 2. Attacks
    const intactDefender = getIntactEntries(defender.parts);
    const focusedTarget = (strategy === 'category_smart' || strategy === 'category_human' || strategy === 'ai')
        ? pickFocusedCategoryTarget(attacker.parts, defender.parts)
        : null;

    let slotIdx = 0;
    for (const [slot, item] of Object.entries(attacker.parts || {})) {
        slotIdx++;
        if (!item || item.type !== 'Waffe' || typeof item.currentHP !== 'number' || item.currentHP <= 0 || !item.stats) {
            continue;
        }
        if (startDelays && typeof startDelays[slot] === 'number' && state.timeMs < startDelays[slot]) {
            continue;
        }

        const cooldown = getEffectiveCooldown(item, attacker, defender);
        const lastAttack = attacker.lastAttackMs[slot];
        const energyCost = item.stats.energyCost || 0;

        // Deterministic reaction delay for 'ai' and 'category_human'
        let extraDelayMs = 0;
        if (strategy === 'ai' && lastAttack !== null && lastAttack !== undefined) {
            extraDelayMs = Math.floor(aiRoll(state.seed, lastAttack, side, 200 + slotIdx) * (AI_TUNING.maxDelayTicks + 1)) * state.tickMs;
        } else if (strategy === 'category_human' && lastAttack !== null && lastAttack !== undefined) {
            const span = AI_TUNING.humanMaxDelayTicks - AI_TUNING.humanMinDelayTicks + 1;
            extraDelayMs = (AI_TUNING.humanMinDelayTicks + Math.floor(aiRoll(state.seed, lastAttack, side, 200 + slotIdx) * span)) * state.tickMs;
        }

        const ready = lastAttack === null || lastAttack === undefined || (state.timeMs - lastAttack) >= (cooldown + extraDelayMs);
        if (!ready || availableEnergy < energyCost) {
            continue;
        }

        const action = { type: 'attack', slot };

        if (strategy === 'always_torso') {
            if (defender.parts?.['Rumpf'] && defender.parts['Rumpf'].currentHP > 0) {
                action.targetSlot = 'Rumpf';
            }
        } else if (strategy === 'always_weapons') {
            const weapons = intactDefender
                .filter(([s]) => s === 'L-Arm' || s === 'R-Arm')
                .sort((a, b) => a[1].currentHP - b[1].currentHP);
            if (weapons.length > 0) {
                action.targetSlot = weapons[0][0];
            } else if (defender.parts?.['Rumpf'] && defender.parts['Rumpf'].currentHP > 0) {
                action.targetSlot = 'Rumpf';
            }
        } else if (strategy === 'weakest_first') {
            if (intactDefender.length > 0) {
                const weakest = [...intactDefender].sort((a, b) => a[1].currentHP - b[1].currentHP)[0];
                action.targetSlot = weakest[0];
            }
        } else if (strategy === 'category_smart' || strategy === 'category_human') {
            if (focusedTarget) action.targetSlot = focusedTarget;
        } else if (strategy === 'ai') {
            const mistakeRoll = aiRoll(state.seed, state.tick, side, 300 + slotIdx);
            if (mistakeRoll < AI_TUNING.mistakeRate && intactDefender.length > 1) {
                const others = intactDefender.filter(([s]) => s !== focusedTarget);
                const pick = Math.floor(aiRoll(state.seed, state.tick, side, 400 + slotIdx) * others.length);
                action.targetSlot = others[pick][0];
            } else if (focusedTarget) {
                action.targetSlot = focusedTarget;
            }
        }
        // strategy === 'random': leave action.targetSlot undefined

        actions.push(action);
        availableEnergy -= energyCost;
    }

    return actions;
}
