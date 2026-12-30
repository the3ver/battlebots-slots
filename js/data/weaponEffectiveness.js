/**
 * Weapon category effectiveness table for Battlebots-Slots.
 * Single source of truth for combat simulation and UI indicators.
 *
 * Start values: +50% damage for each category against its strong target slot(s).
 * No penalty (1.0x) against all other slots.
 */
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
