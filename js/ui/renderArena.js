/**
 * Arena UI Rendering for Battlebots-Slots
 * Parameterized by simulation state and `ownSide` ('a' | 'b'); no access to global gameState.
 */
import { BASE_TORSO_NOTE } from '../data/baseTorso.js';
import { getArenaTheme, ARENA_THEME_CSS_VARS } from '../data/arenaThemes.js';
import { RARITY_CONFIG } from '../config/rarity.js';
import { ROBOT_SLOTS } from '../services/battleSim.js';
import {
    resolveArenaSides,
    getSlotShortLabel,
    getArenaControlsState,
    getEnemyWeaponStatus,
    capturePartHpSnapshot,
    mapEventsToAnimations,
    resolveValidTargetSlot,
    isTargetStrongForSide,
    WEAPON_SLOTS,
} from './arenaViewModel.js';
import { mountArenaScene } from './arenaScene.js';

let activeArenaScene = null;
let mountedSimRef = null;
let mountedOwnSide = 'a';
let mountedThemeKey = null;
let lastHpSnapshot = null;
const partFlashTimers = new Map();

function applyArenaThemeToDOM(theme) {
    if (typeof document === 'undefined' || !document.body) return;
    if (theme?.key) {
        document.body.dataset.arenaTheme = theme.key;
    } else {
        delete document.body.dataset.arenaTheme;
    }
    const style = document.body.style;
    if (style && typeof style.setProperty === 'function' && theme?.cssVars) {
        for (const varName of ARENA_THEME_CSS_VARS) {
            const val = theme.cssVars[varName];
            if (val !== undefined) {
                style.setProperty(varName, val);
            } else {
                style.removeProperty(varName);
            }
        }
    }
}

function clearArenaThemeFromDOM() {
    if (typeof document === 'undefined' || !document.body) return;
    delete document.body.dataset.arenaTheme;
    const style = document.body.style;
    if (style && typeof style.removeProperty === 'function') {
        for (const varName of ARENA_THEME_CSS_VARS) {
            style.removeProperty(varName);
        }
    }
}

