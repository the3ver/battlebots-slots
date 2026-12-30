/**
 * Arena UI Rendering for Battlebots-Slots
 * Parameterized by simulation state and `ownSide` ('a' | 'b'); no access to global gameState.
 */
import { RARITY_CONFIG } from '../config/rarity.js';
import { ROBOT_SLOTS } from '../services/battleSim.js';
import {
    resolveArenaSides,
    getArenaControlsState,
    capturePartHpSnapshot,
    mapEventsToAnimations,
} from './arenaViewModel.js';
import { mountArenaScene } from './arenaScene.js';

let activeArenaScene = null;
let mountedSimRef = null;
let mountedOwnSide = 'a';
let lastHpSnapshot = null;

function resolveSimState(battleState) {
    return battleState?.sim || battleState;
}

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function getSlotShortLabel(slot) {
    switch (slot) {
        case 'L-Arm': return 'L-Arm';
        case 'R-Arm': return 'R-Arm';
        case 'Rumpf': return 'Rumpf';
        case 'Beine': return 'Beine';
        case 'Energie': return 'Kern';
        default: return slot;
    }
}

export function createArenaPartHTML(part, _unusedOriginalPart, slot, isPlayer, side = isPlayer ? 'a' : 'b') {
    const role = isPlayer ? 'player' : 'opponent';
    const shortSlot = getSlotShortLabel(slot);

    if (!part) {
        return `
            <div class="card arena-part-row arena-part-row--empty" data-side="${side}" data-slot="${slot}" data-role="${role}" data-part-state="empty">
                <div class="arena-part-top">
                    <span class="arena-part-slot">${shortSlot}</span>
                    <span class="arena-part-empty-label">Leer</span>
                </div>
            </div>
        `;
    }

    const maxHP = part.stats?.hp || 1;
    const currentHP = typeof part.currentHP === 'number' ? part.currentHP : maxHP;
    const hpPercentage = Math.max(0, Math.min(100, (currentHP / maxHP) * 100));
    const isDestroyed = currentHP <= 0;
    const rarityConf = RARITY_CONFIG[part.rarity] || { color: 'text-gray-300' };
    const fillColor = hpPercentage < 30 ? 'var(--color-danger)' : (isPlayer ? 'var(--color-emerald)' : '#f97316');

    return `
        <div class="card arena-part-row ${isDestroyed ? 'is-destroyed' : ''}" id="part-${part.instanceId}" data-side="${side}" data-slot="${slot}" data-role="${role}" data-part-state="${isDestroyed ? 'destroyed' : 'intact'}">
            <div class="arena-part-top">
                <span class="arena-part-name ${rarityConf.color}" title="${escapeHtml(slot)}: ${escapeHtml(part.name)}">
                    <span class="arena-part-slot">${shortSlot}</span>
                    <span class="arena-part-title">${escapeHtml(part.name)}</span>
                </span>
                <span class="hp-display arena-part-hp">${Math.ceil(currentHP)}/${maxHP}</span>
            </div>
            <div class="health-bar-bg arena-part-bar-bg">
                <div class="health-bar-fill arena-part-bar-fill" style="width: ${hpPercentage}%; background-color: ${fillColor}"></div>
            </div>
            <div id="destroyed-${part.instanceId}" class="destroyed-overlay arena-part-destroyed ${isDestroyed ? '' : 'hidden'}">ZERSTÖRT</div>
        </div>
    `;
}

