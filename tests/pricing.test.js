import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { calculateRepairCost, calculateSellPrice, equipAll, repairItem, sellItem } from '../js/services/workshop.js';
import { getRobotPower } from '../js/services/battleEngine.js';
import { buyMarketItem } from '../js/services/market.js';
import { createInitialPlayer } from '../js/state/gameState.js';
import { isValidPlayerSave } from '../js/services/autoSave.js';

// Prices of 1.4.3 and 1.5.0 that 1.6.0 changed; saves from then store them on every part
const OLD_PRICES = {
    wpn014: 350, wpn018: 200, wpn016: 450, leg012: 550, pwr011: 500, arm014: 100,
    pwr012: 800, wpn004: 35, wpn001: 20, arm001: 25,
};
const NEW_PRICES = {
    wpn014: 800, wpn018: 800, wpn016: 700, leg012: 800, pwr011: 750, arm014: 450,
    pwr012: 250, wpn004: 18, wpn001: 10, arm001: 8,
};

const part = (id) => ALL_PARTS.find((p) => p.id === id);
const owned = (id, cost, hpShare = 1) => ({
    ...structuredClone(part(id)),
    cost,
    instanceId: `i-${id}`,
    currentHP: Math.round(part(id).stats.hp * hpShare),
});

describe('Preise 1.6.0', () => {
    it('stehen wie beschlossen im Katalog, die Partikel-Kanone trifft mit 65', () => {
        for (const [id, cost] of Object.entries(NEW_PRICES)) expect(part(id).cost, id).toBe(cost);
        expect(part('wpn017').stats.damage).toBe(65);
    });
});

describe.each(Object.entries(OLD_PRICES))('Teil %s aus einem Spielstand mit Preis %i', (id, oldPrice) => {
    const now = NEW_PRICES[id];

    it('bringt beim Verkauf weder mehr als bezahlt noch mehr als ein neues', () => {
        const sale = calculateSellPrice(owned(id, oldPrice));
        expect(sale).toBeLessThanOrEqual(Math.ceil(oldPrice * 0.75));
        expect(sale).toBeLessThanOrEqual(Math.ceil(now * 0.75));
    });

    it('lohnt sich auch nicht über Reparieren und Verkaufen', () => {
        for (const share of [0, 0.3, 0.9]) {
            const broken = owned(id, oldPrice, share);
            const repaired = owned(id, oldPrice);
            const viaRepair = calculateSellPrice(repaired) - calculateRepairCost(broken);
            expect(viaRepair).toBeLessThanOrEqual(calculateSellPrice(broken) + 1);
        }
    });

    it('zählt für die Bot-Stärke wie ein neues', () => {
        expect(getRobotPower({ x: owned(id, oldPrice) })).toBe(now);
    });
});

describe('Kaufen und Verkaufen', () => {
    it('bringt bei keinem Teil Gewinn', () => {
        for (const item of ALL_PARTS.filter((p) => p.type !== 'Werkzeug')) {
            const player = { ...createInitialPlayer(), credits: item.cost };
            const { item: bought } = buyMarketItem(player, ALL_PARTS, item.id);
            expect(calculateSellPrice(bought), item.id).toBeLessThan(item.cost);
        }
    });
});

describe('Spielstand mit alten Preisen', () => {
    it('ist gültig, und "Alles ausrüsten" nimmt das heute teurere Teil', () => {
        const player = { ...createInitialPlayer(), inventory: [owned('pwr012', 800), owned('pwr011', 500)] };
        expect(isValidPlayerSave(player)).toBe(true);
        equipAll(player);
        expect(player.robot.Energie.id).toBe('pwr011');
    });
});

// isValidPlayerSave lässt Teile ohne Preis durch
describe.each(['wpn005', 'gibt-es-nicht'])('Teil %s ohne gespeicherten Preis', (id) => {
    const bare = () => ({ id, name: 'X', type: 'Waffe', slot: 'Arm', instanceId: 'i', stats: { hp: 100 }, currentHP: 50 });

    it('lässt sich reparieren und verkaufen, Credits bleiben eine Zahl', () => {
        const player = { ...createInitialPlayer(), inventory: [bare()] };
        expect(Number.isFinite(calculateRepairCost(player.inventory[0]))).toBe(true);
        expect(repairItem(player, 'i').success).toBe(true);
        expect(sellItem(player, 'i').success).toBe(true);
        expect(Number.isFinite(player.credits)).toBe(true);
        expect(isValidPlayerSave(player)).toBe(true);
    });
});
