/**
 * Workshop UI Rendering for Battlebots-Slots
 */
import { RARITY_CONFIG, TYPE_ICONS, SLOT_POSITIONS } from '../config/rarity.js';
import { SET_BONUSES } from '../data/setBonuses.js';
import { getCategoryStrengthInfo } from '../data/weaponEffectiveness.js';
import { calculateRepairCost, calculateSellPrice, getActiveSetBonuses } from '../services/workshop.js';
import { currentPart, currentRobot } from '../services/catalog.js';
import { ALL_PARTS } from '../data/parts.js';
import { BASE_TORSO, BASE_TORSO_NOTE, withBaseTorso } from '../data/baseTorso.js';
import { partViewerManager } from './partViewerManager.js';

const WEAKEST_BOUGHT_TORSO_HP = Math.min(...ALL_PARTS.filter((p) => p.slot === 'Rumpf').map((p) => p.stats.hp));

/** Slot card of the built-in torso, shown while no torso is equipped. */
function baseTorsoSlotHtml() {
    const { hp } = BASE_TORSO.stats;
    return `
        <div class="slot-circle slot-filled border-dashed" style="border-color: #6B7280">
            <div class="part-preview part-preview--slot" data-part-preview-placeholder aria-hidden="true">
                <span class="part-preview-fallback">${(TYPE_ICONS[BASE_TORSO.type] || '').replace('w-8 h-8', 'w-9 h-9')}</span>
            </div>
        </div>
        <span class="slot-name-label text-gray-300">${BASE_TORSO.name}</span>
        <div class="card p-1.5 mt-1 w-full text-xs text-left rounded-lg shadow border border-gray-700/60 bg-gray-900/90" data-base-torso>
            <div class="flex justify-between items-center text-[9px] text-gray-400 font-mono">
                <span>HP</span>
                <span>${hp}/${hp}</span>
            </div>
            <div class="text-[9px] text-gray-300 mt-1">${BASE_TORSO_NOTE}. Ein gekaufter Rumpf hält ab ${WEAKEST_BOUGHT_TORSO_HP} HP aus.</div>
        </div>
    `;
}

export function renderWorkshop(player, handlers = {}) {
    // Display copy with today's values; the handlers act on the saved player by instanceId
    const view = {
        ...player,
        robot: currentRobot(player?.robot),
        inventory: (player?.inventory || []).map(currentPart),
        tools: (player?.tools || []).map(currentPart),
    };
    renderRobotSlots(view, handlers);
    renderInventory(view, handlers);
    renderWorkshopTools(view);
    renderActiveSetBonuses(view);
}

export function unmountWorkshopPreviews() {
    const slotsContainer = document.getElementById('robot-slots-visual');
    if (slotsContainer) {
        partViewerManager.unmountContainer(slotsContainer);
    }
    const inventoryItemsEl = document.getElementById('inventory-items');
    if (inventoryItemsEl) {
        partViewerManager.unmountContainer(inventoryItemsEl);
    }
}

