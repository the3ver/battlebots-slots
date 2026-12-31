/**
 * Battlebots mit Slots (battlebots-slots)
 * Haupteinstiegspunkt (ES Module)
 */

import { ALL_PARTS } from './data/parts.js';
import { CURRENT_VERSION } from './config/constants.js';
import { gameState, createInitialPlayer, createInitialBattleState } from './state/gameState.js';
import { savePlayerData, loadPlayerData, hasSavedGame, clearSavedGame, shouldShowWhatsNew } from './services/storage.js';
import { createAutoSaver, resolveStartupSave, isValidPlayerSave, SAVE_PAUSED_MESSAGE } from './services/autoSave.js';
import { generateMarketItems, buyMarketItem } from './services/market.js';
import { equipItem, unequipItem, equipAll, unequipAll, repairItem, sellItem } from './services/workshop.js';
import {
    generateOpponent,
    calculateBattleRewards,
} from './services/battleEngine.js';
import {
    TICK_MS,
    createBattle,
    step,
    chooseInputs,
    mapSimResultForSide,
} from './services/battleSim.js';

import { showToast } from './ui/toast.js';
import { showConfirm, openModalDialog, closeModalDialog, isDialogOpen } from './ui/dialog.js';
import { renderMarket, renderBuyPreview, clearBuyPreview, unmountMarketPreviews } from './ui/renderMarket.js';
import { renderWorkshop, unmountWorkshopPreviews } from './ui/renderWorkshop.js';
import { openWhatsNewModal, closeWhatsNewModal } from './ui/renderWhatsNew.js';
import {
    renderArena,
    updateEnergyBars,
    updatePartUI,
    updateArenaTargetUI,
    updateCooldownsAndButtons,
    applyArenaEvents,
    getArenaScene,
    unmountArena,
} from './ui/renderArena.js';
import { resolveValidTargetSlot } from './ui/arenaViewModel.js';


// --- DOM ELEMENTE ---
const creditsEl = document.getElementById('player-credits');
const views = {
    market: document.getElementById('market-view'),
    workshop: document.getElementById('workshop-view'),
    arena: document.getElementById('arena-view'),
    online: document.getElementById('online-view'),
};
const navButtons = {
    market: document.getElementById('nav-market'),
    workshop: document.getElementById('nav-workshop'),
    arena: document.getElementById('nav-arena'),
    online: document.getElementById('nav-online'),
};
let onlineModulePromise = null;
let onlineModule = null;

function isOnlineFeatureEnabled() {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('online') === '1';
}

function loadOnlineModule() {
    if (!onlineModulePromise) {
        onlineModulePromise = import('./ui/renderOnline.js').then((mod) => {
            onlineModule = mod;
            return mod;
        });
    }
    return onlineModulePromise;
}
const confirmBuyModal = document.getElementById('confirm-buy-modal');
const confirmBuyText = document.getElementById('confirm-buy-text');
const confirmBuyBtn = document.getElementById('confirm-buy-btn');
const cancelBuyBtn = document.getElementById('cancel-buy-btn');

const battleResultModal = document.getElementById('battle-result-modal');
const battleResultTitle = document.getElementById('battle-result-title');
const battleResultBase = document.getElementById('battle-result-base');
const battleResultBonus = document.getElementById('battle-result-bonus');
const battleResultTotal = document.getElementById('battle-result-total');
const battleResultCloseBtn = document.getElementById('battle-result-close-btn');

const newGameBtn = document.getElementById('new-game-btn');

const autoSaver = createAutoSaver({
    save: savePlayerData,
    onSaveError: (message) => showToast(message, { tone: 'error', duration: 5000 }),
});

