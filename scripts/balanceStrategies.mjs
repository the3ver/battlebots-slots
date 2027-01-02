/**
 * Measurement-only battle strategies and human-timing constants for scripts/measure-balance.mjs.
 * Kept outside js/ so production combat code only contains the opponent AI.
 */
import {
    DASH_COOLDOWN_MS,
    DASH_ENERGY_COST,
    ROBOT_SLOTS,
    chooseInputs,
    getEffectiveCooldown,
    pickFocusedCategoryTarget,
} from '../js/services/battleSim.js';
import { holdBackAttacks } from '../js/services/battleEngine.js';

export const HUMAN_TUNING = Object.freeze({
    dashChancePerTick: 0.18, // ~63% over a 250ms threat window (occasional missed dash)
    minDelayTicks: 5,        // 250ms
    maxDelayTicks: 11,       // 550ms (mean 400ms)
});

function strategyRoll(seed, tick, side, salt) {
    let h = (seed >>> 0) ^ Math.imul((tick + 1) >>> 0, 0x9E3779B1);
    h ^= (side === 'b' ? 0x85EBCA6B : 0xC2B2AE35);
    h ^= Math.imul((salt + 1) >>> 0, 0x27D4EB2F);
    h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D) >>> 0;
    h = Math.imul(h ^ (h >>> 12), 0x297A2D39) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// What the policies may know about the enemy's weapon timers. The arena shows no enemy
// cooldowns, so 'blind' takes them away and 'nodash' never dashes.
const knowledge = { ai: 'full', human: 'full' };

export function setStrategyKnowledge({ ai = 'full', human = 'full' } = {}) {
    knowledge.ai = ai;
    knowledge.human = human;
}

// The real policy on a copy of the state: without enemy timers every intact, affordable
// weapon looks ready, so the dash no longer follows the enemy's attacks
function restrictedView(state, side, mode) {
    if (mode === 'blind') {
        const enemy = side === 'a' ? 'b' : 'a';
        return { ...state, sides: { ...state.sides, [enemy]: { ...state.sides[enemy], lastAttackMs: {} } } };
    }
    if (mode === 'nodash') {
        return { ...state, sides: { ...state.sides, [side]: { ...state.sides[side], lastDashMs: state.timeMs } } };
    }
    return state;
}

/** A first-time player: 0.5 to 1.5 s late on every weapon, no dash, no target. */
export const BEGINNER_TUNING = Object.freeze({ minDelayMs: 500, maxDelayMs: 1500 });