export function renderRobotSlots(player, handlers = {}) {
    const slotsContainer = document.getElementById('robot-slots-visual');
    if (!slotsContainer) return;
    partViewerManager.beginRender(slotsContainer);
    slotsContainer.innerHTML = '';

    const silhouetteHTML = `
        <svg class="robot-silhouette-svg" viewBox="0 0 100 150" xmlns="http://www.w3.org/2000/svg">
            <path d="M 30 10 H 70 L 75 40 V 50 L 60 60 V 70 L 70 100 L 75 140 H 65 L 70 100 L 60 70 H 40 L 30 100 L 35 140 H 25 L 30 100 L 40 70 V 60 L 25 50 V 40 L 30 10 Z" fill="none" stroke="var(--color-cyan)" stroke-width="1.5" stroke-dasharray="2,2" />
        </svg>
    `;
    slotsContainer.insertAdjacentHTML('beforeend', silhouetteHTML);

    const robot = player?.robot || {};
    const tools = player?.tools || [];

    Object.keys(robot).forEach(slotName => {
        const item = robot[slotName];
        const positionClass = SLOT_POSITIONS[slotName] || '';

        const slotEl = document.createElement('div');
        slotEl.id = positionClass;
        slotEl.className = 'slot-wrapper';

        if (item) {
            const rarityConf = RARITY_CONFIG[item.rarity] || { name: 'Standard', color: 'text-gray-300', hex: '#D1D5DB' };
            const itemIcon = (TYPE_ICONS[item.type] || '').replace('w-8 h-8', 'w-9 h-9').replace('text-gray-400', rarityConf.color);
            const maxHP = item.stats?.hp || 1;
            const currentHP = typeof item.currentHP === 'number' ? item.currentHP : maxHP;
            const hpPercentage = Math.max(0, (currentHP / maxHP) * 100);
            const repairCost = calculateRepairCost(item, tools);

            let setText = '';
            if (item.setName) {
                setText = `<div class="text-[10px] text-emerald-400 font-bold tracking-wide">✨ ${item.setName}</div>`;
            }

            const strengthInfo = item.type === 'Waffe' ? getCategoryStrengthInfo(item.category) : null;
            const strengthText = strengthInfo
                ? `<div class="text-[9px] text-amber-300 font-mono font-bold truncate" data-weapon-strength="${strengthInfo.category}" title="${strengthInfo.summary}">🎯 +${strengthInfo.bonusPct}% ${strengthInfo.label}</div>`
                : '';

            slotEl.innerHTML = `
                <div class="slot-circle slot-filled" style="border-color: ${rarityConf.hex}; box-shadow: 0 0 12px ${rarityConf.hex}50;">
                    <div class="part-preview part-preview--slot" data-part-preview-placeholder aria-hidden="true">
                        <span class="part-preview-fallback">${itemIcon}</span>
                    </div>
                </div>
                <span class="slot-name-label ${rarityConf.color}">${item.name}</span>
                <div class="card p-1.5 mt-1 w-full text-xs text-left rounded-lg shadow border border-gray-700/60 bg-gray-900/90">
                     ${setText}
                     ${strengthText}
                     ${slotName === 'Rumpf' && currentHP <= 0 ? `<div class="text-[9px] text-amber-300" data-base-torso>Zerstört: Im Kampf springt der ${BASE_TORSO.name} ein (${BASE_TORSO.stats.hp} HP).</div>` : ''}
                     <div class="flex justify-between items-center text-[9px] text-gray-400 font-mono">
                        <span>HP</span>
                        <span>${Math.ceil(currentHP)}/${maxHP}</span>
                     </div>
                     <div class="health-bar-bg w-full h-1 rounded-full mt-0.5">
                        <div class="health-bar-fill h-1 rounded-full" style="width: ${hpPercentage}%"></div>
                     </div>
                     ${hpPercentage < 100 ? `<button class="btn btn-secondary btn-sm w-full mt-1.5 text-[9px] py-0.5 btn-repair" data-id="${item.instanceId}">Reparieren (${repairCost} C)</button>` : ''}
                     <button class="btn btn-secondary btn-sm w-full mt-1 text-[9px] py-0.5 btn-unequip hover:!border-red-400 hover:!text-red-400" data-slot="${slotName}">Ablegen</button>
                </div>
            `;

            const repairBtn = slotEl.querySelector('.btn-repair');
            if (repairBtn) {
                repairBtn.addEventListener('click', () => {
                    if (handlers.onRepair) handlers.onRepair(item.instanceId);
                });
            }

            const unequipBtn = slotEl.querySelector('.btn-unequip');
            if (unequipBtn) {
                unequipBtn.addEventListener('click', () => {
                    if (handlers.onUnequip) handlers.onUnequip(slotName);
                });
            }
        } else if (slotName === 'Rumpf') {
            slotEl.title = slotName;
            slotEl.innerHTML = baseTorsoSlotHtml();
        } else {
            slotEl.title = slotName;
            slotEl.innerHTML = `
                <div class="slot-circle slot-empty">
                    <svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"></path></svg>
                </div>
                <span class="slot-name-label text-gray-500">${slotName}</span>
            `;
        }

        slotsContainer.appendChild(slotEl);

        const shown = item || (slotName === 'Rumpf' ? withBaseTorso(robot).Rumpf : null);
        if (shown) {
            const previewEl = slotEl.querySelector('[data-part-preview-placeholder]');
            if (previewEl) {
                partViewerManager.attach(slotsContainer, previewEl, {
                    key: `slot:${slotName}:${shown.instanceId || shown.id}`,
                    partId: shown.id,
                    mode: 'fest',
                    partData: shown,
                });
            }
        }
    });

    partViewerManager.endRender(slotsContainer);
}

