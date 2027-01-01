/** Überschrift, Farbe und Grund zu einem Kampfergebnis aus eigener Sicht. */
const RESULTS = {
    win: ['🏆 Sieg!', 'Basis-Prämie'],
    win_torso: ['🏆 Sieg – Rumpf zerstört!', 'Gegner-Rumpf zerstört'],
    win_tko: ['🏆 Sieg durch T.K.O.!', 'Gegner entwaffnet'],
    loss: ['💥 Zerstört', 'Teilnahme-Prämie'],
    loss_torso: ['💥 Niederlage – Rumpf zerstört', 'Dein Rumpf wurde zerstört (Teilnahme-Prämie)'],
    loss_tko: ['💥 Entwaffnet (T.K.O.)', 'Alle Waffen zerstört (Teilnahme-Prämie)'],
    surrender: ['🏳️ Notausstieg', 'Aufgegeben (Teile gerettet)'],
};

function drawReason(sim) {
    const down = ['a', 'b'].map((side) => (sim?.sides?.[side]?.parts?.['Rumpf']?.currentHP ?? 1) <= 0);
    if (down[0] && down[1]) return 'Beide Rümpfe zerstört';
    return down[0] || down[1] ? 'Gleichzeitiges K.O.' : 'Beide entwaffnet';
}

export function describeBattleResult(result, sim) {
    if (result === 'draw') {
        return { title: '🤝 Unentschieden', toneClass: 'text-amber-400', reason: `${drawReason(sim)} (Trostprämie)` };
    }
    const [title, reason] = RESULTS[result] || RESULTS.loss;
    const toneClass = String(result).startsWith('win') ? 'text-emerald-400' : 'text-red-400';
    return { title, toneClass, reason };
}
