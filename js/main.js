/**
 * Battlebots mit Slots (battlebots-slots)
 * Haupteinstiegspunkt (ES Module)
 */

import { ALL_PARTS } from './data/parts.js';
import { RARITY_CONFIG } from './config/rarity.js';
import { getArenaById } from './data/arenas.js';
import { CURRENT_VERSION } from './config/constants.js';
import { gameState, createInitialPlayer, createInitialBattleState } from './state/gameState.js';
import { savePlayerData, loadPlayerData, hasSavedGame, clearSavedGame, shouldShowWhatsNew } from './services/storage.js';
import { createAutoSaver, resolveStartupSave, isValidPlayerSave, SAVE_PAUSED_MESSAGE } from './services/autoSave.js';
import { generateMarketItems, buyMarketItem } from './services/market.js';
import { currentRobot } from './services/catalog.js';
import { applyBattleDamage } from './data/baseTorso.js';
import { equipItem, unequipItem, equipAll, unequipAll, repairItem, sellItem } from './services/workshop.js';
import {
    generateArenaOpponent,
    holdBackAttacks,
    calculateBattleRewards,
    isWinResult,
} from './services/battleEngine.js';
import {
    normalizeProgression,
    selectArena,
    buildBossRobot,
    getArenaRewardMultiplier,
    isBossUnlocked,
    recordArenaBattleOutcome,
    isRobotBattleReady,
    checkDeadEndStatus,
    applyEmergencyRecovery,
} from './services/progression.js';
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
import { renderArena, unmountArena } from './ui/renderArena.js';
import { createArenaCombat } from './ui/arenaCombat.js';
import { describeBattleResult } from './ui/resultText.js';
import { renderArenaLadder, renderBattleResultProgress } from './ui/renderArenaLadder.js';
import { emergencyBannerHtml } from './ui/emergencyBanner.js';
import { createAudioService } from './services/audio.js';
import { bindSoundToggles } from './ui/soundToggle.js';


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

const championshipModal = document.getElementById('championship-modal');
const championshipContinueBtn = document.getElementById('championship-continue-btn');

const arenaLadderPanel = document.getElementById('arena-ladder-panel');
const arenaCombatPanel = document.getElementById('arena-combat-panel');
const arenaCombatBadge = document.getElementById('arena-combat-badge');
const arenaOpponentTitle = document.getElementById('arena-opponent-title');
const workshopEmergencyBanner = document.getElementById('workshop-emergency-banner');

const newGameBtn = document.getElementById('new-game-btn');

const audio = createAudioService();

function currentBattle() {
    const bs = gameState.battleState;
    if (!bs?.sim || (!bs.active && !bs.inCountdown)) return null;
    return {
        state: bs,
        ownSide: 'a',
        active: bs.active,
        push: (action) => bs.pendingInputs.a.push(action),
        surrender: () => endBattle('surrender'),
    };
}

const combat = createArenaCombat({ audio, getBattle: currentBattle, onTakeOver: () => updateNavState() });

const autoSaver = createAutoSaver({
    save: savePlayerData,
    onSaveError: (message) => showToast(message, { tone: 'error', duration: 5000 }),
});

