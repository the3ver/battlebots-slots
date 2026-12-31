/**
 * Market Service for Battlebots-Slots
 */
import { ALL_PARTS } from '../data/parts.js';
import { RARITY_CONFIG } from '../config/rarity.js';
import { uuid } from '../utils/helpers.js';

/** Price of the cheapest weapon in the catalog, Infinity without weapons. */
export function getCheapestWeaponCost(allParts = ALL_PARTS) {
    return allParts.reduce((min, p) => (p.type === 'Waffe' ? Math.min(min, p.cost) : min), Infinity);
}

// An offer must never leave a player who can pay a weapon without one
function ensureAffordableWeapon(offer, allParts, rarityConfig, credits) {
    const canPay = (part) => part.type === 'Waffe' && part.cost <= credits;
    if (offer.some(canPay) || credits < getCheapestWeaponCost(allParts)) return;

    const pool = allParts.filter(canPay);
    const weightOf = (part) => rarityConfig[part.rarity]?.marketWeight || 1;
    let roll = Math.random() * pool.reduce((sum, p) => sum + weightOf(p), 0);
    offer[offer.length - 1] = pool.find((p) => (roll -= weightOf(p)) < 0) || pool[pool.length - 1];
}

/**
 * Random market offer. With `credits` of at least the cheapest weapon price, the offer
 * holds at least one weapon the player can pay.
 */
export function generateMarketItems(allParts = ALL_PARTS, numItems = 6, rarityConfig = RARITY_CONFIG, credits = 0) {
    const marketItems = [];
    const usedIds = new Set();
    const targetCount = Math.min(numItems, allParts.length);

    const weightedPool = [];
    allParts.forEach(part => {
        const weight = rarityConfig[part.rarity]?.marketWeight || 1;
        for (let i = 0; i < weight; i++) {
            weightedPool.push(part);
        }
    });

    if (weightedPool.length === 0) {
        return [];
    }

    // Fisher-Yates Shuffle
    for (let i = weightedPool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [weightedPool[i], weightedPool[j]] = [weightedPool[j], weightedPool[i]];
    }

    for (const part of weightedPool) {
        if (!usedIds.has(part.id)) {
            marketItems.push(part);
            usedIds.add(part.id);
        }
        if (marketItems.length >= targetCount) break;
    }

    if (marketItems.length < targetCount) {
        const availableParts = allParts.filter(p => !usedIds.has(p.id));
        while (marketItems.length < targetCount && availableParts.length > 0) {
            const randomIndex = Math.floor(Math.random() * availableParts.length);
            marketItems.push(availableParts.splice(randomIndex, 1)[0]);
        }
    }

    ensureAffordableWeapon(marketItems, allParts, rarityConfig, credits);
    return marketItems;
}

export function buyMarketItem(player, allParts = ALL_PARTS, itemId) {
    const item = allParts.find(p => p.id === itemId);
    if (!item) {
        return { success: false, error: 'Item nicht gefunden' };
    }
    if (player.credits < item.cost) {
        return { success: false, error: 'Nicht genug Credits' };
    }

    player.credits -= item.cost;
    const newItemInstance = { ...item, instanceId: uuid() };

    if (item.stats && item.stats.hp) {
        newItemInstance.currentHP = item.stats.hp;
    }

    const isTool = item.type === 'Werkzeug';
    if (isTool) {
        if (!player.tools) player.tools = [];
        player.tools.push(newItemInstance);
    } else {
        if (!player.inventory) player.inventory = [];
        player.inventory.push(newItemInstance);
    }

    return { success: true, item: newItemInstance, isTool };
}
