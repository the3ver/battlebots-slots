/**
 * Market UI Rendering for Battlebots-Slots
 * Includes category filter chips and compact card layout
 */
import { RARITY_CONFIG, TYPE_ICONS } from '../config/rarity.js';

let activeCategoryFilter = 'ALL';

const CATEGORIES = [
    { id: 'ALL', label: 'Alle' },
    { id: 'Waffe', label: 'Waffen' },
    { id: 'Panzerung', label: 'Panzerung' },
    { id: 'Antrieb', label: 'Antrieb' },
    { id: 'Energie', label: 'Energie' },
    { id: 'Werkzeug', label: 'Werkzeuge' },
];

function formatStatBadge(key, val) {
    switch (key) {
        case 'damage':
            return `<span class="stat-badge" title="Schaden">⚔️ ${val} <span class="text-[9px] text-gray-400 font-normal">Dmg</span></span>`;
        case 'cooldown':
            return `<span class="stat-badge" title="Abklingzeit">⏱️ ${(val / 1000).toFixed(1)}s</span>`;
        case 'hp':
            return `<span class="stat-badge" title="Haltbarkeit">❤️ ${val} <span class="text-[9px] text-gray-400 font-normal">HP</span></span>`;
        case 'energyCost':
            return `<span class="stat-badge" title="Energiekosten">⚡ ${val} <span class="text-[9px] text-gray-400 font-normal">E</span></span>`;
        case 'energyGen':
            return `<span class="stat-badge" title="Energie-Regeneration">🔋 +${val}/s</span>`;
        case 'maxEnergy':
            return `<span class="stat-badge" title="Max Energie">⚡ ${val} <span class="text-[9px] text-gray-400 font-normal">Max</span></span>`;
        case 'dodge':
            return `<span class="stat-badge" title="Ausweichchance">💨 ${Math.round(val * 100)}% <span class="text-[9px] text-gray-400 font-normal">Ausw.</span></span>`;
        case 'speed':
            return `<span class="stat-badge" title="Angriffs-Tempo">+${Math.round(val * 100)}% <span class="text-[9px] text-gray-400 font-normal">Tempo</span></span>`;
        default:
            return `<span class="stat-badge">${key}: ${val}</span>`;
    }
}

export function renderMarket(marketItems, player, onBuyRequest) {
    renderFilterChips(marketItems, player, onBuyRequest);
    renderFilteredItems(marketItems, player, onBuyRequest);
}

function renderFilterChips(marketItems, player, onBuyRequest) {
    const filterContainer = document.getElementById('market-filter-chips');
    if (!filterContainer) return;

    filterContainer.innerHTML = '';

    CATEGORIES.forEach(cat => {
        const count = cat.id === 'ALL'
            ? (marketItems || []).length
            : (marketItems || []).filter(item => item.type === cat.id).length;

        // Nur Chips rendern, die Items haben oder 'ALL' sind
        if (cat.id !== 'ALL' && count === 0) return;

        const chip = document.createElement('button');
        chip.className = `filter-chip ${activeCategoryFilter === cat.id ? 'active' : ''}`;
        chip.innerHTML = `
            <span>${cat.label}</span>
            <span class="filter-count">${count}</span>
        `;

        chip.addEventListener('click', () => {
            activeCategoryFilter = cat.id;
            renderFilterChips(marketItems, player, onBuyRequest);
            renderFilteredItems(marketItems, player, onBuyRequest);
        });

        filterContainer.appendChild(chip);
    });
}

function renderFilteredItems(marketItems, player, onBuyRequest) {
    const marketItemsEl = document.getElementById('market-items');
    if (!marketItemsEl) return;

    marketItemsEl.innerHTML = '';
    const itemsToDisplay = (marketItems || []).filter(item => {
        if (activeCategoryFilter === 'ALL') return true;
        return item.type === activeCategoryFilter;
    });

    if (itemsToDisplay.length === 0) {
        marketItemsEl.innerHTML = `
            <div class="col-span-full text-center py-10 text-gray-400 font-mono">
                <p>Keine Gegenstände in dieser Kategorie vorhanden.</p>
            </div>
        `;
        return;
    }

    itemsToDisplay.forEach(item => {
        const canAfford = (player?.credits || 0) >= item.cost;
        const rarityConf = RARITY_CONFIG[item.rarity] || { name: 'Standard', color: 'text-gray-300', hex: '#D1D5DB' };
        const iconSVG = (TYPE_ICONS[item.type] || '').replace('w-8 h-8', 'w-6 h-6');

        let specialText = '';
        if (item.special) {
            specialText = `<div class="mt-2 text-[11px] ${rarityConf.color} bg-black/40 px-2 py-1 rounded border border-white/5 font-mono truncate" title="${item.special.text}">⚡ ${item.special.text}</div>`;
        }

        let setText = '';
        if (item.setName) {
            setText = `<div class="mt-1.5 text-[11px] text-emerald-400 font-bold tracking-wide flex items-center gap-1"><span>✨</span><span class="truncate">${item.setName}</span></div>`;
        }

        const statsHTML = item.stats
            ? Object.entries(item.stats).map(([k, v]) => formatStatBadge(k, v)).join('')
            : '';

        const card = document.createElement('div');
        card.className = 'card p-3.5 flex flex-col justify-between relative group';
        card.style.borderLeft = `3px solid ${rarityConf.hex}`;

        card.innerHTML = `
            <div>
                <!-- Top Row: Icon + Name + Rarity + Cost & Buy Button -->
                <div class="flex items-start justify-between gap-2">
                    <div class="flex items-center space-x-2.5 min-w-0">
                        <div class="opacity-70 group-hover:opacity-100 transition-opacity flex-shrink-0" title="${item.type}">
                            ${iconSVG}
                        </div>
                        <div class="min-w-0">
                            <h4 class="text-sm md:text-base font-bold text-white leading-snug truncate" title="${item.name}">${item.name}</h4>
                            <div class="flex items-center gap-1.5 mt-0.5">
                                <span class="text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.2 rounded bg-white/5 ${rarityConf.color} border border-white/10 font-mono">${rarityConf.name}</span>
                                <span class="text-[10px] text-gray-400 font-mono">${item.type}</span>
                            </div>
                        </div>
                    </div>

                    <div class="flex items-center space-x-2 flex-shrink-0">
                        <div class="text-right">
                            <span class="text-base font-black text-yellow-400 font-mono">${item.cost}</span>
                            <span class="text-[10px] font-bold text-yellow-500 font-mono">C</span>
                        </div>
                        <button class="btn ${canAfford ? 'btn-primary' : 'btn-secondary opacity-40 cursor-not-allowed'} py-1 px-3 text-xs" ${!canAfford ? 'disabled' : ''}>
                            Kaufen
                        </button>
                    </div>
                </div>

                <!-- Middle Row: Compact Inline Stats -->
                ${statsHTML ? `<div class="flex flex-wrap gap-1.5 mt-2.5">${statsHTML}</div>` : ''}

                <!-- Bottom Row: Special Effects & Sets -->
                ${specialText}
                ${setText}
            </div>
        `;

        const buyBtn = card.querySelector('button');
        if (buyBtn && canAfford) {
            buyBtn.addEventListener('click', () => {
                if (onBuyRequest) onBuyRequest(item);
            });
        }

        marketItemsEl.appendChild(card);
    });
}
