/**
 * Arena UI Rendering for Battlebots-Slots
 */
import { RARITY_CONFIG } from '../config/rarity.js';
import { getEffectiveCooldown } from '../services/battleEngine.js';

export function createArenaPartHTML(part, originalPart, slot, isPlayer) {
    if (!part) {
        return `<div class="card p-2 border-dashed text-center text-gray-500 text-xs">${slot}: Leer</div>`;
    }

    const maxHP = part.stats?.hp || 1;
    const currentHP = typeof part.currentHP === 'number' ? part.currentHP : maxHP;
    const hpPercentage = Math.max(0, (currentHP / maxHP) * 100);
    const rarityConf = RARITY_CONFIG[part.rarity] || { color: 'text-gray-300' };

    let actionButton = '';
    if (isPlayer && part.type === 'Waffe') {
        const energyCost = part.stats?.energyCost || 0;
        const energyCostText = energyCost > 0 ? ` / ${energyCost} E` : '';
        actionButton = `
            <div class="relative w-full h-7 mt-1.5">
                <button class="btn btn-danger w-full h-full text-xs py-0" data-action="player-attack" data-slot="${slot}">Angriff${energyCostText}</button>
                <div id="cooldown-${slot}" class="cooldown-overlay"></div>
            </div>
        `;
    } else if (isPlayer && part.slot === 'Beine') {
        actionButton = `
            <div class="relative w-full h-7 mt-1.5">
                <button class="btn btn-secondary w-full h-full text-xs py-0 text-cyan-400 border-cyan-500/40 hover:!border-cyan-400" data-action="player-dash" data-slot="${slot}">💨 Ausweich-Dash (8 E)</button>
                <div id="cooldown-dash-${slot}" class="cooldown-overlay"></div>
            </div>
        `;
    }

    return `
        <div class="card p-2.5 relative" id="part-${part.instanceId}">
            <div class="flex justify-between items-center text-xs">
                <span class="font-bold ${rarityConf.color}">${slot}: ${part.name}</span>
                <span class="hp-display font-mono text-[11px]">HP: ${Math.ceil(currentHP)}/${maxHP}</span>
            </div>
            <div class="health-bar-bg w-full h-1.5 rounded-full mt-1">
                <div class="health-bar-fill h-1.5 rounded-full" style="width: ${hpPercentage}%; background-color: ${hpPercentage < 30 ? 'var(--color-danger)' : 'var(--color-accent)'}"></div>
            </div>
            ${actionButton}
            <div id="destroyed-${part.instanceId}" class="destroyed-overlay ${currentHP > 0 ? 'hidden' : ''}">ZERSTÖRT</div>
        </div>
    `;
}

function renderArenaSetBadges(containerId, setBonuses, isPlayer) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';

    if (!setBonuses || Object.keys(setBonuses).length === 0) return;

    Object.entries(setBonuses).forEach(([setName, count]) => {
        if (count < 2) return;
        const colorClass = isPlayer
            ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
            : 'bg-purple-950/80 text-purple-300 border-purple-500/40';

        let badgeTitle = `${setName} (${count} Teile aktiv)`;
        if (count >= 4) badgeTitle += ' - Unsterblichkeit!';
        else if (count >= 3) badgeTitle += ' - Jagd!';
        else if (count >= 2) badgeTitle += ' - Durst!';

        container.innerHTML += `
            <span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${colorClass} shadow-sm animate-pulse" title="${badgeTitle}">
                ✨ ${setName} (${count}/4)
            </span>
        `;
    });
}

export function renderArena(battleState, originalPlayerRobot, originalOpponentRobot) {
    const playerPartsEl = document.getElementById('player-robot-parts');
    const opponentPartsEl = document.getElementById('opponent-robot-parts');
    if (!playerPartsEl || !opponentPartsEl || !battleState) return;

    playerPartsEl.innerHTML = Object.entries(battleState.playerBattleParts || {})
        .map(([slot, part]) => createArenaPartHTML(part, originalPlayerRobot?.[slot], slot, true))
        .join('');

    opponentPartsEl.innerHTML = Object.entries(battleState.opponentBattleParts || {})
        .map(([slot, part]) => createArenaPartHTML(part, originalOpponentRobot?.[slot], slot, false))
        .join('');

    renderArenaSetBadges('player-arena-sets', battleState.playerFlags?.setBonuses, true);
    renderArenaSetBadges('opponent-arena-sets', battleState.opponentFlags?.setBonuses, false);

    updateEnergyBars(battleState);
}

export function updateEnergyBars(battleState) {
    if (!battleState) return;

    const playerEnergyPercentage = battleState.playerMaxEnergy > 0
        ? (battleState.playerCurrentEnergy / battleState.playerMaxEnergy) * 100
        : 0;
    const playerEnergyBar = document.getElementById('player-energy-bar');
    if (playerEnergyBar) playerEnergyBar.style.width = `${Math.max(0, Math.min(100, playerEnergyPercentage))}%`;

    const opponentEnergyPercentage = battleState.opponentMaxEnergy > 0
        ? (battleState.opponentCurrentEnergy / battleState.opponentMaxEnergy) * 100
        : 0;
    const opponentEnergyBar = document.getElementById('opponent-energy-bar');
    if (opponentEnergyBar) opponentEnergyBar.style.width = `${Math.max(0, Math.min(100, opponentEnergyPercentage))}%`;
}

