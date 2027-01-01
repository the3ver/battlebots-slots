import { describe, it, expect } from 'vitest';
import { describeOnlineResult } from '../js/ui/resultText.js';

describe('Ergebnis eines Online-Kampfs', () => {
    it.each([
        ['win_torso', false, '🏆 Sieg', 'Gegner-Rumpf zerstört'],
        ['win_tko', false, '🏆 Sieg', 'Gegner entwaffnet (T.K.O.)'],
        ['win', false, '🏆 Sieg', 'Gegner zerstört'],
        ['win', true, '🏆 Sieg', 'Gegner hat aufgegeben'],
        ['loss_torso', false, '💥 Niederlage', 'Dein Rumpf wurde zerstört'],
        ['loss_tko', false, '💥 Niederlage', 'Entwaffnet (T.K.O.)'],
        ['loss', false, '💥 Niederlage', 'Dein Bot wurde zerstört'],
        ['loss', true, '🏳️ Niederlage', 'Du hast aufgegeben'],
        ['draw', false, '🤝 Unentschieden', 'Beide entwaffnet'],
        ['draw', true, '🤝 Unentschieden', 'Beide haben aufgegeben'],
    ])('%s (aufgegeben: %s) heißt "%s"', (result, surrendered, title, reason) => {
        expect(describeOnlineResult(result, surrendered, {})).toMatchObject({ title, reason });
    });
});
