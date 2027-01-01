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

const ONLINE_REASONS = {
    win: 'Gegner zerstört',
    win_torso: 'Gegner-Rumpf zerstört',
    win_tko: 'Gegner entwaffnet (T.K.O.)',
    loss: 'Dein Bot wurde zerstört',
    loss_torso: 'Dein Rumpf wurde zerstört',
    loss_tko: 'Entwaffnet (T.K.O.)',
};

/** Online steht Sieg, Niederlage oder Unentschieden als Wort in der Überschrift, der Grund darunter. */
export function describeOnlineResult(result, surrendered, sim) {
    if (result === 'draw') {
        const reason = surrendered ? 'Beide haben aufgegeben' : drawReason(sim);
        return { title: '🤝 Unentschieden', toneClass: 'text-amber-400', reason };
    }
    if (result.startsWith('win')) {
        const reason = surrendered ? 'Gegner hat aufgegeben' : ONLINE_REASONS[result];
        return { title: '🏆 Sieg', toneClass: 'text-emerald-400', reason };
    }
    return {
        title: surrendered ? '🏳️ Niederlage' : '💥 Niederlage',
        toneClass: 'text-red-400',
        reason: surrendered ? 'Du hast aufgegeben' : ONLINE_REASONS[result],
    };
}