export function updatePartUI(part) {
    if (!part || !part.instanceId) return;
    const partEl = document.getElementById(`part-${part.instanceId}`);
    if (!partEl) return;

    const maxHP = part.stats?.hp || 1;
    const currentHP = typeof part.currentHP === 'number' ? part.currentHP : 0;
    const hpPercentage = Math.max(0, (currentHP / maxHP) * 100);

    const hpTextEl = partEl.querySelector('.hp-display') || partEl.querySelector('.flex > span:last-child');
    if (hpTextEl) {
        hpTextEl.innerText = `HP: ${Math.ceil(currentHP)}/${maxHP}`;
    }

    const healthBarFillEl = partEl.querySelector('.health-bar-fill');
    if (healthBarFillEl) {
        healthBarFillEl.style.width = `${hpPercentage}%`;
        healthBarFillEl.style.backgroundColor = hpPercentage < 30 ? 'var(--color-danger)' : 'var(--color-accent)';
    }

    const destroyedOverlay = partEl.querySelector(`#destroyed-${part.instanceId}`);
    if (destroyedOverlay) {
        destroyedOverlay.classList.toggle('hidden', currentHP > 0);
    }
}

export function updateCooldownsAndButtons(battleState, timestamp) {
    if (!battleState || !battleState.playerBattleParts) return;

    // Waffen Cooldowns
    Object.entries(battleState.playerBattleParts).forEach(([slot, item]) => {
        if (item && item.type === 'Waffe' && item.stats) {
            const cooldown = getEffectiveCooldown(item, battleState.playerBattleParts, battleState.opponentBattleParts, battleState.playerFlags);
            const elapsed = timestamp - (battleState.lastPlayerAttack[slot] || 0);
            const cooldownPercentage = Math.min(100, (elapsed / cooldown) * 100);
            battleState.playerCooldowns[slot] = Math.max(0, cooldown - elapsed);

            const partEl = document.getElementById(`part-${item.instanceId}`);
            if (!partEl) return;

            const button = partEl.querySelector('button[data-action="player-attack"]');
            const overlay = partEl.querySelector('.cooldown-overlay');

            if (overlay) {
                overlay.style.height = `${100 - cooldownPercentage}%`;
            }
            if (button) {
                const energyCost = item.stats.energyCost || 0;
                button.disabled = item.currentHP <= 0 || cooldownPercentage < 100 || battleState.playerCurrentEnergy < energyCost;
            }
        }
    });

    // Ausweich-Dash Cooldown (Beine)
    const legs = battleState.playerBattleParts['Beine'];
    if (legs) {
        const cooldown = 5000;
        const lastDash = battleState.lastPlayerDash || 0;
        const elapsed = lastDash === 0 ? cooldown : (timestamp - lastDash);
        const cooldownPercentage = Math.min(100, (elapsed / cooldown) * 100);
        battleState.playerDashCooldown = Math.max(0, cooldown - elapsed);

        const partEl = document.getElementById(`part-${legs.instanceId}`);
        if (partEl) {
            const dashBtn = partEl.querySelector('button[data-action="player-dash"]');
            const overlay = partEl.querySelector(`#cooldown-dash-Beine`);

            if (overlay) {
                overlay.style.height = `${100 - cooldownPercentage}%`;
            }
            if (dashBtn) {
                dashBtn.disabled = legs.currentHP <= 0 || cooldownPercentage < 100 || battleState.playerCurrentEnergy < 8;
            }
        }
    }
}

export function showDamagePopup(partInstanceId, damage, specialText = null, customColor = null) {
    const partEl = document.getElementById(`part-${partInstanceId}`);
    if (!partEl) return;

    const damageEl = document.createElement('div');
    damageEl.className = 'damage-popup';
    damageEl.innerText = specialText ? specialText : `-${damage}`;

    if (customColor) {
        damageEl.style.color = customColor;
    } else if (specialText) {
        if (specialText.includes('WIEDERBELEBT') || specialText.includes('🩸')) {
            damageEl.style.color = '#f43f5e'; // Vibrant Rose / Blood
            damageEl.style.textShadow = '0 0 10px rgba(244, 63, 94, 0.9)';
        } else if (specialText.includes('+')) {
            damageEl.style.color = '#10B981'; // Emerald Heal
            damageEl.style.textShadow = '0 0 10px rgba(16, 185, 129, 0.9)';
        } else {
            damageEl.style.color = '#06b6d4'; // Cyan Dodge / Dash
            damageEl.style.textShadow = '0 0 10px rgba(6, 182, 212, 0.9)';
        }
    } else {
        damageEl.style.color = '#EF4444';
        damageEl.style.textShadow = '0 0 8px rgba(239, 68, 68, 0.8)';
    }

    damageEl.style.left = `${Math.random() * 40 + 30}%`;
    damageEl.style.top = `${Math.random() * 30 + 30}%`;
    partEl.appendChild(damageEl);

    setTimeout(() => damageEl.remove(), 1100);
}

