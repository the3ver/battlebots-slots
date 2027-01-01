/**
 * Pure View-Model helpers for the Arena UI and Animations.
 * Zero DOM access, zero global gameState access; reads only simulation state and events.
 */
import {
    DASH_ENERGY_COST,
    ROBOT_SLOTS,
    getWeaponCooldownProgress,
    getDashCooldownProgress,
} from '../services/battleSim.js';
import { isStrongAgainst } from '../data/weaponEffectiveness.js';

export const WEAPON_SLOTS = Object.freeze(['L-Arm', 'R-Arm']);

export function resolveValidTargetSlot(sim, enemySide, targetSlot) {
    if (typeof targetSlot !== 'string' || !ROBOT_SLOTS.includes(targetSlot)) {
        return null;
    }
    const part = sim?.sides?.[enemySide]?.parts?.[targetSlot];
    if (!part || typeof part.currentHP !== 'number' || part.currentHP <= 0) {
        return null;
    }
    return targetSlot;
}

export function isTargetStrongForSide(sim, ownSide, targetSlot) {
    if (typeof targetSlot !== 'string') return false;
    const parts = sim?.sides?.[ownSide]?.parts;
    if (!parts) return false;
    return WEAPON_SLOTS.some((slot) => {
        const w = parts[slot];
        return Boolean(
            w &&
            w.type === 'Waffe' &&
            typeof w.currentHP === 'number' &&
            w.currentHP > 0 &&
            isStrongAgainst(w.category, targetSlot)
        );
    });
}

export function getSlotShortLabel(slot) {
    switch (slot) {
        case 'L-Arm': return 'L-Arm';
        case 'R-Arm': return 'R-Arm';
        case 'Rumpf': return 'Rumpf';
        case 'Beine': return 'Beine';
        case 'Energie': return 'Kern';
        default: return String(slot ?? '');
    }
}

export function resolveArenaSides(ownSide = 'a') {
    const normalizedOwn = ownSide === 'b' ? 'b' : 'a';
    return {
        ownSide: normalizedOwn,
        enemySide: normalizedOwn === 'a' ? 'b' : 'a',
    };
}

export function formatCooldownSeconds(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) {
        return '0.0s';
    }
    return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Computes the UI state for a single weapon button.
 * Disabled reason priority: missing > destroyed > cooldown > energy.
 */
export function getWeaponButtonState(sim, side, slot, selectedTargetSlot = null) {
    const sideState = sim?.sides?.[side];
    const part = sideState?.parts?.[slot] || null;

    if (!part || part.type !== 'Waffe' || !part.stats) {
        return {
            slot,
            name: null,
            present: false,
            disabled: true,
            reason: 'missing',
            reasonLabel: 'Leer',
            cooldownRemainingMs: 0,
            cooldownTotalMs: 0,
            progressPct: 0,
            energyCost: 0,
            ready: false,
            category: null,
            strongAgainstTarget: false,
        };
    }

    const energyCost = part.stats.energyCost || 0;
    const cd = getWeaponCooldownProgress(sim, side, slot);
    const currentHP = typeof part.currentHP === 'number' ? part.currentHP : 0;
    const currentEnergy = typeof sideState.currentEnergy === 'number' ? sideState.currentEnergy : 0;

    let disabled = false;
    let reason = null;
    let reasonLabel = 'Bereit';

    if (currentHP <= 0) {
        disabled = true;
        reason = 'destroyed';
        reasonLabel = 'Zerstört';
    } else if (!cd.ready) {
        disabled = true;
        reason = 'cooldown';
        reasonLabel = `Lädt ${formatCooldownSeconds(cd.remainingMs)}`;
    } else if (currentEnergy < energyCost) {
        disabled = true;
        reason = 'energy';
        reasonLabel = 'Zu wenig Energie';
    }

    return {
        slot,
        name: part.name || slot,
        instanceId: part.instanceId || null,
        present: true,
        disabled,
        reason,
        reasonLabel,
        cooldownRemainingMs: cd.remainingMs,
        cooldownTotalMs: cd.totalMs,
        progressPct: cd.progressPct,
        energyCost,
        ready: !disabled,
        category: part.category || null,
        strongAgainstTarget: Boolean(
            selectedTargetSlot &&
            currentHP > 0 &&
            isStrongAgainst(part.category, selectedTargetSlot)
        ),
    };
}

const ENEMY_WEAPON_LABELS = Object.freeze({ destroyed: '', energy: 'E fehlt' });

/**
 * When can this enemy weapon fire again? Display only, same rules as the own buttons.
 * `state`: 'ready' | 'cooldown' | 'energy' | 'destroyed'; null without a weapon.
 */