// --- NAVIGATION & ROUTING ---
export function updateNavState() {
    const battleActive = (gameState.battleState?.active || gameState.battleState?.inCountdown) || false;
    if (navButtons.market) {
        navButtons.market.disabled = battleActive;
        navButtons.market.classList.toggle('opacity-40', battleActive);
        navButtons.market.classList.toggle('cursor-not-allowed', battleActive);
    }
    if (navButtons.workshop) {
        navButtons.workshop.disabled = battleActive;
        navButtons.workshop.classList.toggle('opacity-40', battleActive);
        navButtons.workshop.classList.toggle('cursor-not-allowed', battleActive);
    }
    if (navButtons.online) {
        navButtons.online.disabled = battleActive;
        navButtons.online.classList.toggle('opacity-40', battleActive);
        navButtons.online.classList.toggle('cursor-not-allowed', battleActive);
    }
    if (newGameBtn) {
        newGameBtn.disabled = battleActive;
        newGameBtn.classList.toggle('opacity-40', battleActive);
        newGameBtn.classList.toggle('cursor-not-allowed', battleActive);
    }
}

function leaveOnlineSession() {
    if (onlineModule) {
        onlineModule.leaveOnlineIfActive();
    } else if (onlineModulePromise) {
        onlineModulePromise.then((mod) => {
            if (gameState.currentView !== 'online') {
                mod.leaveOnlineIfActive();
            }
        });
    }
}

export function navigateTo(viewName) {
    if ((gameState.battleState?.active || gameState.battleState?.inCountdown) && viewName !== 'arena') {
        showToast("Gefecht läuft! Beende den Kampf oder nutze den Notausstieg.");
        return;
    }

    if (gameState.currentView === 'online' && viewName !== 'online') {
        leaveOnlineSession();
    }

    gameState.currentView = viewName;

    if (viewName !== 'market') unmountMarketPreviews();
    if (viewName !== 'workshop') unmountWorkshopPreviews();
    if (viewName !== 'arena') unmountArena();

    Object.values(views).forEach(v => v?.classList.remove('active-view'));
    if (views[viewName]) {
        views[viewName].classList.add('active-view');
    }

    Object.values(navButtons).forEach(b => {
        if (!b) return;
        b.classList.remove('btn-primary', 'text-gray-900');
        b.classList.add('btn-secondary');
    });
    if (navButtons[viewName]) {
        navButtons[viewName].classList.add('btn-primary');
        navButtons[viewName].classList.remove('btn-secondary');
    }

    if (viewName === 'market' && gameState.marketItems.length === 0) {
        refreshMarket();
    }
    if (viewName === 'arena' && !gameState.battleState.active) {
        startBattle();
    }

    updateNavState();
    renderAll();
}

export function renderAll() {
    updateNavState();

    if (creditsEl) {
        creditsEl.innerText = gameState.player.credits;
    }

    if (gameState.currentView === 'market') {
        renderMarket(gameState.marketItems, gameState.player, requestBuyConfirmation);
    } else if (gameState.currentView === 'workshop') {
        renderWorkshop(gameState.player, {
            onEquip: handleEquipItem,
            onUnequip: handleUnequipItem,
            onRepair: handleRepairItem,
            onSell: handleSellItem
        });
    } else if (gameState.currentView === 'arena') {
        renderArena(gameState.battleState, gameState.player.robot, gameState.opponent);
    } else if (gameState.currentView === 'online') {
        loadOnlineModule().then(({ renderOnline }) => {
            if (gameState.currentView === 'online') {
                renderOnline(() => gameState.player);
            }
        });
    }
}

// --- SPIELER-ÄNDERUNGEN (ZENTRALE STELLE FÜR AUTO-SAVE) ---
function commitPlayerChange(mutateFn, { render = true } = {}) {
    const result = mutateFn(gameState.player);
    if (result && result.success === false) {
        return result;
    }
    autoSaver.persist(gameState.player);
    if (render) {
        renderAll();
    }
    return result;
}

// --- MARKT LOGIK ---
export function refreshMarket() {
    gameState.marketItems = generateMarketItems(ALL_PARTS, 6);
    renderAll();
}

function closeBuyConfirmationModal() {
    clearBuyPreview();
    if (confirmBuyBtn) {
        confirmBuyBtn.onclick = null;
    }
    closeModalDialog(confirmBuyModal);
}