export function renderInventory(player, handlers = {}) {
    const inventoryItemsEl = document.getElementById('inventory-items');
    if (!inventoryItemsEl) return;

    partViewerManager.beginRender(inventoryItemsEl);
    inventoryItemsEl.innerHTML = '';
    const inventory = player?.inventory || [];
    const tools = player?.tools || [];

    if (inventory.length === 0) {
        inventoryItemsEl.innerHTML = `
            <div class="col-span-full text-center py-12 text-gray-500 font-mono">
                <p>Dein Inventar ist leer.</p>
                <p class="text-xs text-gray-600 mt-1">Besuche den Markt, um neue Module zu erwerben.</p>
            </div>
        `;
        partViewerManager.endRender(inventoryItemsEl);
        return;
    }

    inventory.forEach((item, index) => {
        const maxHP = item.stats?.hp;
        const currentHP = typeof item.currentHP === 'number' ? item.currentHP : (maxHP || 0);
        const hpPercentage = maxHP ? Math.max(0, (currentHP / maxHP) * 100) : 100;
        const repairCost = calculateRepairCost(item, tools);
        const sellPrice = calculateSellPrice(item, tools);
        const rarityConf = RARITY_CONFIG[item.rarity] || { name: 'Standard', color: 'text-gray-300', hex: '#D1D5DB' };
        const itemIcon = (TYPE_ICONS[item.type] || '').replace('w-8 h-8', 'w-7 h-7').replace('text-gray-400', rarityConf.color);

        let specialText = '';
        if (item.special) {
            specialText = `<div class="mt-2 text-xs ${rarityConf.color} bg-black/30 p-2 rounded-lg border border-white/5 font-mono">⚡ ${item.special.text}</div>`;
        }

        let setText = '';
        if (item.setName) {
            setText = `<div class="mt-2 text-xs text-emerald-400 font-bold">✨ ${item.setName}</div>`;
        }

        const strengthInfo = item.type === 'Waffe' ? getCategoryStrengthInfo(item.category) : null;
        const strengthBadge = strengthInfo
            ? `<div class="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-[11px] font-mono font-bold text-amber-300" data-weapon-strength="${strengthInfo.category}" title="${strengthInfo.summary}">🎯 ${strengthInfo.summary}</div>`
            : '';

        const statsHTML = item.stats
            ? Object.entries(item.stats).map(([key, val]) => {
                let displayVal = val;
                if (key === 'dodge') displayVal = `${Math.round(val * 100)}%`;
                else if (key === 'speed') displayVal = `+${Math.round(val * 100)}%`;
                else if (key === 'cooldown') displayVal = `${(val / 1000).toFixed(1)}s`;
                return `
                    <div class="bg-gray-800/60 px-2 py-0.5 rounded text-xs flex justify-between">
                        <span class="text-gray-400 font-mono">${key.toUpperCase()}</span>
                        <span class="font-bold text-white font-mono">${displayVal}</span>
                    </div>
                `;
            }).join('')
            : '';

        const card = document.createElement('div');
        card.className = 'card p-4 flex flex-col justify-between';
        card.style.borderLeft = `3px solid ${rarityConf.hex}`;

        card.innerHTML = `
            <div>
                <div class="flex items-center gap-3 mb-2">
                    <div class="part-preview part-preview--inventory flex-shrink-0" data-part-preview-placeholder aria-hidden="true">
                        <span class="part-preview-fallback">${itemIcon}</span>
                    </div>
                    <div class="min-w-0">
                        <span class="text-[9px] uppercase font-bold tracking-widest px-2 py-0.5 rounded-full bg-white/5 ${rarityConf.color} border border-white/10 inline-block mb-1">${rarityConf.name}</span>
                        <h4 class="text-base font-bold text-white leading-tight truncate" title="${item.name}">${item.name}</h4>
                        <div class="text-xs text-gray-400 font-mono">${item.type} // ${item.slot || 'Zubehör'}</div>
                    </div>
                </div>
                
                <div class="grid grid-cols-2 gap-1 mt-2">
                    ${statsHTML}
                </div>
                
                ${strengthBadge}
                ${specialText}
                ${setText}
                
                ${maxHP ? `
                    <div class="mt-3 pt-2 border-t border-gray-800">
                        <div class="flex justify-between text-xs text-gray-400 font-mono">
                            <span>Zustand</span>
                            <span>${Math.ceil(currentHP)} / ${maxHP} HP</span>
                        </div>
                        <div class="health-bar-bg w-full h-1.5 rounded-full mt-1">
                            <div class="health-bar-fill h-1.5 rounded-full" style="width: ${hpPercentage}%"></div>
                        </div>
                    </div>
                `: ''}
            </div>
            
            <div class="mt-4 pt-3 border-t border-gray-800/80 flex flex-wrap gap-2">
                <button class="btn btn-secondary text-xs flex-1 py-1.5 btn-sell" data-id="${item.instanceId}">
                    Verkaufen (${sellPrice} C)
                </button>
                ${maxHP && hpPercentage < 100 ? `
                    <button class="btn btn-secondary text-xs flex-1 py-1.5 btn-repair" data-id="${item.instanceId}">
                        Reparieren (${repairCost} C)
                    </button>
                ` : ''}
                <button class="btn btn-primary text-xs w-full py-1.5 btn-equip" data-id="${item.instanceId}">
                    Ausrüsten
                </button>
            </div>
        `;

        const sellBtn = card.querySelector('.btn-sell');
        if (sellBtn) {
            sellBtn.addEventListener('click', () => {
                if (handlers.onSell) handlers.onSell(item.instanceId, sellPrice);
            });
        }

        const repairBtn = card.querySelector('.btn-repair');
        if (repairBtn) {
            repairBtn.addEventListener('click', () => {
                if (handlers.onRepair) handlers.onRepair(item.instanceId);
            });
        }

        const equipBtn = card.querySelector('.btn-equip');
        if (equipBtn) {
            equipBtn.addEventListener('click', () => {
                if (handlers.onEquip) handlers.onEquip(item.instanceId);
            });
        }

        inventoryItemsEl.appendChild(card);

        const previewEl = card.querySelector('[data-part-preview-placeholder]');
        if (previewEl) {
            partViewerManager.attach(inventoryItemsEl, previewEl, {
                key: `inv:${item.instanceId || `${item.id}:${index}`}`,
                partId: item.id,
                mode: 'fest',
                partData: item,
            });
        }
    });

    partViewerManager.endRender(inventoryItemsEl);
}

