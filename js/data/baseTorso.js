/**
 * Fest eingebauter Rumpf: Er springt im Kampf ein, wenn kein heiler gekaufter Rumpf
 * ausgerüstet ist. Nicht Teil von ALL_PARTS (kein Markt, keine Gegner, keine Belohnung)
 * und nie im Spielstand, deshalb vor jedem Kampf wieder voll.
 */
export const BASE_TORSO = Object.freeze({
    id: 'arm000',
    name: 'Basis-Rumpf',
    type: 'Panzerung',
    slot: 'Rumpf',
    cost: 0,
    rarity: 'gewöhnlich',
    baseTorso: true,
    stats: Object.freeze({ hp: 60 }),
});

export const BASE_TORSO_NOTE = 'Fest eingebaut';

/**
 * Der Bot, wie er antritt: ohne heilen Rumpf mit dem Basis-Rumpf. `robot` bleibt unverändert.
 * `side` hält die instanceIds beider Seiten eines Kampfs auseinander, die Arena findet Zeilen darüber.
 */
export function withBaseTorso(robot, side = 'own') {
    if (robot?.Rumpf && robot.Rumpf.currentHP !== 0) return robot;
    return {
        ...robot,
        Rumpf: {
            ...BASE_TORSO,
            stats: { ...BASE_TORSO.stats },
            instanceId: `base-torso-${side}`,
            currentHP: BASE_TORSO.stats.hp,
        },
    };
}

/** Überträgt den Schaden eines Kampfs auf den Bot. Schaden am Basis-Rumpf bleibt nirgends. */
export function applyBattleDamage(robot, simParts) {
    for (const [slot, part] of Object.entries(robot)) {
        if (part && !simParts[slot]?.baseTorso) part.currentHP = simParts[slot]?.currentHP ?? 0;
    }
}