function createArenaControlsHTML(controls) {
    const equippedWeapons = controls.weapons.filter((w) => w.present);

    const weaponButtonsHtml = equippedWeapons.map((w) => {
        const reasonClass = w.reason ? `is-locked is-locked--${w.reason}` : 'is-ready';
        const costText = w.energyCost > 0 ? `${w.energyCost} E` : '0 E';
        return `
            <button
                type="button"
                class="btn arena-action-btn arena-weapon-btn ${reasonClass}"
                data-action="player-attack"
                data-slot="${w.slot}"
                data-disabled-reason="${w.reason || ''}"
                ${w.disabled ? 'disabled' : ''}
            >
                <span id="cooldown-${w.slot}" class="cooldown-overlay arena-btn-cooldown" style="height: ${100 - w.progressPct}%"></span>
                <span class="arena-btn-content">
                    <span class="arena-btn-top">
                        <span class="arena-btn-name">${escapeHtml(w.name)}</span>
                        <span class="arena-btn-cost">${costText}</span>
                    </span>
                    <span class="arena-btn-meta">
                        <span class="arena-btn-slot">${getSlotShortLabel(w.slot)}</span>
                        <span class="arena-btn-status">${escapeHtml(w.reasonLabel)}</span>
                    </span>
                </span>
            </button>
        `;
    }).join('');

    const dash = controls.dash;
    const dashReasonClass = dash.reason ? `is-locked is-locked--${dash.reason}` : 'is-ready';
    const dashButtonHtml = `
        <button
            type="button"
            class="btn arena-action-btn arena-dash-btn ${dashReasonClass}"
            data-action="player-dash"
            data-slot="Beine"
            data-disabled-reason="${dash.reason || ''}"
            ${dash.disabled ? 'disabled' : ''}
        >
            <span id="cooldown-dash-Beine" class="cooldown-overlay arena-btn-cooldown" style="height: ${100 - dash.progressPct}%"></span>
            <span class="arena-btn-content">
                <span class="arena-btn-top">
                    <span class="arena-btn-name">💨 Ausweich-Dash</span>
                    <span class="arena-btn-cost">${dash.energyCost} E</span>
                </span>
                <span class="arena-btn-meta">
                    <span class="arena-btn-slot">Beine</span>
                    <span class="arena-btn-status">${escapeHtml(dash.reasonLabel)}</span>
                </span>
            </span>
        </button>
    `;

    return `
        <div class="arena-weapons-group" data-weapon-count="${equippedWeapons.length}">
            ${weaponButtonsHtml}
        </div>
        <div class="arena-dash-group">
            ${dashButtonHtml}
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
            <span class="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold border ${colorClass}" title="${escapeHtml(badgeTitle)}">
                ✨ ${escapeHtml(setName)} (${count}/4)
            </span>
        `;
    });
}

export function renderArena(battleState, _originalPlayerRobot, _originalOpponentRobot, options = {}) {
    const playerPartsEl = document.getElementById('player-robot-parts');
    const opponentPartsEl = document.getElementById('opponent-robot-parts');
    const sim = resolveSimState(battleState);
    if (!playerPartsEl || !opponentPartsEl || !sim?.sides) return;

    const { ownSide, enemySide } = resolveArenaSides(options.ownSide);
    const ownState = sim.sides[ownSide];
    const enemyState = sim.sides[enemySide];
    if (!ownState || !enemyState) return;

    if (typeof document !== 'undefined' && document.body?.classList) {
        document.body.classList.add('arena-mode');
    }

    playerPartsEl.innerHTML = ROBOT_SLOTS
        .map((slot) => createArenaPartHTML(ownState.parts?.[slot] || null, null, slot, true, ownSide))
        .join('');

    opponentPartsEl.innerHTML = ROBOT_SLOTS
        .map((slot) => createArenaPartHTML(enemyState.parts?.[slot] || null, null, slot, false, enemySide))
        .join('');

    renderArenaSetBadges('player-arena-sets', ownState.setBonuses, true);
    renderArenaSetBadges('opponent-arena-sets', enemyState.setBonuses, false);

    const controlsEl = document.getElementById('arena-controls');
    if (controlsEl) {
        const controlsState = getArenaControlsState(sim, ownSide);
        controlsEl.innerHTML = createArenaControlsHTML(controlsState);
    }

    updateEnergyBars(sim, { ownSide });

    const stageEl = document.getElementById('arena-stage');
    if (stageEl) {
        if (!activeArenaScene || mountedSimRef !== sim || mountedOwnSide !== ownSide) {
            if (activeArenaScene) {
                activeArenaScene.destroy();
                activeArenaScene = null;
            }
            mountedSimRef = sim;
            mountedOwnSide = ownSide;
            activeArenaScene = mountArenaScene(stageEl, sim, { ownSide });
        } else {
            activeArenaScene.syncFromSim(sim);
        }
    }

    lastHpSnapshot = capturePartHpSnapshot(sim);
}

