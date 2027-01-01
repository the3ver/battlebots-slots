import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { createInitialPlayer } from '../js/state/gameState.js';
import { calculateSellPrice } from '../js/services/workshop.js';
import { checkDeadEndStatus } from '../js/services/progression.js';
import { emergencyBannerHtml } from '../js/ui/emergencyBanner.js';

const ids = { bannerId: 'b', buttonId: 'k' };

describe('Text der Notfall-Hilfe', () => {
    it('stimmt, wenn nur das Angebot zu teuer ist (Katalog-Waffe wäre erreichbar)', () => {
        const player = createInitialPlayer();
        player.credits = 9;
        const armor = { ...ALL_PARTS.find((p) => p.slot === 'Rumpf'), id: 'test-rumpf', cost: 85, instanceId: 'r' };
        armor.currentHP = armor.stats.hp;
        player.inventory = [armor];
        const offer = ALL_PARTS.filter((p) => p.type === 'Waffe' && p.cost >= 80).slice(0, 6);

        expect(calculateSellPrice(armor, [])).toBe(64);
        expect(Math.min(...offer.map((p) => p.cost))).toBe(80);
        const status = checkDeadEndStatus(player, offer, ALL_PARTS);
        expect(status).toMatchObject({ isDeadEnd: true, marketLacksWeapon: false });

        const html = emergencyBannerHtml(status, ids);
        expect(html).toContain('für keine Waffe aus dem aktuellen Angebot');
        expect(html).not.toContain('nicht für eine Waffe');
    });
});