function getIntactEntries(parts) {
    return ROBOT_SLOTS
        .map((slot) => [slot, parts?.[slot]])
        .filter(([, p]) => p && typeof p.currentHP === 'number' && p.currentHP > 0);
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
 * Generates deterministic initial weapon start delays matching main.js:initAiStartDelays
 * (Math.round(cooldown * rng()) per weapon slot).
 */
export function createAiStartDelays(sim, side, seed) {
    const delays = {};
    let idx = 0;
    Object.entries(sim?.sides?.[side]?.parts || {}).forEach(([slot, item]) => {
        idx++;
        if (item && item.type === 'Waffe') {
            const cooldown = item.stats?.cooldown || 2000;
            delays[slot] = Math.round(cooldown * strategyRoll(seed, 0, side, 500 + idx));
        }
    });
    return delays;
}

/**
 * Deterministic policy dispatcher for balance measurements:
 * - 'ai': delegates directly to production chooseInputs()
 * - 'category_smart': focused category targeting without error rate
 * - 'beginner': see BEGINNER_TUNING
 * - 'category_human': focused category targeting with ~400ms reaction delay & occasional missed dash
 * - 'always_torso': always targets 'Rumpf'
 * - 'always_weapons': always targets lowest-HP intact enemy weapon (fallback: Rumpf)
 * - 'weakest_first': always targets intact enemy part with lowest currentHP
 * - 'random': no targetSlot (random target), no dash
 */
export function chooseStrategyInputs(state, side, strategy = 'ai', options = {}) {
    if (!state || state.ended) return [];
    if (strategy === 'beginner') return chooseInputs(state, side, { rookie: BEGINNER_TUNING });
    if (strategy === 'ai') {
        const inputs = chooseInputs(restrictedView(state, side, knowledge.ai), side, options);
        return holdBackAttacks(state, side, inputs, options.windupMs);
    }

    const defenderSide = side === 'a' ? 'b' : 'a';
    const attacker = state.sides?.[side];
    const defender = state.sides?.[defenderSide];
    if (!attacker || !defender) return [];

    const startDelays = options?.startDelays || null;
    const actions = [];
    let availableEnergy = attacker.currentEnergy;

    // 1. Reactive Dash for 'category_human'
    if (strategy === 'category_human') {
        const legs = attacker.parts?.['Beine'];
        const legsIntact = Boolean(legs && typeof legs.currentHP === 'number' && legs.currentHP > 0);
        const dashReady = attacker.lastDashMs === null || (state.timeMs - attacker.lastDashMs) >= DASH_COOLDOWN_MS;
        const isDashing = Boolean(attacker.dashUntilMs > 0 && state.timeMs < attacker.dashUntilMs);
        if (legsIntact && dashReady && !isDashing && availableEnergy >= DASH_ENERGY_COST) {
            if (hasIncomingThreat(restrictedView(state, side, knowledge.human), side, defenderSide)) {
                if (strategyRoll(state.seed, state.tick, side, 101) < HUMAN_TUNING.dashChancePerTick) {
                    actions.push({ type: 'dash' });
                    availableEnergy -= DASH_ENERGY_COST;
                }
            }
        }
    }

    // 2. Attacks
    // Only computed once a weapon actually fires: most ticks have none ready
    let intact;
    let focus;
    const intactDefender = () => (intact ??= getIntactEntries(defender.parts));
    const focusedTarget = () => (focus === undefined
        ? (focus = pickFocusedCategoryTarget(attacker.parts, defender.parts))
        : focus);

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

        let extraDelayMs = 0;
        if (strategy === 'category_human' && lastAttack !== null && lastAttack !== undefined) {
            const span = HUMAN_TUNING.maxDelayTicks - HUMAN_TUNING.minDelayTicks + 1;
            extraDelayMs = (HUMAN_TUNING.minDelayTicks + Math.floor(strategyRoll(state.seed, lastAttack, side, 200 + slotIdx) * span)) * state.tickMs;
        }

        const ready = lastAttack === null || lastAttack === undefined || (state.timeMs - lastAttack) >= (cooldown + extraDelayMs);
        if (!ready || availableEnergy < energyCost) {
            continue;
        }

        const action = { type: 'attack', slot };

        if (options.fixedTarget && defender.parts?.[options.fixedTarget]?.currentHP > 0) {
            // A player who taps this part and keeps it as the target while it stands
            action.targetSlot = options.fixedTarget;
        } else if (strategy === 'always_torso') {
            if (defender.parts?.['Rumpf'] && defender.parts['Rumpf'].currentHP > 0) {
                action.targetSlot = 'Rumpf';
            }
        } else if (strategy === 'always_weapons') {
            const weapons = intactDefender()
                .filter(([s]) => s === 'L-Arm' || s === 'R-Arm')
                .sort((a, b) => a[1].currentHP - b[1].currentHP);
            if (weapons.length > 0) {
                action.targetSlot = weapons[0][0];
            } else if (defender.parts?.['Rumpf'] && defender.parts['Rumpf'].currentHP > 0) {
                action.targetSlot = 'Rumpf';
            }
        } else if (strategy === 'weakest_first') {
            if (intactDefender().length > 0) {
                const weakest = [...intactDefender()].sort((a, b) => a[1].currentHP - b[1].currentHP)[0];
                action.targetSlot = weakest[0];
            }
        } else if (strategy === 'category_smart' || strategy === 'category_human') {
            if (focusedTarget()) action.targetSlot = focusedTarget();
        }
        // strategy === 'random': leave action.targetSlot undefined

        actions.push(action);
        availableEnergy -= energyCost;
    }

    return actions;
}