export function updateEnergyBars(battleState, options = {}) {
    const sim = resolveSimState(battleState);
    if (!sim?.sides) return;

    const { ownSide, enemySide } = resolveArenaSides(options.ownSide ?? mountedOwnSide);
    const sideOwn = sim.sides[ownSide];
    const playerEnergyPercentage = sideOwn.maxEnergy > 0
        ? (sideOwn.currentEnergy / sideOwn.maxEnergy) * 100
        : 0;
    const playerEnergyBar = document.getElementById('player-energy-bar');
    if (playerEnergyBar) {
        playerEnergyBar.style.width = `${Math.max(0, Math.min(100, playerEnergyPercentage))}%`;
    }
    const playerEnergyText = document.getElementById('player-energy-text');
    if (playerEnergyText) {
        playerEnergyText.textContent = `${Math.floor(sideOwn.currentEnergy)}/${Math.round(sideOwn.maxEnergy)} E`;
    }

    const sideEnemy = sim.sides[enemySide];
    const opponentEnergyPercentage = sideEnemy.maxEnergy > 0
        ? (sideEnemy.currentEnergy / sideEnemy.maxEnergy) * 100
        : 0;
    const opponentEnergyBar = document.getElementById('opponent-energy-bar');
    if (opponentEnergyBar) {
        opponentEnergyBar.style.width = `${Math.max(0, Math.min(100, opponentEnergyPercentage))}%`;
    }
    const opponentEnergyText = document.getElementById('opponent-energy-text');
    if (opponentEnergyText) {
        opponentEnergyText.textContent = `${Math.floor(sideEnemy.currentEnergy)}/${Math.round(sideEnemy.maxEnergy)} E`;
    }
}

export function updatePartUI(part) {
    if (!part || !part.instanceId) return;
    const partEl = document.getElementById(`part-${part.instanceId}`);
    if (!partEl) return;

    const maxHP = part.stats?.hp || 1;
    const currentHP = typeof part.currentHP === 'number' ? part.currentHP : 0;
    const hpPercentage = Math.max(0, Math.min(100, (currentHP / maxHP) * 100));
    const isDestroyed = currentHP <= 0;
    const isPlayer = partEl.dataset?.role === 'player';

    const hpTextEl = partEl.querySelector('.hp-display');
    if (hpTextEl) {
        hpTextEl.innerText = `${Math.ceil(currentHP)}/${maxHP}`;
    }

    const healthBarFillEl = partEl.querySelector('.health-bar-fill');
    if (healthBarFillEl) {
        healthBarFillEl.style.width = `${hpPercentage}%`;
        healthBarFillEl.style.backgroundColor = hpPercentage < 30
            ? 'var(--color-danger)'
            : (isPlayer ? 'var(--color-emerald)' : '#f97316');
    }

    partEl.classList.toggle('is-destroyed', isDestroyed);
    if (partEl.dataset) {
        partEl.dataset.partState = isDestroyed ? 'destroyed' : 'intact';
    }

    const destroyedOverlay = partEl.querySelector(`#destroyed-${part.instanceId}`);
    if (destroyedOverlay) {
        destroyedOverlay.classList.toggle('hidden', !isDestroyed);
    }
}

