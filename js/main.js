/**
 * Battlebots mit Slots (battlebots-slots)
 * Haupteinstiegspunkt (ES Module)
 */

import { ALL_PARTS } from './data/parts.js';
import { CURRENT_VERSION } from './config/constants.js';
import { gameState, createInitialPlayer, createInitialBattleState } from './state/gameState.js';
import { savePlayerData, loadPlayerData, hasSavedGame, clearSavedGame, shouldShowWhatsNew, setLastSeenVersion } from './services/storage.js';
import { generateMarketItems, buyMarketItem } from './services/market.js';
import { equipItem, unequipItem, equipAll, unequipAll, repairItem, sellItem } from './services/workshop.js';
import {
    generateOpponent,
    setupBattleState,
    initOpponentAttackTimers,
    performDash,
    handleAttack,
    updateCombatTick,
    checkEndCondition,
    calculateBattleRewards,
    getEffectiveCooldown
} from './services/battleEngine.js';

import { showToast } from './ui/toast.js';
import { renderMarket } from './ui/renderMarket.js';
import { renderWorkshop } from './ui/renderWorkshop.js';
import { openWhatsNewModal, closeWhatsNewModal } from './ui/renderWhatsNew.js';
import {
    renderArena,
    updateEnergyBars,
    updatePartUI,
    updateCooldownsAndButtons,
    showDamagePopup
} from './ui/renderArena.js';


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

const saveGameBtn = document.getElementById('save-game-btn');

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
    if (saveGameBtn) {
        saveGameBtn.disabled = battleActive;
        saveGameBtn.classList.toggle('opacity-40', battleActive);
        saveGameBtn.classList.toggle('cursor-not-allowed', battleActive);
    }
}