export function getEnemyWeaponStatus(sim, enemySide, slot) {
    const weapon = getWeaponButtonState(sim, enemySide, slot);
    if (!weapon.present) return null;
    const state = weapon.reason || 'ready';
    return {
        state,
        label: ENEMY_WEAPON_LABELS[state] ?? weapon.reasonLabel,
        progressPct: weapon.progressPct,
    };
}

/**
 * Computes the UI state for the Dash button (Beine).
 * Disabled reason priority: missing > destroyed > cooldown > energy.
 */
export function getDashButtonState(sim, side) {
    const sideState = sim?.sides?.[side];
    const legs = sideState?.parts?.['Beine'] || null;

    if (!legs) {
        return {
            slot: 'Beine',
            name: 'Ausweich-Dash',
            present: false,
            disabled: true,
            reason: 'missing',
            reasonLabel: 'Keine Beine',
            cooldownRemainingMs: 0,
            cooldownTotalMs: 0,
            progressPct: 0,
            energyCost: DASH_ENERGY_COST,
            ready: false,
        };
    }

    const cd = getDashCooldownProgress(sim, side);
    const currentHP = typeof legs.currentHP === 'number' ? legs.currentHP : 0;
    const currentEnergy = typeof sideState.currentEnergy === 'number' ? sideState.currentEnergy : 0;

    let disabled = false;
    let reason = null;
    let reasonLabel = 'Bereit';

    if (currentHP <= 0) {
        disabled = true;
        reason = 'destroyed';
        reasonLabel = 'Zerstört';
    } else if (!cd.ready) {
        disabled = true;
        reason = 'cooldown';
        reasonLabel = `Lädt ${formatCooldownSeconds(cd.remainingMs)}`;
    } else if (currentEnergy < DASH_ENERGY_COST) {
        disabled = true;
        reason = 'energy';
        reasonLabel = 'Zu wenig Energie';
    }

    return {
        slot: 'Beine',
        name: 'Ausweich-Dash',
        instanceId: legs.instanceId || null,
        present: true,
        disabled,
        reason,
        reasonLabel,
        cooldownRemainingMs: cd.remainingMs,
        cooldownTotalMs: cd.totalMs,
        progressPct: cd.progressPct,
        energyCost: DASH_ENERGY_COST,
        ready: !disabled,
    };
}

/**
 * Computes all player control button states for `ownSide`.
 */
export function getArenaControlsState(sim, ownSide = 'a', selectedTargetSlot = null) {
    const { ownSide: side, enemySide } = resolveArenaSides(ownSide);
    const validTarget = resolveValidTargetSlot(sim, enemySide, selectedTargetSlot);
    const weapons = WEAPON_SLOTS.map((slot) => getWeaponButtonState(sim, side, slot, validTarget));
    const dash = getDashButtonState(sim, side);
    return {
        ownSide: side,
        selectedTargetSlot: validTarget,
        weapons,
        dash,
    };
}

/**
 * Returns a snapshot of current HP per side and slot for part destruction tracking.
 */
export function capturePartHpSnapshot(sim) {
    const snap = { a: {}, b: {} };
    for (const side of ['a', 'b']) {
        const parts = sim?.sides?.[side]?.parts;
        if (!parts) continue;
        for (const slot of ROBOT_SLOTS) {
            const p = parts[slot];
            snap[side][slot] = p && typeof p.currentHP === 'number' ? p.currentHP : null;
        }
    }
    return snap;
}

function isTargetPartDestroyed(sim, side, slot) {
    const part = sim?.sides?.[side]?.parts?.[slot];
    return Boolean(part && typeof part.currentHP === 'number' && part.currentHP <= 0);
}

/**
 * Maps simulation step() events into arena animation descriptors.
 * Does not mutate `events` or `sim`.
 *
 * Note: battleSim.js does not emit a separate `part_destroyed` event; when `sim`
 * is provided, destruction is derived from `damage`/`reflect` events whose target
 * part now has `currentHP <= 0` (optionally deduplicated via `prevHpSnapshot`).
 */