function requestBuyConfirmation(item) {
    if (isDialogOpen()) return;
    if (!item || (gameState.player.credits || 0) < item.cost) {
        if (item) {
            showToast('Nicht genügend Credits.', { tone: 'warning' });
        }
        return;
    }

    if (confirmBuyText) {
        confirmBuyText.textContent = `Möchtest du "${item.name}" für ${item.cost} Credits kaufen?`;
    }

    let handled = false;
    const handleConfirm = () => {
        if (handled) return;
        handled = true;
        executeBuyItem(item.id);
    };

    if (confirmBuyBtn) {
        confirmBuyBtn.onclick = handleConfirm;
    }
    if (confirmBuyModal) {
        openModalDialog(confirmBuyModal, {
            initialFocus: confirmBuyBtn,
            labelledBy: 'confirm-buy-title',
            describedBy: 'confirm-buy-text',
            onConfirm: handleConfirm,
            onCancel: closeBuyConfirmationModal,
        });
        renderBuyPreview(item);
    }
}

function executeBuyItem(itemId) {
    const result = commitPlayerChange((player) => {
        const buyResult = buyMarketItem(player, ALL_PARTS, itemId);
        if (buyResult.success) {
            closeBuyConfirmationModal();
            showToast(`"${buyResult.item.name}" gekauft!`);
        }
        return buyResult;
    });
    if (!result.success) {
        closeBuyConfirmationModal();
        showToast(result.error || "Kauf fehlgeschlagen.", { tone: 'error' });
    }
}

// --- WERKSTATT LOGIK ---
function handleEquipItem(instanceId) {
    if (isDialogOpen()) return;
    const result = commitPlayerChange((player) => equipItem(player, instanceId));
    if (!result.success) {
        showToast(result.error || "Ausrüsten fehlgeschlagen.", { tone: 'error' });
    }
}

function handleUnequipItem(slotName) {
    if (isDialogOpen()) return;
    commitPlayerChange((player) => unequipItem(player, slotName));
}

function handleRepairItem(instanceId) {
    if (isDialogOpen()) return;
    const result = commitPlayerChange((player) => {
        const repairResult = repairItem(player, instanceId);
        if (repairResult.success) {
            showToast("Teil erfolgreich repariert!");
        }
        return repairResult;
    });
    if (!result.success) {
        showToast(result.error || "Reparatur fehlgeschlagen.", { tone: 'error' });
    }
}

async function handleSellItem(instanceId, price) {
    if (isDialogOpen()) return;
    const confirmed = await showConfirm({
        title: 'Teil verkaufen?',
        message: `Wirklich verkaufen für ${price} Credits?`,
        confirmText: 'Verkaufen',
        cancelText: 'Abbrechen',
        tone: 'warning',
    });
    if (!confirmed) return;

    commitPlayerChange((player) => {
        const sellResult = sellItem(player, instanceId);
        if (sellResult.success) {
            showToast(`Gegenstand für ${sellResult.price} Credits verkauft!`);
        }
        return sellResult;
    });
}

// --- ARENA & KAMPF LOGIK ---
const SURRENDER_CONFIRM_MIN_DELAY_MS = 400;
let countdownTimerId = null;
let surrenderConfirmTimerId = null;
let surrenderArmed = false;
let surrenderArmedAt = 0;

function resetSurrenderConfirm() {
    if (surrenderConfirmTimerId) {
        clearTimeout(surrenderConfirmTimerId);
        surrenderConfirmTimerId = null;
    }
    surrenderArmed = false;
    surrenderArmedAt = 0;
    const btn = document.getElementById('arena-surrender-btn');
    if (btn) {
        btn.dataset.confirmArmed = 'false';
        btn.classList.remove('is-armed');
        btn.textContent = '🏳️ Aufgeben';
    }
}