export function renderWorkshopTools(player) {
    const toolsEl = document.getElementById('workshop-tools');
    if (!toolsEl) return;
    toolsEl.innerHTML = '';

    const tools = player?.tools || [];
    if (tools.length === 0) {
        toolsEl.innerHTML = '<p class="text-xs text-gray-500 text-center py-2 font-mono">Keine Werkzeuge installiert.</p>';
        return;
    }

    tools.forEach(tool => {
        const rarityConf = RARITY_CONFIG[tool.rarity] || { color: 'text-gray-300', hex: '#D1D5DB' };
        toolsEl.innerHTML += `
            <div class="card p-3 border-l-2" style="border-left-color: ${rarityConf.hex}">
                <div class="font-bold text-sm ${rarityConf.color}">${tool.name}</div>
                <div class="text-xs text-gray-300 mt-1 font-mono">${tool.special?.text || ''}</div>
            </div>
        `;
    });
}

export function renderActiveSetBonuses(player) {
    const bonusEl = document.getElementById('workshop-set-bonuses');
    if (!bonusEl) return;
    bonusEl.innerHTML = '';

    const equippedSets = getActiveSetBonuses(player?.robot);

    if (Object.keys(equippedSets).length === 0) {
        bonusEl.innerHTML = '<p class="text-xs text-gray-500 text-center py-2 font-mono">Keine Set-Boni aktiv.</p>';
        return;
    }

    Object.entries(equippedSets).forEach(([setName, count]) => {
        const setInfo = SET_BONUSES[setName];
        if (!setInfo) return;

        let bonusHTML = `<div class="card p-3 border-l-2 border-emerald-400 bg-gray-900/60">`;
        bonusHTML += `<div class="font-bold text-sm text-emerald-400 flex items-center justify-between"><span>✨ ${setName}</span><span class="text-xs font-mono bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-500/30">${count}/4 Teile</span></div>`;

        for (let i = 2; i <= 4; i++) {
            if (setInfo[i]) {
                const active = count >= i;
                const icon = active ? '🟢' : '⚪';
                const textStyle = active ? 'text-emerald-300 font-semibold drop-shadow-[0_0_6px_rgba(52,211,153,0.3)]' : 'text-gray-500';
                bonusHTML += `<div class="text-[11px] mt-1.5 font-mono ${textStyle} flex items-start gap-1.5"><span class="text-[9px] mt-0.5">${icon}</span><span>${setInfo[i].text}</span></div>`;
            }
        }
        bonusHTML += `</div>`;
        bonusEl.innerHTML += bonusHTML;
    });
}