function resolveSimState(battleState) {
    return battleState?.sim || battleState;
}

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function createArenaPartHTML(part, _unusedOriginalPart, slot, isPlayer, side = isPlayer ? 'a' : 'b', targetMeta = {}) {
    const role = isPlayer ? 'player' : 'opponent';
    const shortSlot = escapeHtml(getSlotShortLabel(slot));
    const safeSlot = escapeHtml(slot);
    const safeSide = escapeHtml(side);

    if (!part) {
        return `
            <div class="card arena-part-row arena-part-row--empty" data-side="${safeSide}" data-slot="${safeSlot}" data-role="${role}" data-part-state="empty">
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
    const isTargetable = !isPlayer && !isDestroyed;
    const isTargeted = Boolean(isTargetable && targetMeta.selectedTargetSlot === slot);
    const isStrong = Boolean(isTargetable && targetMeta.isStrong);
    const rarityConf = RARITY_CONFIG[part.rarity] || { color: 'text-gray-300' };
    const fillColor = hpPercentage < 30 ? 'var(--color-danger)' : (isPlayer ? 'var(--color-emerald)' : '#f97316');
    const safeId = escapeHtml(part.instanceId);
    const safeName = escapeHtml(part.name);
    const extraClasses = [
        isDestroyed ? 'is-destroyed' : '',
        isTargetable ? 'is-targetable' : '',
        isTargeted ? 'is-targeted' : '',
        isStrong ? 'is-strong-matchup' : '',
    ].filter(Boolean).join(' ');

    const badgesHtml = !isPlayer
        ? `<span class="arena-part-badges"><span class="arena-part-badge arena-part-badge--target ${isTargeted ? '' : 'hidden'}">🎯</span><span class="arena-part-badge arena-part-badge--strong ${isStrong ? '' : 'hidden'}">stark</span></span>`
        : '';

    const titleHtml = `<div class="arena-part-title ${rarityConf.color}" title="${safeSlot}: ${safeName}">${safeName}</div>`;
    const status = targetMeta.weaponStatus;
    const titleLineHtml = status
        ? `<div class="arena-part-line">
                ${titleHtml}
                <span class="arena-enemy-cd ${status.state === 'destroyed' ? 'hidden' : ''}" data-state="${status.state}" style="--cd-progress: ${status.progressPct}%">${escapeHtml(status.label)}</span>
            </div>`
        : titleHtml;

    return `
        <div class="card arena-part-row ${extraClasses}" id="part-${safeId}" data-side="${safeSide}" data-slot="${safeSlot}" data-role="${role}" data-part-state="${isDestroyed ? 'destroyed' : 'intact'}" data-targeted="${isTargeted ? 'true' : 'false'}" data-strong="${isStrong ? 'true' : 'false'}">
            <div class="arena-part-top">
                <span class="arena-part-slot">${shortSlot}</span>
                ${badgesHtml}
                ${part.baseTorso ? `<span class="arena-part-badge" title="${BASE_TORSO_NOTE}">fest</span>` : ''}
                <span class="hp-display arena-part-hp">${Math.ceil(currentHP)}/${maxHP}</span>
            </div>
            ${titleLineHtml}
            <div class="health-bar-bg arena-part-bar-bg">
                <div class="health-bar-fill arena-part-bar-fill" style="width: ${hpPercentage}%; background-color: ${fillColor}"></div>
            </div>
            <div id="destroyed-${safeId}" class="destroyed-overlay arena-part-destroyed ${isDestroyed ? '' : 'hidden'}">ZERSTÖRT</div>
        </div>
    `;
}

function createArenaControlsHTML(controls) {
    const equippedWeapons = controls.weapons.filter((w) => w.present);

    const weaponButtonsHtml = equippedWeapons.map((w) => {
        const safeReason = escapeHtml(w.reason || '');
        const safeSlot = escapeHtml(w.slot);
        const reasonClass = w.reason ? `is-locked is-locked--${safeReason}` : 'is-ready';
        const strongClass = w.strongAgainstTarget ? 'is-strong-target' : '';
        const costText = w.energyCost > 0 ? `${w.energyCost} E` : '0 E';
        return `
            <button
                type="button"
                class="btn arena-action-btn arena-weapon-btn ${reasonClass} ${strongClass}"
                data-action="player-attack"
                data-slot="${safeSlot}"
                data-disabled-reason="${safeReason}"
                data-strong-target="${w.strongAgainstTarget ? 'true' : 'false'}"
                ${w.disabled ? 'disabled' : ''}
            >
                <span id="cooldown-${safeSlot}" class="cooldown-overlay arena-btn-cooldown" style="height: ${100 - w.progressPct}%"></span>
                <span class="arena-btn-content">
                    <span class="arena-btn-top">
                        <span class="arena-btn-name">${escapeHtml(w.name)}</span>
                    </span>
                    <span class="arena-btn-meta">
                        <span class="arena-btn-slot">${escapeHtml(getSlotShortLabel(w.slot))}</span>
                        <span class="arena-btn-cost">${costText}</span>
                        <span class="arena-btn-strong ${w.strongAgainstTarget ? '' : 'hidden'}">STARK</span>
                        <span class="arena-btn-status">${escapeHtml(w.reasonLabel)}</span>
                    </span>
                </span>
            </button>
        `;
    }).join('');

    const dash = controls.dash;
    const safeDashReason = escapeHtml(dash.reason || '');
    const dashReasonClass = dash.reason ? `is-locked is-locked--${safeDashReason}` : 'is-ready';
    const dashButtonHtml = `
        <button
            type="button"
            class="btn arena-action-btn arena-dash-btn ${dashReasonClass}"
            data-action="player-dash"
            data-slot="Beine"
            data-disabled-reason="${safeDashReason}"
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

    const rawSelectedTarget = options.selectedTargetSlot !== undefined
        ? options.selectedTargetSlot
        : (battleState?.selectedTargetSlot ?? null);
    const selectedTargetSlot = resolveValidTargetSlot(sim, enemySide, rawSelectedTarget);

    const arenaId = options.arenaId !== undefined
        ? options.arenaId
        : (battleState?.meta?.arenaId ?? null);
    const theme = options.theme || getArenaTheme(arenaId);
    const themeKey = theme.key;

    if (typeof document !== 'undefined' && document.body?.classList) {
        document.body.classList.add('arena-mode');
        applyArenaThemeToDOM(theme);
    }

    playerPartsEl.innerHTML = ROBOT_SLOTS
        .map((slot) => createArenaPartHTML(ownState.parts?.[slot] || null, null, slot, true, ownSide))
        .join('');

    opponentPartsEl.innerHTML = ROBOT_SLOTS
        .map((slot) => createArenaPartHTML(enemyState.parts?.[slot] || null, null, slot, false, enemySide, {
            selectedTargetSlot,
            isStrong: isTargetStrongForSide(sim, ownSide, slot),
            weaponStatus: getEnemyWeaponStatus(sim, enemySide, slot),
        }))
        .join('');

    renderArenaSetBadges('player-arena-sets', ownState.setBonuses, true);
    renderArenaSetBadges('opponent-arena-sets', enemyState.setBonuses, false);

    const controlsEl = document.getElementById('arena-controls');
    if (controlsEl) {
        const controlsState = getArenaControlsState(sim, ownSide, selectedTargetSlot);
        controlsEl.innerHTML = createArenaControlsHTML(controlsState);
    }

    updateEnergyBars(sim, { ownSide });

    const stageEl = document.getElementById('arena-stage');
    if (stageEl) {
        if (!activeArenaScene || mountedSimRef !== sim || mountedOwnSide !== ownSide || mountedThemeKey !== themeKey) {
            if (activeArenaScene) {
                activeArenaScene.destroy();
                activeArenaScene = null;
            }
            mountedSimRef = sim;
            mountedOwnSide = ownSide;
            mountedThemeKey = themeKey;
            activeArenaScene = mountArenaScene(stageEl, sim, { ownSide, theme });
        } else {
            activeArenaScene.syncFromSim(sim);
        }
        activeArenaScene.setSelectedTarget(selectedTargetSlot, {
            strong: isTargetStrongForSide(sim, ownSide, selectedTargetSlot),
        });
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
    if (typeof btnState.strongAgainstTarget === 'boolean') {
        button.classList.toggle('is-strong-target', btnState.strongAgainstTarget);
        if (button.dataset) {
            button.dataset.strongTarget = btnState.strongAgainstTarget ? 'true' : 'false';
        }
        const strongEl = button.querySelector('.arena-btn-strong');
        if (strongEl) {
            strongEl.classList.toggle('hidden', !btnState.strongAgainstTarget);
        }
    }

    const statusEl = button.querySelector('.arena-btn-status');
    if (statusEl) {
        statusEl.textContent = btnState.reasonLabel;
    }

    const overlay = button.querySelector(overlaySelector);
    if (overlay) {
        overlay.style.height = `${100 - btnState.progressPct}%`;
    }
}

function updateEnemyWeaponStatusDOM(sim, enemySide) {
    for (const slot of WEAPON_SLOTS) {
        const el = document.querySelector(`#opponent-robot-parts .arena-part-row[data-slot="${slot}"] .arena-enemy-cd`);
        const status = el && getEnemyWeaponStatus(sim, enemySide, slot);
        if (!status) continue;
        el.dataset.state = status.state;
        el.textContent = status.label;
        el.style.setProperty('--cd-progress', `${status.progressPct}%`);
        el.classList.toggle('hidden', status.state === 'destroyed');
    }
}

export function updateArenaTargetUI(battleState, options = {}) {
    const sim = resolveSimState(battleState);
    if (!sim?.sides) return null;

    const { ownSide, enemySide } = resolveArenaSides(options.ownSide ?? mountedOwnSide);
    const rawTarget = options.selectedTargetSlot !== undefined
        ? options.selectedTargetSlot
        : (battleState?.selectedTargetSlot ?? null);
    const validTarget = resolveValidTargetSlot(sim, enemySide, rawTarget);

    if (typeof document !== 'undefined') {
        const opponentList = document.getElementById('opponent-robot-parts');
        if (opponentList && typeof opponentList.querySelectorAll === 'function') {
            const rows = opponentList.querySelectorAll('.arena-part-row[data-slot]');
            rows.forEach((row) => {
                const slot = row.dataset.slot;
                const part = sim.sides[enemySide]?.parts?.[slot];
                const intact = Boolean(part && typeof part.currentHP === 'number' && part.currentHP > 0);
                const isTargeted = Boolean(intact && validTarget === slot);
                const isStrong = Boolean(intact && isTargetStrongForSide(sim, ownSide, slot));

                row.classList.toggle('is-targetable', intact);
                row.classList.toggle('is-targeted', isTargeted);
                row.classList.toggle('is-strong-matchup', isStrong);
                if (row.dataset) {
                    row.dataset.targeted = isTargeted ? 'true' : 'false';
                    row.dataset.strong = isStrong ? 'true' : 'false';
                }
                const targetBadge = row.querySelector('.arena-part-badge--target');
                if (targetBadge) targetBadge.classList.toggle('hidden', !isTargeted);
                const strongBadge = row.querySelector('.arena-part-badge--strong');
                if (strongBadge) strongBadge.classList.toggle('hidden', !isStrong);
            });
        }
    }

    if (activeArenaScene?.setSelectedTarget) {
        activeArenaScene.setSelectedTarget(validTarget, {
            strong: isTargetStrongForSide(sim, ownSide, validTarget),
        });
    }

    return validTarget;
}

export function updateCooldownsAndButtons(battleState, options = {}) {
    const sim = resolveSimState(battleState);
    if (!sim?.sides) return;

    const { ownSide, enemySide } = resolveArenaSides(options.ownSide ?? mountedOwnSide);
    const rawTarget = options.selectedTargetSlot !== undefined
        ? options.selectedTargetSlot
        : (battleState?.selectedTargetSlot ?? null);
    const validTarget = resolveValidTargetSlot(sim, enemySide, rawTarget);
    const controls = getArenaControlsState(sim, ownSide, validTarget);

    if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
        for (const w of controls.weapons) {
            if (!w.present) continue;
            const btn = document.querySelector(`button[data-action="player-attack"][data-slot="${w.slot}"]`);
            updateActionButtonDOM(btn, w, '.cooldown-overlay');
        }

        const dashBtn = document.querySelector('button[data-action="player-dash"]');
        updateActionButtonDOM(dashBtn, controls.dash, '.cooldown-overlay');

        updateEnemyWeaponStatusDOM(sim, enemySide);
    }

    if (activeArenaScene) {
        activeArenaScene.syncFromSim(sim);
    }
}

function flashArenaPartRow(partInstanceId, tone = 'hit') {
    if (!partInstanceId || typeof document === 'undefined') return;
    const partEl = document.getElementById(`part-${partInstanceId}`);
    if (!partEl) return;

    const flashClasses = ['is-hit-flash', 'is-heal-flash', 'is-dodge-flash'];
    const targetClass = tone === 'heal'
        ? 'is-heal-flash'
        : (tone === 'dodge' ? 'is-dodge-flash' : 'is-hit-flash');

    const prevTimer = partFlashTimers.get(partInstanceId);
    if (prevTimer) clearTimeout(prevTimer);

    partEl.classList.remove(...flashClasses);
    void partEl.offsetWidth;
    partEl.classList.add(targetClass);

    const timerId = setTimeout(() => {
        partFlashTimers.delete(partInstanceId);
        partEl.classList.remove(targetClass);
    }, 320);
    partFlashTimers.set(partInstanceId, timerId);
}

export function applyArenaEvents(events, sim, options = {}) {
    if (!events || events.length === 0) return [];
    const { onRevive } = options;

    const animations = mapEventsToAnimations(events, sim, lastHpSnapshot);
    if (activeArenaScene && animations.length > 0) {
        activeArenaScene.playAnimations(animations);
    }

    events.forEach((evt) => {
        if (evt.type === 'damage' || evt.type === 'reflect') {
            flashArenaPartRow(evt.targetInstanceId, 'hit');
        } else if (evt.type === 'heal') {
            flashArenaPartRow(evt.targetInstanceId, 'heal');
        } else if (evt.type === 'dodge' || evt.type === 'last_stand' || evt.type === 'dash') {
            flashArenaPartRow(evt.targetInstanceId, 'dodge');
        } else if (evt.type === 'revive') {
            flashArenaPartRow(evt.targetInstanceId, 'heal');
            if (typeof onRevive === 'function') onRevive(evt);
        }
    });

    if (sim) {
        lastHpSnapshot = capturePartHpSnapshot(sim);
    }
    return animations;
}

export function getArenaScene() {
    return activeArenaScene;
}

export function unmountArena() {
    for (const timerId of partFlashTimers.values()) {
        clearTimeout(timerId);
    }
    partFlashTimers.clear();
    if (activeArenaScene) {
        activeArenaScene.destroy();
        activeArenaScene = null;
    }
    mountedSimRef = null;
    mountedThemeKey = null;
    lastHpSnapshot = null;
    if (typeof document !== 'undefined' && document.body?.classList) {
        document.body.classList.remove('arena-mode');
        clearArenaThemeFromDOM();
    }
}