export function runArenaCountdown(onComplete) {
    const overlay = document.getElementById('arena-countdown-overlay');
    const numberEl = document.getElementById('countdown-number');
    const subtextEl = document.getElementById('countdown-subtext');

    if (!overlay || !numberEl) {
        if (onComplete) onComplete();
        return;
    }

    if (countdownTimerId) {
        clearTimeout(countdownTimerId);
        countdownTimerId = null;
    }

    overlay.classList.remove('hidden');
    overlay.style.opacity = '1';

    const steps = [
        { num: '3', text: 'SYSTEME WERDEN GELADEN...' },
        { num: '2', text: 'ENERGIE-KONDENSATOREN AKTIV...' },
        { num: '1', text: 'WAFFENSYSTEME ENTSICHERT...' },
        { num: 'KÄMPFEN!', text: 'FEUER FREI!' }
    ];

    let currentStep = 0;

    const setStep = (step) => {
        numberEl.innerText = step.num;
        if (subtextEl) subtextEl.innerText = step.text;
        numberEl.classList.remove('countdown-anim');
        void numberEl.offsetWidth; // Force reflow
        numberEl.classList.add('countdown-anim');
    };

    const nextStep = () => {
        if (currentStep < steps.length) {
            setStep(steps[currentStep]);
            currentStep++;
            const delay = currentStep === steps.length ? 700 : 1000;
            countdownTimerId = setTimeout(nextStep, delay);
        } else {
            overlay.style.opacity = '0';
            setTimeout(() => {
                overlay.classList.add('hidden');
                if (onComplete) onComplete();
            }, 300);
        }
    };

    nextStep();
}

const MAX_FRAME_DELTA_MS = 250;

function createBattleSeed() {
    return ((Date.now() ^ Math.floor(Math.random() * 0xFFFFFFFF)) >>> 0) || 1;
}

function initAiStartDelays(sim, rng = Math.random) {
    const delays = {};
    Object.entries(sim?.sides?.b?.parts || {}).forEach(([slot, item]) => {
        if (item && item.type === 'Waffe') {
            const cooldown = item.stats?.cooldown || 2000;
            delays[slot] = Math.round(cooldown * rng());
        }
    });
    return delays;
}

function launchBattleWithOpponent(opponent, battleMeta = null) {
    gameState.opponent = opponent;
    const sim = createBattle({
        robotA: gameState.player.robot,
        robotB: gameState.opponent,
        seed: createBattleSeed(),
    });
    gameState.battleState = {
        active: false,
        inCountdown: true,
        sim,
        meta: battleMeta,
        selectedTargetSlot: null,
        pendingInputs: { a: [], b: [] },
        aiStartDelays: {},
        accumulatorMs: 0,
        lastFrameTime: 0,
    };

    resetSurrenderConfirm();
    updateNavState();
    renderArena(gameState.battleState, gameState.player.robot, gameState.opponent);

    runArenaCountdown(() => {
        const battleStartTime = performance.now();
        gameState.battleState.inCountdown = false;
        gameState.battleState.active = true;
        gameState.battleState.lastFrameTime = battleStartTime;
        gameState.battleState.accumulatorMs = 0;
        gameState.battleState.aiStartDelays = initAiStartDelays(gameState.battleState.sim);
        updateNavState();
        requestAnimationFrame(gameLoop);
    });
}

export function startBattle() {
    const hasParts = Object.values(gameState.player.robot).some(p => p !== null);
    if (!hasParts) {
        showToast("Du kannst nicht ohne Teile kämpfen!", { tone: 'warning' });
        navigateTo('workshop');
        return;
    }

    const opponent = generateOpponent(gameState.player.robot, ALL_PARTS);
    launchBattleWithOpponent(opponent);
}

function applyBattleEventsToUI(events, sim) {
    applyArenaEvents(events, sim, {
        ownSide: 'a',
        onRevive: () => {
            showToast('🩸 Set-Bonus aktiviert: Rumpf-Wiederbelebung (+30% HP)!');
        },
    });
}

export function toggleArenaTarget(slot) {
    const bs = gameState.battleState;
    if (!bs?.sim || (!bs.active && !bs.inCountdown)) return null;
    const valid = resolveValidTargetSlot(bs.sim, 'b', slot);
    if (!valid) return bs.selectedTargetSlot ?? null;

    bs.selectedTargetSlot = bs.selectedTargetSlot === valid ? null : valid;
    updateArenaTargetUI(bs, { ownSide: 'a' });
    updateCooldownsAndButtons(bs, { ownSide: 'a' });
    return bs.selectedTargetSlot;
}

export function playerAttack(slot) {
    const bs = gameState.battleState;
    if (!bs?.active || !bs.sim) return;
    const validTarget = resolveValidTargetSlot(bs.sim, 'b', bs.selectedTargetSlot);
    const action = { type: 'attack', slot };
    if (validTarget) {
        action.targetSlot = validTarget;
    }
    bs.pendingInputs.a.push(action);
}