// --- NAVIGATION & ROUTING ---
export function updateNavState() {
    const battleActive = (gameState.battleState?.active || gameState.battleState?.inCountdown) || combat.isTakenOver();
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
    // Im normalen Kampf bleibt "Kämpfen!" wie bisher, online würde es den Raum verlassen.
    if (navButtons.arena) {
        const locked = combat.isTakenOver();
        navButtons.arena.disabled = locked;
        navButtons.arena.classList.toggle('opacity-40', locked);
        navButtons.arena.classList.toggle('cursor-not-allowed', locked);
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
    // Aus dem Online-Kampf führen nur "Aufgeben" und "Kampf verlassen".
    if (combat.isTakenOver() || ((gameState.battleState?.active || gameState.battleState?.inCountdown) && viewName !== 'arena')) {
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
    if (viewName === 'arena' && !gameState.battleState.active && !gameState.battleState.inCountdown) {
        unmountArena();
    }

    updateNavState();
    renderAll();
}

function renderWorkshopEmergencyBanner() {
    if (!workshopEmergencyBanner) return;
    const deadEnd = checkDeadEndStatus(gameState.player, gameState.marketItems, ALL_PARTS);
    workshopEmergencyBanner.innerHTML = emergencyBannerHtml(deadEnd, {
        bannerId: 'workshop-deadend-card',
        buttonId: 'workshop-emergency-recovery-btn',
    });
    const btn = workshopEmergencyBanner.querySelector('#workshop-emergency-recovery-btn');
    if (btn) {
        btn.addEventListener('click', handleEmergencyRecovery);
    }
}

function handleSelectArena(arenaId) {
    if (isDialogOpen()) return;
    const res = commitPlayerChange((player) => selectArena(player, arenaId));
    if (res && !res.success) {
        showToast(res.error || 'Arena gesperrt.', { tone: 'warning' });
    }
}

function handleEmergencyRecovery() {
    if (isDialogOpen()) return;
    const res = commitPlayerChange((player) => applyEmergencyRecovery(player, gameState.marketItems, ALL_PARTS));
    if (res?.success) {
        showToast(res.message || 'Notfall-Hilfe angewendet!', { tone: 'success' });
    } else if (res?.error) {
        showToast(res.error, { tone: 'info' });
    }
}

export function renderAll() {
    updateNavState();

    if (creditsEl) {
        creditsEl.innerText = gameState.player.credits;
    }

    if (gameState.currentView === 'market') {
        renderMarket(gameState.marketItems, gameState.player, requestBuyConfirmation);
    } else if (gameState.currentView === 'workshop') {
        renderWorkshopEmergencyBanner();
        renderWorkshop(gameState.player, {
            onEquip: handleEquipItem,
            onUnequip: handleUnequipItem,
            onRepair: handleRepairItem,
            onSell: handleSellItem
        });
    } else if (gameState.currentView === 'arena') {
        const inCombat = Boolean(gameState.battleState?.active || gameState.battleState?.inCountdown);
        if (arenaLadderPanel) arenaLadderPanel.classList.toggle('hidden', inCombat);
        if (arenaCombatPanel) arenaCombatPanel.classList.toggle('hidden', !inCombat);
        if (inCombat) {
            renderArena(gameState.battleState, gameState.player.robot, gameState.opponent);
        } else {
            renderArenaLadder(gameState.player, gameState.marketItems, {
                onSelectArena: handleSelectArena,
                onStartNormalBattle: (arenaId) => startBattle({ arenaId, isBoss: false }),
                onStartBossBattle: (arenaId) => startBattle({ arenaId, isBoss: true }),
                onEmergencyRecovery: handleEmergencyRecovery,
            });
        }
    } else if (gameState.currentView === 'online') {
        loadOnlineModule().then(({ renderOnline }) => {
            if (gameState.currentView === 'online') {
                renderOnline(() => gameState.player, { combat, audio });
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
function createMarketOffer() {
    return generateMarketItems(ALL_PARTS, 6, RARITY_CONFIG, gameState.player.credits);
}

export function refreshMarket() {
    gameState.marketItems = createMarketOffer();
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
            audio.play('buy');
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
let onBattleResultClose = null;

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
        robotA: currentRobot(gameState.player.robot),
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

    combat.resetSurrender();
    updateNavState();
    renderArena(gameState.battleState, gameState.player.robot, gameState.opponent);

    combat.runCountdown(() => {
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

export function startBattle(options = {}) {
    const hasParts = Object.values(gameState.player.robot).some(p => p !== null);
    if (!hasParts) {
        showToast("Du kannst nicht ohne Teile kämpfen!", { tone: 'warning' });
        navigateTo('workshop');
        return;
    }

    if (!isRobotBattleReady(gameState.player.robot)) {
        const deadEnd = checkDeadEndStatus(gameState.player, gameState.marketItems, ALL_PARTS);
        if (deadEnd.isDeadEnd) {
            showToast("Nutze die kostenlose Notfall-Hilfe, um deinen Bot kampfbereit zu machen!", { tone: 'warning' });
            renderAll();
            return;
        }
        showToast("Du brauchst mindestens eine intakte Waffe zum Kämpfen!", { tone: 'warning' });
        navigateTo('workshop');
        return;
    }

    const prog = normalizeProgression(gameState.player);
    const requestedArenaId = Number.isInteger(options?.arenaId) ? options.arenaId : prog.selectedArenaId;
    const arena = getArenaById(requestedArenaId) || getArenaById(1);
    const isBoss = Boolean(options?.isBoss);

    if (isBoss && !isBossUnlocked(prog, arena.id)) {
        showToast("Der Boss dieser Arena ist noch nicht freigeschaltet!", { tone: 'warning' });
        return;
    }

    const opponent = isBoss
        ? buildBossRobot(arena.id, ALL_PARTS)
        : generateArenaOpponent(gameState.player.robot, arena);

    if (arenaLadderPanel) arenaLadderPanel.classList.add('hidden');
    if (arenaCombatPanel) arenaCombatPanel.classList.remove('hidden');
    if (arenaCombatBadge) {
        arenaCombatBadge.textContent = isBoss
            ? `Arena ${arena.id} · BOSS`
            : `Arena ${arena.id}: ${arena.name}`;
    }
    if (arenaOpponentTitle) {
        arenaOpponentTitle.textContent = isBoss
            ? `💀 ${arena.boss.name}`
            : '⚔️ Gegner';
    }

    launchBattleWithOpponent(opponent, {
        arenaId: arena.id,
        isBoss,
        rookie: isBoss ? undefined : arena.rookie,
        windupMs: isBoss ? arena.boss.windupMs : undefined,
    });
}

export const toggleArenaTarget = (slot) => combat.toggleTarget(slot);
export const playerAttack = (slot) => combat.attack(slot);
export const playerDash = () => combat.dash();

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
        const aiInputs = chooseInputs(bs.sim, 'b', { startDelays: bs.aiStartDelays, rookie: bs.meta?.rookie });
        const bInputs = holdBackAttacks(bs.sim, 'b', aiInputs, bs.meta?.windupMs);
        const events = step(bs.sim, { a: aInputs, b: bInputs });
        combat.playEvents(events, bs.sim, 'a');

        if (bs.sim.ended) {
            combat.refresh(bs, 'a');
            endBattle(mapSimResultForSide(bs.sim.result, 'a'));
            return;
        }
    }

    combat.refresh(bs, 'a');
    requestAnimationFrame(gameLoop);
}

export function endBattle(result) {
    combat.resetSurrender();
    const bs = gameState.battleState;
    bs.active = false;
    bs.inCountdown = false;
    bs.pendingInputs = { a: [], b: [] };

    combat.cancelCountdown();

    // HP-Stand auf Spieler-Roboter übertragen, Belohnung & Leiter-Fortschritt gutschreiben
    const simPartsA = bs.sim?.sides?.a?.parts || {};
    const progBefore = normalizeProgression(gameState.player);
    const battleMeta = bs.meta || { arenaId: progBefore.selectedArenaId, isBoss: false };
    let rewards = null;
    let progressionOutcome = null;
    commitPlayerChange((player) => {
        applyBattleDamage(player.robot, simPartsA);

        // Wie startHP aus den Teilen des Kampfs, also mit Basis-Rumpf
        const playerCurrentHP = Object.values(simPartsA).reduce((sum, p) => sum + (p ? p.currentHP : 0), 0);
        const playerStartHP = bs.sim?.sides?.a?.startHP ?? playerCurrentHP;
        const rewardMultiplier = getArenaRewardMultiplier(battleMeta.arenaId, player.progression);
        rewards = calculateBattleRewards(result, gameState.opponent, playerStartHP, playerCurrentHP, { rewardMultiplier });
        player.credits += rewards.totalReward;
        progressionOutcome = recordArenaBattleOutcome(player, {
            arenaId: battleMeta.arenaId,
            isBoss: battleMeta.isBoss,
            result,
        }, ALL_PARTS);
        return { success: true };
    }, { render: false });

    audio.playResult(result);

    // Markt-Angebot nach jedem Gefecht erneuern
    gameState.marketItems = createMarketOffer();

    if (battleResultTitle) {
        const text = describeBattleResult(result, bs.sim);
        battleResultTitle.innerText = text.title;
        battleResultTitle.className = `text-xl md:text-2xl font-black mb-3 ${text.toneClass}`;
        if (battleResultBase) battleResultBase.innerText = `${text.reason}: ${rewards.baseReward} C`;
        if (battleResultBonus) {
            battleResultBonus.innerText = isWinResult(result) ? `Effizienz-Bonus: +${rewards.bonusReward} C` : '';
        }
    }

    if (battleResultTotal) {
        battleResultTotal.innerText = `Gesamt: ${rewards.totalReward} C`;
    }

    renderBattleResultProgress(progressionOutcome);

    if (creditsEl) creditsEl.innerText = gameState.player.credits;

    updateNavState();

    if (battleResultModal) {
        onBattleResultClose = () => {
            onBattleResultClose = null;
            closeModalDialog(battleResultModal);
            if (progressionOutcome?.ladderCompletedFirstTime && championshipModal) {
                const closeChampionship = () => {
                    closeModalDialog(championshipModal);
                    navigateTo('arena');
                };
                openModalDialog(championshipModal, {
                    initialFocus: championshipContinueBtn,
                    labelledBy: 'championship-title',
                    describedBy: 'championship-text',
                    onConfirm: closeChampionship,
                    onCancel: closeChampionship,
                });
                return;
            }
            navigateTo('workshop');
        };
        openModalDialog(battleResultModal, {
            initialFocus: battleResultCloseBtn,
            labelledBy: 'battle-result-title',
            describedBy: 'battle-result-total',
            onCancel: onBattleResultClose,
            onConfirm: onBattleResultClose,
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
        normalizeProgression(loadedPlayer);
        gameState.player = loadedPlayer;
        gameState.marketItems = createMarketOffer();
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
    gameState.marketItems = createMarketOffer();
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
        normalizeProgression(outcome.player);
        gameState.player = outcome.player;
        gameState.marketItems = createMarketOffer();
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
    audio.attach();
    bindSoundToggles(audio);

    combat.bind();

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
        navButtons.arena.addEventListener('click', () => {
            if (isDialogOpen()) return;
            if (gameState.battleState?.active || gameState.battleState?.inCountdown) return;
            navigateTo('arena');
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
            if (typeof onBattleResultClose === 'function') {
                onBattleResultClose();
            } else {
                closeModalDialog(battleResultModal);
                navigateTo('workshop');
            }
        });
    }

    if (championshipContinueBtn && championshipModal) {
        championshipContinueBtn.addEventListener('click', () => {
            closeModalDialog(championshipModal);
            navigateTo('arena');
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
