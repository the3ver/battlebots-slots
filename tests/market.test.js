import { describe, it, expect, beforeEach } from 'vitest';
import { generateMarketItems, buyMarketItem } from '../js/services/market.js';
import { ALL_PARTS } from '../js/data/parts.js';
import { createInitialPlayer } from '../js/state/gameState.js';

describe('Market Service', () => {
    let player;

    beforeEach(() => {
        player = createInitialPlayer();
    });

    describe('generateMarketItems', () => {
        it('generates the specified number of unique items', () => {
            const items = generateMarketItems(ALL_PARTS, 6);
            expect(items).toHaveLength(6);

            const ids = items.map(i => i.id);
            const uniqueIds = new Set(ids);
            expect(uniqueIds.size).toBe(6);
        });

        it('returns empty array when parts pool is empty', () => {
            expect(generateMarketItems([], 6)).toEqual([]);
        });
    });

    describe('buyMarketItem', () => {
        it('buys a part and places it into inventory with deducted credits', () => {
            player.credits = 100;
            const part = ALL_PARTS.find(p => p.type !== 'Werkzeug' && p.cost <= 50);

            const res = buyMarketItem(player, ALL_PARTS, part.id);
            expect(res.success).toBe(true);
            expect(res.isTool).toBe(false);
            expect(player.credits).toBe(100 - part.cost);
            expect(player.inventory).toHaveLength(1);
            expect(player.inventory[0].id).toBe(part.id);
            expect(player.inventory[0].instanceId).toBeDefined();
            expect(player.inventory[0].currentHP).toBe(part.stats.hp);
        });

        it('buys a tool and places it into tools array', () => {
            player.credits = 500;
            const tool = ALL_PARTS.find(p => p.type === 'Werkzeug');

            const res = buyMarketItem(player, ALL_PARTS, tool.id);
            expect(res.success).toBe(true);
            expect(res.isTool).toBe(true);
            expect(player.credits).toBe(500 - tool.cost);
            expect(player.tools).toHaveLength(1);
            expect(player.tools[0].id).toBe(tool.id);
        });

        it('fails purchase if player has insufficient credits', () => {
            player.credits = 5;
            const expensivePart = ALL_PARTS.find(p => p.cost > 50);

            const res = buyMarketItem(player, ALL_PARTS, expensivePart.id);
            expect(res.success).toBe(false);
            expect(res.error).toBe('Nicht genug Credits');
            expect(player.credits).toBe(5);
            expect(player.inventory).toHaveLength(0);
        });

        it('fails purchase if item is not found in parts list', () => {
            const res = buyMarketItem(player, ALL_PARTS, 'non-existent-id');
            expect(res.success).toBe(false);
            expect(res.error).toBe('Item nicht gefunden');
        });
    });
});