export function playerDash() {
    const bs = gameState.battleState;
    if (!bs?.active || !bs.sim) return;
    bs.pendingInputs.a.push({ type: 'dash' });
}

export function gameLoop(timestamp) {
    const bs = gameState.battleState;
    if (!bs?.active || !bs.sim) return;

    const rawDelta = bs.lastFrameTime ? (timestamp - bs.lastFrameTime) : TICK_MS;
    const clampedDelta = Math.max(0, Math.min(rawDelta, MAX_FRAME_DELTA_MS));
    bs.lastFrameTime = timestamp;
    bs.accumulatorMs += clampedDelta;

    while (bs.accumulatorMs >= bs.sim.tickMs && bs.active) {
        bs.accumulatorMs -= bs.sim.tickMs;
        const aInputs = bs.pendingInputs.a.splice(0);
        const bInputs = chooseInputs(bs.sim, 'b', { startDelays: bs.aiStartDelays });
        const events = step(bs.sim, { a: aInputs, b: bInputs });
        applyBattleEventsToUI(events, bs.sim);

        if (bs.sim.ended) {
            updateEnergyBars(bs.sim);
            Object.values(bs.sim.sides.a.parts || {}).forEach(updatePartUI);
            Object.values(bs.sim.sides.b.parts || {}).forEach(updatePartUI);
            bs.selectedTargetSlot = resolveValidTargetSlot(bs.sim, 'b', bs.selectedTargetSlot);
            updateArenaTargetUI(bs, { ownSide: 'a' });
            updateCooldownsAndButtons(bs, { ownSide: 'a' });
            endBattle(mapSimResultForSide(bs.sim.result, 'a'));
            return;
        }
    }

    updateEnergyBars(bs.sim);

    // Update HP/Status overlays of parts
    Object.values(bs.sim.sides.a.parts || {}).forEach(updatePartUI);
    Object.values(bs.sim.sides.b.parts || {}).forEach(updatePartUI);

    // Clear target if destroyed & refresh target/strength indicators
    bs.selectedTargetSlot = resolveValidTargetSlot(bs.sim, 'b', bs.selectedTargetSlot);
    updateArenaTargetUI(bs, { ownSide: 'a' });

    // Update Cooldowns & Buttons
    updateCooldownsAndButtons(bs, { ownSide: 'a' });

    requestAnimationFrame(gameLoop);
}