function updateActionButtonDOM(button, btnState, overlaySelector) {
    if (!button || !btnState) return;

    button.disabled = btnState.disabled;
    if (button.dataset) {
        button.dataset.disabledReason = btnState.reason || '';
    }
    button.classList.toggle('is-ready', !btnState.disabled);
    button.classList.toggle('is-locked', btnState.disabled);
    button.classList.toggle('is-locked--destroyed', btnState.reason === 'destroyed');
    button.classList.toggle('is-locked--cooldown', btnState.reason === 'cooldown');
    button.classList.toggle('is-locked--energy', btnState.reason === 'energy');
    button.classList.toggle('is-locked--missing', btnState.reason === 'missing');

    const statusEl = button.querySelector('.arena-btn-status');
    if (statusEl) {
        statusEl.textContent = btnState.reasonLabel;
    }

    const overlay = button.querySelector(overlaySelector);
    if (overlay) {
        overlay.style.height = `${100 - btnState.progressPct}%`;
    }
}

export function updateCooldownsAndButtons(battleState, options = {}) {
    const sim = resolveSimState(battleState);
    if (!sim?.sides) return;

    const { ownSide } = resolveArenaSides(options.ownSide ?? mountedOwnSide);
    const controls = getArenaControlsState(sim, ownSide);

    if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
        for (const w of controls.weapons) {
            if (!w.present) continue;
            const btn = document.querySelector(`button[data-action="player-attack"][data-slot="${w.slot}"]`);
            updateActionButtonDOM(btn, w, '.cooldown-overlay');
        }

        const dashBtn = document.querySelector('button[data-action="player-dash"]');
        updateActionButtonDOM(dashBtn, controls.dash, '.cooldown-overlay');
    }

    if (activeArenaScene) {
        activeArenaScene.syncFromSim(sim);
    }
}

export function applyArenaEvents(events, sim, options = {}) {
    if (!events || events.length === 0) return;
    const { onRevive } = options;

    const animations = mapEventsToAnimations(events, sim, lastHpSnapshot);
    if (activeArenaScene && animations.length > 0) {
        activeArenaScene.playAnimations(animations);
    }

    events.forEach((evt) => {
        if (evt.type === 'damage') {
            showDamagePopup(evt.targetInstanceId, evt.damage);
        } else if (evt.type === 'reflect') {
            showDamagePopup(evt.targetInstanceId, evt.damage);
        } else if (evt.type === 'heal' || evt.type === 'dodge' || evt.type === 'last_stand' || evt.type === 'dash') {
            showDamagePopup(evt.targetInstanceId, 0, evt.text);
        } else if (evt.type === 'revive') {
            showDamagePopup(evt.targetInstanceId, 0, evt.text);
            if (typeof onRevive === 'function') onRevive(evt);
        }
    });

    if (sim) {
        lastHpSnapshot = capturePartHpSnapshot(sim);
    }
}

export function getArenaScene() {
    return activeArenaScene;
}

export function unmountArena() {
    if (activeArenaScene) {
        activeArenaScene.destroy();
        activeArenaScene = null;
    }
    mountedSimRef = null;
    lastHpSnapshot = null;
    if (typeof document !== 'undefined' && document.body?.classList) {
        document.body.classList.remove('arena-mode');
    }
}

export function showDamagePopup(partInstanceId, damage, specialText = null, customColor = null) {
    if (!partInstanceId) return;
    const partEl = document.getElementById(`part-${partInstanceId}`);
    if (!partEl) return;

    const damageEl = document.createElement('div');
    damageEl.className = 'damage-popup';
    damageEl.innerText = specialText ? specialText : `-${damage}`;

    if (customColor) {
        damageEl.style.color = customColor;
    } else if (specialText) {
        if (specialText.includes('WIEDERBELEBT') || specialText.includes('🩸')) {
            damageEl.style.color = '#f43f5e';
            damageEl.style.textShadow = '0 0 10px rgba(244, 63, 94, 0.9)';
        } else if (specialText.includes('+')) {
            damageEl.style.color = '#10B981';
            damageEl.style.textShadow = '0 0 10px rgba(16, 185, 129, 0.9)';
        } else {
            damageEl.style.color = '#06b6d4';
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
