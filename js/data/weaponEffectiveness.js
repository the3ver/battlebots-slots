/**
 * Central combat balance & weapon category effectiveness table for Battlebots-Slots.
 * Single source of truth for part HP scaling, category multipliers, AI tuning, and UI indicators.
 *
 * - SLOT_HP_MULTIPLIER: raises part durability across combat and every UI view (Market, Workshop,
 *   Arena, Online) so displayed weapon damage matches normal hits while fights last ~20-60s
 *   (typical player vs AI ~25-45s) and both torso & disarm endings occur >= 30% of the time.
 * - WEAPON_EFFECTIVENESS: +50% damage for each category against its strong target slot(s),
 *   no penalty (1.0x) against all other slots.
 * - AI_TUNING: deterministic opponent AI imperfection calibrated for 55-70% win rate of a
 *   human-delayed (~400 ms, occasional missed dash) category player.
 */
export const SLOT_HP_MULTIPLIER = Object.freeze({
    Arm: 4.5,
    Rumpf: 1.5,
    Beine: 1.5,
    Energie: 1.5,
});

export function getSlotHpMultiplier(slot) {
    if (typeof slot !== 'string') return 1;
    if (slot === 'L-Arm' || slot === 'R-Arm') return SLOT_HP_MULTIPLIER.Arm;
    return Object.prototype.hasOwnProperty.call(SLOT_HP_MULTIPLIER, slot)
        ? SLOT_HP_MULTIPLIER[slot]
        : 1;
}

export const AI_TUNING = Object.freeze({
    dashChancePerTick: 0.15,       // ~56% over a 250ms (5-tick) threat window
    maxDelayTicks: 10,             // 0..500ms reaction delay (mean 250ms)
    mistakeRate: 0.12,             // 12% targeting mistake rate
    humanDashChancePerTick: 0.18,  // ~63% over a 250ms threat window (occasional missed dash)
    humanMinDelayTicks: 5,         // 250ms
    humanMaxDelayTicks: 11,        // 550ms (mean 400ms)
});

export const WEAPON_EFFECTIVENESS = Object.freeze({
    Schlag: Object.freeze({
        slots: Object.freeze(['Rumpf']),
        multiplier: 1.5,
        label: 'Rumpf',
    }),
    Stich: Object.freeze({
        slots: Object.freeze(['Energie']),
        multiplier: 1.5,
        label: 'Energiekern',
    }),
    Klinge: Object.freeze({
        slots: Object.freeze(['Beine']),
        multiplier: 1.5,
        label: 'Beine',
    }),
    Energie: Object.freeze({
        slots: Object.freeze(['L-Arm', 'R-Arm']),
        multiplier: 1.5,
        label: 'Arme',
    }),
    Explosiv: Object.freeze({
        slots: Object.freeze(['Rumpf']),
        multiplier: 1.5,
        label: 'Rumpf',
    }),
});

export function getCategoryMultiplier(category, targetSlot) {
    if (typeof category !== 'string' || typeof targetSlot !== 'string') return 1;
    const entry = Object.prototype.hasOwnProperty.call(WEAPON_EFFECTIVENESS, category)
        ? WEAPON_EFFECTIVENESS[category]
        : null;
    if (!entry) return 1;
    return entry.slots.includes(targetSlot) ? entry.multiplier : 1;
}

export function isStrongAgainst(category, targetSlot) {
    return getCategoryMultiplier(category, targetSlot) > 1;
}

export function getStrongTargetsForCategory(category) {
    if (typeof category !== 'string') return [];
    const entry = Object.prototype.hasOwnProperty.call(WEAPON_EFFECTIVENESS, category)
        ? WEAPON_EFFECTIVENESS[category]
        : null;
    return entry ? [...entry.slots] : [];
}

export function getCategoryStrengthInfo(category) {
    if (typeof category !== 'string') return null;
    const entry = Object.prototype.hasOwnProperty.call(WEAPON_EFFECTIVENESS, category)
        ? WEAPON_EFFECTIVENESS[category]
        : null;
    if (!entry) return null;
    const bonusPct = Math.round((entry.multiplier - 1) * 100);
    return {
        category,
        slots: [...entry.slots],
        multiplier: entry.multiplier,
        bonusPct,
        label: entry.label,
        summary: `${category}: +${bonusPct}% gg. ${entry.label}`,
    };
}