export function endBattle(result) {
    resetSurrenderConfirm();
    const bs = gameState.battleState;
    bs.active = false;
    bs.inCountdown = false;
    bs.pendingInputs = { a: [], b: [] };

    if (countdownTimerId) {
        clearTimeout(countdownTimerId);
        countdownTimerId = null;
    }
    const overlay = document.getElementById('arena-countdown-overlay');
    if (overlay) overlay.classList.add('hidden');

    // HP-Stand auf Spieler-Roboter übertragen und Belohnung gutschreiben
    const simPartsA = bs.sim?.sides?.a?.parts || {};
    let rewards = null;
    commitPlayerChange((player) => {
        Object.keys(player.robot).forEach(slot => {
            if (player.robot[slot]) {
                const finalPart = simPartsA[slot];
                player.robot[slot].currentHP = finalPart ? finalPart.currentHP : 0;
            }
        });

        const playerCurrentHP = Object.values(player.robot).reduce((sum, p) => sum + (p ? p.currentHP : 0), 0);
        const playerStartHP = bs.sim?.sides?.a?.startHP ?? playerCurrentHP;
        rewards = calculateBattleRewards(result, gameState.opponent, playerStartHP, playerCurrentHP);
        player.credits += rewards.totalReward;
        return { success: true };
    }, { render: false });

    if (battleResultTitle) {
        if (result === 'win' || result === 'win_tko' || result === 'win_torso') {
            if (result === 'win_torso') {
                battleResultTitle.innerText = "🏆 Sieg – Rumpf zerstört!";
                if (battleResultBase) battleResultBase.innerText = `Gegner-Rumpf zerstört: ${rewards.baseReward} C`;
            } else if (result === 'win_tko') {
                battleResultTitle.innerText = "🏆 Sieg durch T.K.O.!";
                if (battleResultBase) battleResultBase.innerText = `Gegner entwaffnet: ${rewards.baseReward} C`;
            } else {
                battleResultTitle.innerText = "🏆 Sieg!";
                if (battleResultBase) battleResultBase.innerText = `Basis-Prämie: ${rewards.baseReward} C`;
            }
            battleResultTitle.className = "text-xl md:text-2xl font-black mb-3 text-emerald-400";
            if (battleResultBonus) battleResultBonus.innerText = `Effizienz-Bonus: +${rewards.bonusReward} C`;
        } else if (result === 'draw') {
            battleResultTitle.innerText = "🤝 Unentschieden";
            battleResultTitle.className = "text-xl md:text-2xl font-black mb-3 text-amber-400";
            const aTorsoDown = (bs.sim?.sides?.a?.parts?.['Rumpf']?.currentHP ?? 1) <= 0;
            const bTorsoDown = (bs.sim?.sides?.b?.parts?.['Rumpf']?.currentHP ?? 1) <= 0;
            const drawReason = (aTorsoDown && bTorsoDown)
                ? 'Beide Rümpfe zerstört'
                : (aTorsoDown || bTorsoDown ? 'Gleichzeitiges K.O.' : 'Beide entwaffnet');
            if (battleResultBase) battleResultBase.innerText = `${drawReason} (Trostprämie): ${rewards.baseReward} C`;
            if (battleResultBonus) battleResultBonus.innerText = ``;
        } else {
            // 'loss', 'loss_tko', 'loss_torso', 'surrender'
            if (result === 'surrender') {
                battleResultTitle.innerText = "🏳️ Notausstieg";
                if (battleResultBase) battleResultBase.innerText = `Aufgegeben (Teile gerettet): ${rewards.baseReward} C`;
            } else if (result === 'loss_torso') {
                battleResultTitle.innerText = "💥 Niederlage – Rumpf zerstört";
                if (battleResultBase) battleResultBase.innerText = `Dein Rumpf wurde zerstört (Teilnahme-Prämie): ${rewards.baseReward} C`;
            } else if (result === 'loss_tko') {
                battleResultTitle.innerText = "💥 Entwaffnet (T.K.O.)";
                if (battleResultBase) battleResultBase.innerText = `Alle Waffen zerstört (Teilnahme-Prämie): ${rewards.baseReward} C`;
            } else {
                battleResultTitle.innerText = "💥 Zerstört";
                if (battleResultBase) battleResultBase.innerText = `Teilnahme-Prämie: ${rewards.baseReward} C`;
            }
            battleResultTitle.className = "text-xl md:text-2xl font-black mb-3 text-red-400";
            if (battleResultBonus) battleResultBonus.innerText = ``;
        }
    }

    if (battleResultTotal) {
        battleResultTotal.innerText = `Gesamt: ${rewards.totalReward} C`;
    }

    if (creditsEl) creditsEl.innerText = gameState.player.credits;

    updateNavState();

    if (battleResultModal) {
        const closeBattleResult = () => {
            closeModalDialog(battleResultModal);
            navigateTo('workshop');
        };
        openModalDialog(battleResultModal, {
            initialFocus: battleResultCloseBtn,
            labelledBy: 'battle-result-title',
            describedBy: 'battle-result-total',
            onCancel: closeBattleResult,
            onConfirm: closeBattleResult,
        });
    }
}

// --- PERSISTENZ & INITIALISIERUNG ---
export function saveGame() {
    const { saved } = autoSaver.persist(gameState.player);
    if (saved) {
        showToast("Spiel gespeichert!");
    }
}

export function loadGame() {
    let loadedPlayer = null;
    try {
        loadedPlayer = loadPlayerData();
    } catch {
        return false;
    }
    if (loadedPlayer && isValidPlayerSave(loadedPlayer)) {
        gameState.player = loadedPlayer;
        showToast("Spielstand geladen!");
        navigateTo('workshop');
        renderAll();
        return true;
    }
    return false;
}

export function startNewGame() {
    if (gameState.currentView === 'online') {
        leaveOnlineSession();
    }
    gameState.reset();
    gameState.marketItems = generateMarketItems(ALL_PARTS, 6);
    navigateTo('market');
}