export function mapEventsToAnimations(events, sim = null, prevHpSnapshot = null) {
    if (!Array.isArray(events) || events.length === 0) return [];

    const animations = [];
    const destroyedReported = new Set();

    const maybePushDestroyed = (targetSide, targetSlot, targetInstanceId) => {
        if (!sim || !targetSide || !targetSlot) return;
        const key = `${targetSide}:${targetSlot}`;
        if (destroyedReported.has(key)) return;
        if (!isTargetPartDestroyed(sim, targetSide, targetSlot)) return;
        if (prevHpSnapshot) {
            const prevHp = prevHpSnapshot?.[targetSide]?.[targetSlot];
            if (typeof prevHp === 'number' && prevHp <= 0) return;
        }
        destroyedReported.add(key);
        animations.push({
            type: 'part_destroyed',
            side: targetSide,
            slot: targetSlot,
            targetInstanceId: targetInstanceId || null,
        });
    };

    for (const evt of events) {
        if (!evt || typeof evt !== 'object') continue;

        switch (evt.type) {
            case 'damage':
                animations.push({
                    type: 'attack',
                    side: evt.side,
                    slot: evt.slot,
                    targetSide: evt.targetSide,
                    targetSlot: evt.targetSlot,
                });
                animations.push({
                    type: 'hit',
                    side: evt.targetSide,
                    slot: evt.targetSlot,
                    attackerSide: evt.side,
                    attackerSlot: evt.slot,
                    damage: evt.damage,
                    strong: Boolean(evt.strong),
                    reflected: false,
                    targetInstanceId: evt.targetInstanceId || null,
                });
                maybePushDestroyed(evt.targetSide, evt.targetSlot, evt.targetInstanceId);
                break;

            case 'reflect':
                animations.push({
                    type: 'hit',
                    side: evt.targetSide,
                    slot: evt.targetSlot,
                    attackerSide: evt.side,
                    attackerSlot: evt.slot,
                    damage: evt.damage,
                    reflected: true,
                    targetInstanceId: evt.targetInstanceId || null,
                });
                maybePushDestroyed(evt.targetSide, evt.targetSlot, evt.targetInstanceId);
                break;

            case 'dodge':
                animations.push({
                    type: 'attack',
                    side: evt.side,
                    slot: evt.slot,
                    targetSide: evt.targetSide,
                    targetSlot: evt.targetSlot,
                    missed: true,
                });
                animations.push({
                    type: 'dodge',
                    side: evt.targetSide,
                    slot: evt.targetSlot,
                    isDashing: Boolean(evt.isDashing),
                    text: evt.text || (evt.isDashing ? 'DASH!' : 'Ausgewichen!'),
                    targetInstanceId: evt.targetInstanceId || null,
                });
                break;

            case 'dash':
                animations.push({
                    type: 'dash',
                    side: evt.side,
                    slot: evt.slot || 'Beine',
                    durationMs: evt.durationMs || 1200,
                    text: evt.text || 'DASH! 💨',
                    targetInstanceId: evt.targetInstanceId || null,
                });
                break;

            case 'last_stand':
                animations.push({
                    type: 'attack',
                    side: evt.side,
                    slot: evt.slot,
                    targetSide: evt.targetSide,
                    targetSlot: evt.targetSlot,
                });
                animations.push({
                    type: 'hit',
                    side: evt.targetSide,
                    slot: evt.targetSlot,
                    attackerSide: evt.side,
                    attackerSlot: evt.slot,
                    damage: evt.damage || 0,
                    special: 'last_stand',
                    text: evt.text || 'Überlebt!',
                    targetInstanceId: evt.targetInstanceId || null,
                });
                break;

            case 'revive':
                animations.push({
                    type: 'attack',
                    side: evt.side,
                    slot: evt.slot,
                    targetSide: evt.targetSide,
                    targetSlot: evt.targetSlot,
                });
                animations.push({
                    type: 'revive',
                    side: evt.targetSide,
                    slot: evt.targetSlot,
                    healAmount: evt.healAmount || 0,
                    text: evt.text || '🩸 WIEDERBELEBT!',
                    targetInstanceId: evt.targetInstanceId || null,
                });
                break;

            case 'heal':
                animations.push({
                    type: 'heal',
                    side: evt.targetSide,
                    slot: evt.targetSlot,
                    healAmount: evt.healAmount || 0,
                    text: evt.text || `+${evt.healAmount || 0}`,
                    targetInstanceId: evt.targetInstanceId || null,
                });
                break;

            case 'energy_drain':
                animations.push({
                    type: 'energy_drain',
                    side: evt.side,
                    slot: evt.slot,
                    targetSide: evt.targetSide,
                    drainAmount: evt.drainAmount || 0,
                });
                break;

            case 'end': {
                const loser = evt.winner === 'a' ? 'b' : (evt.winner === 'b' ? 'a' : 'both');
                animations.push({
                    type: 'ko',
                    winner: evt.winner ?? null,
                    loser,
                    reason: evt.reason || 'destroyed',
                });
                break;
            }

            default:
                break;
        }
    }

    return animations;
}