export function navigateTo(viewName) {
    if ((gameState.battleState?.active || gameState.battleState?.inCountdown) && viewName !== 'arena') {
        showToast("Gefecht läuft! Beende den Kampf oder nutze den Notausstieg.");
        return;
    }

    if (gameState.currentView === 'online' && viewName !== 'online') {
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

    gameState.currentView = viewName;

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

// --- MARKT LOGIK ---
export function refreshMarket() {
    gameState.marketItems = generateMarketItems(ALL_PARTS, 6);
    renderAll();
}

function requestBuyConfirmation(item) {
    if (!item || (gameState.player.credits || 0) < item.cost) return;

    if (confirmBuyText) {
        confirmBuyText.innerText = `Möchtest du "${item.name}" für ${item.cost} Credits kaufen?`;
    }
    if (confirmBuyBtn) {
        confirmBuyBtn.onclick = () => executeBuyItem(item.id);
    }
    if (confirmBuyModal) {
        confirmBuyModal.classList.remove('hidden');
    }
}

function executeBuyItem(itemId) {
    const result = buyMarketItem(gameState.player, ALL_PARTS, itemId);
    if (result.success) {
        showToast(`"${result.item.name}" gekauft!`);
        if (confirmBuyModal) confirmBuyModal.classList.add('hidden');
        renderAll();
    } else {
        alert(result.error || "Kauf fehlgeschlagen.");
    }
}

// --- WERKSTATT LOGIK ---
function handleEquipItem(instanceId) {
    const result = equipItem(gameState.player, instanceId);
    if (result.success) {
        renderAll();
    } else {
        alert(result.error);
    }
}

function handleUnequipItem(slotName) {
    const result = unequipItem(gameState.player, slotName);
    if (result.success) {
        renderAll();
    }
}

function handleRepairItem(instanceId) {
    const result = repairItem(gameState.player, instanceId);
    if (result.success) {
        showToast("Teil erfolgreich repariert!");
        renderAll();
    } else {
        alert(result.error);
    }
}

function handleSellItem(instanceId, price) {
    if (confirm(`Wirklich verkaufen für ${price} Credits?`)) {
        const result = sellItem(gameState.player, instanceId);
        if (result.success) {
            showToast(`Gegenstand für ${result.price} Credits verkauft!`);
            renderAll();
        }
    }
}

// --- ARENA & KAMPF LOGIK ---
let countdownTimerId = null;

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

export function startBattle() {
    const hasParts = Object.values(gameState.player.robot).some(p => p !== null);
    if (!hasParts) {
        alert("Du kannst nicht ohne Teile kämpfen!");
        navigateTo('workshop');
        return;
    }

    gameState.opponent = generateOpponent(gameState.player.robot, ALL_PARTS);
    gameState.battleState = setupBattleState(gameState.player.robot, gameState.opponent);
    gameState.battleState.active = false;
    gameState.battleState.inCountdown = true;

    updateNavState();
    renderArena(gameState.battleState, gameState.player.robot, gameState.opponent);

    runArenaCountdown(() => {
        const battleStartTime = performance.now();
        gameState.battleState.inCountdown = false;
        gameState.battleState.active = true;
        gameState.battleState.lastFrameTime = battleStartTime;
        initOpponentAttackTimers(gameState.battleState, battleStartTime);
        updateNavState();
        requestAnimationFrame(gameLoop);
    });
}

function executeAttack(attackerParts, defenderParts, weaponSlot, attackerEnergyState, defenderEnergyState, combatContext = {}) {
    const result = handleAttack(
        attackerParts,
        defenderParts,
        weaponSlot,
        attackerEnergyState,
        defenderEnergyState,
        Math.random,
        performance.now(),
        combatContext
    );
    if (result.success && result.events) {
        result.events.forEach(evt => {
            if (evt.type === 'damage') {
                showDamagePopup(evt.targetInstanceId, evt.damage);
            } else if (evt.type === 'reflect') {
                showDamagePopup(evt.targetInstanceId, evt.damage);
            } else if (evt.type === 'heal' || evt.type === 'dodge' || evt.type === 'last_stand') {
                showDamagePopup(evt.targetInstanceId, 0, evt.text);
            } else if (evt.type === 'revive') {
                showDamagePopup(evt.targetInstanceId, 0, evt.text);
                showToast('🩸 Set-Bonus aktiviert: Rumpf-Wiederbelebung (+30% HP)!');
            }
        });
    }
    return result;
}

export function playerAttack(slot) {
    const bs = gameState.battleState;
    const weapon = bs.playerBattleParts[slot];
    const energyCost = weapon?.stats?.energyCost || 0;
    const effectiveCooldown = getEffectiveCooldown(weapon, bs.playerBattleParts, bs.opponentBattleParts, bs.playerFlags);
    const lastAttack = bs.lastPlayerAttack[slot] || 0;
    const elapsed = lastAttack === 0 ? effectiveCooldown : (performance.now() - lastAttack);

    if (!weapon || elapsed < effectiveCooldown || bs.playerCurrentEnergy < energyCost || !bs.active) {
        return;
    }

    bs.playerCurrentEnergy -= energyCost;
    const attackerEnergy = { currentEnergy: bs.playerCurrentEnergy, maxEnergy: bs.playerMaxEnergy };
    const defenderEnergy = { currentEnergy: bs.opponentCurrentEnergy, maxEnergy: bs.opponentMaxEnergy };
    executeAttack(
        bs.playerBattleParts,
        bs.opponentBattleParts,
        slot,
        attackerEnergy,
        defenderEnergy,
        {
            attackerFlags: bs.playerFlags,
            defenderFlags: bs.opponentFlags,
            defenderAttackTimers: bs.lastOpponentAttack,
        }
    );
    bs.playerCurrentEnergy = attackerEnergy.currentEnergy;
    bs.opponentCurrentEnergy = defenderEnergy.currentEnergy;
    bs.lastPlayerAttack[slot] = performance.now();
}

export function playerDash() {
    const bs = gameState.battleState;
    if (!bs.active) return;

    const result = performDash(bs, true, 8, 5000, 1200, performance.now());
    if (result.success && result.legs) {
        showDamagePopup(result.legs.instanceId, 0, 'DASH! 💨');
    }
}

export function opponentAttack(slot) {
    const bs = gameState.battleState;
    const weapon = bs.opponentBattleParts[slot];
    if (!weapon || !bs.active) return;

    const energyCost = weapon.stats?.energyCost || 0;
    bs.opponentCurrentEnergy -= energyCost;

    const attackerEnergy = { currentEnergy: bs.opponentCurrentEnergy, maxEnergy: bs.opponentMaxEnergy };
    const defenderEnergy = { currentEnergy: bs.playerCurrentEnergy, maxEnergy: bs.playerMaxEnergy };
    executeAttack(
        bs.opponentBattleParts,
        bs.playerBattleParts,
        slot,
        attackerEnergy,
        defenderEnergy,
        {
            attackerFlags: bs.opponentFlags,
            defenderFlags: bs.playerFlags,
            defenderAttackTimers: bs.lastPlayerAttack,
        }
    );
    bs.opponentCurrentEnergy = attackerEnergy.currentEnergy;
    bs.playerCurrentEnergy = defenderEnergy.currentEnergy;
}

export function gameLoop(timestamp) {
    const bs = gameState.battleState;
    if (!bs.active) return;

    const deltaTime = (timestamp - (bs.lastFrameTime || timestamp)) / 1000;
    bs.lastFrameTime = timestamp;

    updateCombatTick(bs, deltaTime);
    updateEnergyBars(bs);

    // Update HP/Status overlays of parts
    Object.values(bs.playerBattleParts || {}).forEach(updatePartUI);
    Object.values(bs.opponentBattleParts || {}).forEach(updatePartUI);

    // Update Cooldowns & Buttons
    updateCooldownsAndButtons(bs, timestamp);

    // Gegnerische Angriffe ausführen
    Object.entries(bs.opponentBattleParts || {}).forEach(([slot, item]) => {
        if (item && item.type === 'Waffe' && item.currentHP > 0 && item.stats) {
            const cooldown = getEffectiveCooldown(item, bs.opponentBattleParts, bs.playerBattleParts, bs.opponentFlags);
            const elapsed = timestamp - (bs.lastOpponentAttack[slot] ?? 0);
            const energyCost = item.stats.energyCost || 0;

            if (elapsed >= cooldown && bs.opponentCurrentEnergy >= energyCost) {
                opponentAttack(slot);
                bs.lastOpponentAttack[slot] = timestamp;
            }
        }
    });


    const playerCanAttack = Object.values(bs.playerBattleParts || {}).some(p => p?.type === 'Waffe' && p.currentHP > 0);
    const opponentCanAttack = Object.values(bs.opponentBattleParts || {}).some(p => p?.type === 'Waffe' && p.currentHP > 0);

    if (!playerCanAttack && !opponentCanAttack && bs.active) {
        endBattle('draw');
        return;
    }

    const endResult = checkEndCondition(bs.playerBattleParts, bs.opponentBattleParts);
    if (endResult) {
        endBattle(endResult);
        return;
    }

    requestAnimationFrame(gameLoop);
}

export function endBattle(result) {
    const bs = gameState.battleState;
    bs.active = false;
    bs.inCountdown = false;

    if (countdownTimerId) {
        clearTimeout(countdownTimerId);
        countdownTimerId = null;
    }
    const overlay = document.getElementById('arena-countdown-overlay');
    if (overlay) overlay.classList.add('hidden');

    // HP-Stand auf Spieler-Roboter übertragen
    Object.keys(gameState.player.robot).forEach(slot => {
        if (gameState.player.robot[slot]) {
            const finalPart = bs.playerBattleParts[slot];
            gameState.player.robot[slot].currentHP = finalPart ? finalPart.currentHP : 0;
        }
    });

    const playerCurrentHP = Object.values(gameState.player.robot).reduce((sum, p) => sum + (p ? p.currentHP : 0), 0);
    const rewards = calculateBattleRewards(result, gameState.opponent, bs.playerStartHP, playerCurrentHP);

    if (battleResultTitle) {
        if (result === 'win' || result === 'win_tko') {
            battleResultTitle.innerText = result === 'win_tko' ? "🏆 Sieg durch T.K.O.!" : "🏆 Sieg!";
            battleResultTitle.className = "text-xl md:text-2xl font-black mb-3 text-emerald-400";
            if (battleResultBase) battleResultBase.innerText = result === 'win_tko' ? `Gegner entwaffnet: ${rewards.baseReward} C` : `Basis-Prämie: ${rewards.baseReward} C`;
            if (battleResultBonus) battleResultBonus.innerText = `Effizienz-Bonus: +${rewards.bonusReward} C`;
        } else if (result === 'draw') {
            battleResultTitle.innerText = "🤝 Unentschieden";
            battleResultTitle.className = "text-xl md:text-2xl font-black mb-3 text-amber-400";
            if (battleResultBase) battleResultBase.innerText = `Beide entwaffnet (Trostprämie): ${rewards.baseReward} C`;
            if (battleResultBonus) battleResultBonus.innerText = ``;
        } else {
            // 'loss', 'loss_tko', 'surrender'
            battleResultTitle.innerText = result === 'surrender' ? "🏳️ Notausstieg" : (result === 'loss_tko' ? "💥 Entwaffnet (T.K.O.)" : "💥 Zerstört");
            battleResultTitle.className = "text-xl md:text-2xl font-black mb-3 text-red-400";
            if (battleResultBase) battleResultBase.innerText = result === 'surrender' ? `Aufgegeben (Teile gerettet): ${rewards.baseReward} C` : `Teilnahme-Prämie: ${rewards.baseReward} C`;
            if (battleResultBonus) battleResultBonus.innerText = ``;
        }
    }

    if (battleResultTotal) {
        battleResultTotal.innerText = `Gesamt: ${rewards.totalReward} C`;
    }

    gameState.player.credits += rewards.totalReward;
    if (creditsEl) creditsEl.innerText = gameState.player.credits;

    updateNavState();

    if (battleResultModal) {
        battleResultModal.classList.remove('hidden');
    }
}

// --- PERSISTENZ & INITIALISIERUNG ---
export function saveGame() {
    const success = savePlayerData(gameState.player);
    if (success) {
        showToast("Spiel gespeichert!");
    } else {
        alert("Spiel konnte nicht gespeichert werden.");
    }
}

export function loadGame() {
    const loadedPlayer = loadPlayerData();
    if (loadedPlayer) {
        gameState.player = loadedPlayer;
        showToast("Spielstand geladen!");
        navigateTo('workshop');
        renderAll();
    } else {
        alert("Der gespeicherte Spielstand ist fehlerhaft und konnte nicht geladen werden.");
        clearSavedGame();
        startNewGame();
    }
}

export function startNewGame() {
    gameState.reset();
    refreshMarket();
    navigateTo('market');
    renderAll();
}

export function initializeGame() {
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
        }
    });

    // Navigation & Arena Action Buttons
    if (navButtons.market) navButtons.market.addEventListener('click', () => navigateTo('market'));
    if (navButtons.workshop) navButtons.workshop.addEventListener('click', () => navigateTo('workshop'));
    if (navButtons.online && isOnlineFeatureEnabled()) {
        navButtons.online.classList.remove('hidden');
        navButtons.online.addEventListener('click', () => navigateTo('online'));
    }
    if (navButtons.arena) {
        navButtons.arena.addEventListener('click', () => {
            if (confirm("Bist du bereit zu kämpfen? Du kannst die Werkstatt danach nicht mehr betreten.")) {
                navigateTo('arena');
            }
        });
    }

    const arenaSurrenderBtn = document.getElementById('arena-surrender-btn');
    if (arenaSurrenderBtn) {
        arenaSurrenderBtn.addEventListener('click', () => {
            if (!gameState.battleState.active) return;
            if (confirm("Notausstieg einleiten? Der Kampf wird als Niederlage gewertet, aber deine restlichen Teile nehmen keinen weiteren Schaden mehr.")) {
                endBattle('surrender');
            }
        });
    }

    // Quick Action Buttons (Alles ausrüsten / Alles ablegen)
    const equipAllBtn = document.getElementById('equip-all-btn');
    if (equipAllBtn) {
        equipAllBtn.addEventListener('click', () => {
            const res = equipAll(gameState.player);
            if (res.equippedCount > 0) {
                showToast(`${res.equippedCount} Modul(e) ausgerüstet!`);
            } else {
                showToast("Keine passenden Module im Inventar.");
            }
            renderAll();
        });
    }

    const unequipAllBtn = document.getElementById('unequip-all-btn');
    if (unequipAllBtn) {
        unequipAllBtn.addEventListener('click', () => {
            const res = unequipAll(gameState.player);
            if (res.unequippedCount > 0) {
                showToast(`${res.unequippedCount} Modul(e) abgelegt.`);
            } else {
                showToast("Keine Module ausgerüstet.");
            }
            renderAll();
        });
    }

    // Modal Events
    if (cancelBuyBtn && confirmBuyModal) {
        cancelBuyBtn.addEventListener('click', () => confirmBuyModal.classList.add('hidden'));
    }

    if (battleResultCloseBtn && battleResultModal) {
        battleResultCloseBtn.addEventListener('click', () => {
            battleResultModal.classList.add('hidden');
            navigateTo('workshop');
        });
    }

    const whatsNewBtn = document.getElementById('whats-new-btn');
    if (whatsNewBtn) {
        whatsNewBtn.addEventListener('click', () => openWhatsNewModal());
    }

    const whatsNewModal = document.getElementById('whats-new-modal');
    if (whatsNewModal) {
        whatsNewModal.addEventListener('click', (e) => {
            if (e.target === whatsNewModal) {
                closeWhatsNewModal();
                setLastSeenVersion(CURRENT_VERSION);
            }
        });
    }

    if (saveGameBtn) {
        saveGameBtn.addEventListener('click', saveGame);
    }

    // Spielstand-Abfrage
    if (hasSavedGame()) {
        if (confirm("Ein gespeicherter Spielstand wurde gefunden. Möchtest du ihn laden?")) {
            loadGame();
        } else {
            startNewGame();
        }
    } else {
        startNewGame();
    }

    // "Was gibt's Neues" prüfen und bei neuer Version anzeigen
    if (shouldShowWhatsNew(CURRENT_VERSION)) {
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