export async function restoreOrStartGame() {
    const outcome = await resolveStartupSave({
        hasSave: hasSavedGame,
        load: loadPlayerData,
        clear: clearSavedGame,
        confirmResetCorrupted: () => showConfirm({
            title: 'Spielstand beschädigt',
            message: 'Der gespeicherte Spielstand ist beschädigt und kann nicht geladen werden. Möchtest du ihn löschen und ein neues Spiel starten? Wenn du ihn behältst: Es wird nicht gespeichert.',
            confirmText: 'Neues Spiel starten',
            cancelText: 'Behalten',
            tone: 'danger',
            defaultFocus: 'cancel',
        }),
    });

    if (outcome.status === 'loaded') {
        autoSaver.resume();
        gameState.player = outcome.player;
        showToast("Spielstand geladen!");
        navigateTo('workshop');
        return;
    }

    if (outcome.status === 'corrupted-reset') {
        autoSaver.resume();
        autoSaver.resetErrorState();
        startNewGame();
        showToast("Neues Spiel gestartet!");
        return;
    }

    if (outcome.status === 'corrupted-kept') {
        autoSaver.pause();
        startNewGame();
        showToast(SAVE_PAUSED_MESSAGE, { tone: 'warning', duration: 5000 });
        return;
    }

    if (outcome.status === 'storage-unavailable') {
        autoSaver.resume();
        startNewGame();
        autoSaver.notifySaveUnavailable();
        return;
    }

    autoSaver.resume();
    startNewGame();
}

export async function initializeGame() {
    // Event Delegation für Spieler-Aktionen (Angriff & Ausweich-Dash)
    document.addEventListener('click', (event) => {
        if (gameState.currentView !== 'arena') return;

        const attackBtn = event.target.closest('button[data-action="player-attack"]');
        if (attackBtn && !attackBtn.disabled && attackBtn.dataset.slot) {
            playerAttack(attackBtn.dataset.slot);
            return;
        }

        const dashBtn = event.target.closest('button[data-action="player-dash"]');
        if (dashBtn && !dashBtn.disabled) {
            playerDash();
            return;
        }

        const opponentPartRow = event.target.closest('#opponent-robot-parts .arena-part-row[data-slot]');
        if (opponentPartRow && opponentPartRow.dataset.slot) {
            toggleArenaTarget(opponentPartRow.dataset.slot);
            return;
        }

        const stageEl = event.target.closest('#arena-stage');
        if (stageEl) {
            const hit = getArenaScene()?.pickPartAtClientPoint(event.clientX, event.clientY);
            if (hit && hit.side === 'b' && hit.slot) {
                toggleArenaTarget(hit.slot);
            }
        }
    });

    // Navigation & Arena Action Buttons
    if (navButtons.market) navButtons.market.addEventListener('click', () => {
        if (isDialogOpen()) return;
        navigateTo('market');
    });
    if (navButtons.workshop) navButtons.workshop.addEventListener('click', () => {
        if (isDialogOpen()) return;
        navigateTo('workshop');
    });
    if (navButtons.online && isOnlineFeatureEnabled()) {
        navButtons.online.classList.remove('hidden');
        navButtons.online.addEventListener('click', () => {
            if (isDialogOpen()) return;
            navigateTo('online');
        });
    }
    if (navButtons.arena) {
        navButtons.arena.addEventListener('click', async () => {
            if (isDialogOpen()) return;
            if (gameState.battleState?.active || gameState.battleState?.inCountdown) return;
            const confirmed = await showConfirm({
                title: 'In die Arena?',
                message: 'Bist du bereit zu kämpfen? Du kannst die Werkstatt danach nicht mehr betreten.',
                confirmText: 'Kämpfen',
                cancelText: 'Abbrechen',
                tone: 'danger',
            });
            if (confirmed) {
                navigateTo('arena');
            }
        });
    }

    const arenaSurrenderBtn = document.getElementById('arena-surrender-btn');
    if (arenaSurrenderBtn) {
        arenaSurrenderBtn.dataset.confirmArmed = 'false';
        arenaSurrenderBtn.addEventListener('click', () => {
            if (!gameState.battleState.active) return;
            if (!surrenderArmed) {
                surrenderArmed = true;
                surrenderArmedAt = Date.now();
                arenaSurrenderBtn.dataset.confirmArmed = 'true';
                arenaSurrenderBtn.classList.add('is-armed');
                arenaSurrenderBtn.textContent = '⚠️ Wirklich aufgeben?';
                if (surrenderConfirmTimerId) clearTimeout(surrenderConfirmTimerId);
                surrenderConfirmTimerId = setTimeout(resetSurrenderConfirm, 3500);
                return;
            }
            if (Date.now() - surrenderArmedAt < SURRENDER_CONFIRM_MIN_DELAY_MS) {
                return;
            }
            resetSurrenderConfirm();
            endBattle('surrender');
        });
    }

    // Quick Action Buttons (Alles ausrüsten / Alles ablegen)
    const equipAllBtn = document.getElementById('equip-all-btn');
    if (equipAllBtn) {
        equipAllBtn.addEventListener('click', () => {
            if (isDialogOpen()) return;
            commitPlayerChange((player) => {
                const res = equipAll(player);
                if (res.equippedCount > 0) {
                    showToast(`${res.equippedCount} Modul(e) ausgerüstet!`);
                    return { success: true, ...res };
                }
                showToast("Keine passenden Module im Inventar.", { tone: 'info' });
                return { success: false, ...res };
            });
        });
    }

    const unequipAllBtn = document.getElementById('unequip-all-btn');
    if (unequipAllBtn) {
        unequipAllBtn.addEventListener('click', () => {
            if (isDialogOpen()) return;
            commitPlayerChange((player) => {
                const res = unequipAll(player);
                if (res.unequippedCount > 0) {
                    showToast(`${res.unequippedCount} Modul(e) abgelegt.`);
                    return { success: true, ...res };
                }
                showToast("Keine Module ausgerüstet.", { tone: 'info' });
                return { success: false, ...res };
            });
        });
    }

    // Modal Events
    if (cancelBuyBtn && confirmBuyModal) {
        cancelBuyBtn.addEventListener('click', () => {
            closeBuyConfirmationModal();
        });
    }

    if (battleResultCloseBtn && battleResultModal) {
        battleResultCloseBtn.addEventListener('click', () => {
            closeModalDialog(battleResultModal);
            navigateTo('workshop');
        });
    }

    const versionLabel = document.getElementById('app-version');
    if (versionLabel) versionLabel.textContent = `v${CURRENT_VERSION}`;

    const whatsNewBtn = document.getElementById('whats-new-btn');
    if (whatsNewBtn) {
        whatsNewBtn.addEventListener('click', () => {
            if (isDialogOpen()) return;
            openWhatsNewModal();
        });
    }

    if (newGameBtn) {
        newGameBtn.addEventListener('click', async () => {
            if (isDialogOpen()) return;
            if (gameState.battleState?.active || gameState.battleState?.inCountdown) return;
            const confirmed = await showConfirm({
                title: 'Neues Spiel starten?',
                message: 'Dein aktueller Spielstand wird gelöscht und du beginnst von vorn. Möchtest du wirklich ein neues Spiel starten?',
                confirmText: 'Neues Spiel',
                cancelText: 'Abbrechen',
                tone: 'danger',
                defaultFocus: 'cancel',
            });
            if (confirmed) {
                try {
                    clearSavedGame();
                } catch {
                    // Ignore storage clear errors when storage is blocked
                }
                autoSaver.resume();
                autoSaver.resetErrorState();
                startNewGame();
                showToast('Neues Spiel gestartet!');
            }
        });
    }

    // Spielstand automatisch laden (oder bei defektem Stand fragen)
    await restoreOrStartGame();

    // "Was gibt's Neues" prüfen und bei neuer Version anzeigen
    let showWhatsNew = false;
    try {
        showWhatsNew = shouldShowWhatsNew(CURRENT_VERSION);
    } catch {
        showWhatsNew = false;
    }
    if (showWhatsNew) {
        openWhatsNewModal();
    }

}

// Start beim DOM-Ready
if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initializeGame);
    } else {
        initializeGame();
    }
}
