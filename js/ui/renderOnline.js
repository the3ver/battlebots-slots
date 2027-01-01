/**
 * Online-Verbindungs-UI (Aufgabe 10).
 * Zeigt Raumcode-Erstellung/-Beitritt, Verbindungsstatus inkl. 15s-Abbruch-Countdown
 * sowie beide Bots mit Teilen und Gesamtwert (getRobotPower).
 * Alle dynamischen und empfangenen Texte werden ausschließlich über textContent gesetzt.
 */

import { RARITY_CONFIG } from '../config/rarity.js';
import { BASE_TORSO_NOTE, withBaseTorso } from '../data/baseTorso.js';
import { getRobotPower } from '../services/battleEngine.js';
import { ROBOT_SLOTS, createLocalOnlineBotCopy } from '../net/botPayload.js';
import { createOnlineSession, loadStoredOnlineSession } from '../net/onlineSession.js';
import { resolveInjectedTestTransport } from '../net/testTransport.js';
import { showToast } from './toast.js';
import { createOnlineBattleView } from './onlineBattle.js';

let session = null;
let unsubscribe = null;
let currentGetPlayer = null;
let skeletonBuilt = false;
let battleView = null;

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
}

function formatPartStats(part) {
    if (!part || !part.stats) return '';
    const bits = [];
    if (part.stats.hp) bits.push(`HP ${part.stats.hp}`);
    if (part.stats.damage) bits.push(`DMG ${part.stats.damage}`);
    if (part.stats.cooldown) bits.push(`${(part.stats.cooldown / 1000).toFixed(1)}s`);
    if (part.stats.dodge) bits.push(`Ausw. ${Math.round(part.stats.dodge * 100)}%`);
    if (part.stats.energyGen) bits.push(`+${part.stats.energyGen} E/s`);
    if (part.stats.maxEnergy) bits.push(`Max ${part.stats.maxEnergy} E`);
    return bits.join(' · ');
}

function renderBotCard(container, { title, powerId, bot, emptyText, accentClass, subtitle }) {
    container.textContent = '';

    const header = el('div', 'flex flex-wrap items-center justify-between gap-2 mb-2 pb-2 border-b border-gray-800');
    const titleEl = el('h3', `text-sm md:text-base font-bold ${accentClass}`, title);
    header.appendChild(titleEl);

    const powerBadge = el(
        'span',
        'text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-gray-900 border border-gray-700 text-yellow-400',
        bot ? `Wert: ${getRobotPower(bot)} C` : 'Wert: —'
    );
    powerBadge.id = powerId;
    header.appendChild(powerBadge);
    container.appendChild(header);

    if (subtitle) {
        container.appendChild(el('p', 'text-[11px] text-gray-400 font-mono mb-3', subtitle));
    }

    if (!bot) {
        const placeholder = el('div', 'py-8 text-center text-xs text-gray-500 font-mono', emptyText);
        container.appendChild(placeholder);
        return;
    }

    const list = el('div', 'space-y-2');
    const fighting = withBaseTorso(bot);
    for (const slot of ROBOT_SLOTS) {
        const part = fighting[slot];
        const row = el(
            'div',
            'online-slot-row flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-gray-900/80 border border-gray-800'
        );
        row.dataset.slot = slot;

        const left = el('div', 'flex flex-col min-w-0');
        const slotRow = el('div', 'flex items-center gap-2');
        slotRow.appendChild(el('span', 'text-[10px] uppercase tracking-wider font-mono text-gray-400', slot));

        if (part) {
            const rarityConf = RARITY_CONFIG[part.rarity] || { name: 'Standard', color: 'text-gray-300' };
            slotRow.appendChild(el('span', `text-[10px] font-mono ${rarityConf.color}`, rarityConf.name));
            left.appendChild(slotRow);
            left.appendChild(el('span', `text-sm font-bold ${rarityConf.color} truncate`, part.name));
        } else {
            left.appendChild(slotRow);
            left.appendChild(el('span', 'text-xs text-gray-500 italic', 'Leer'));
        }
        row.appendChild(left);

        const right = el('div', 'text-right font-mono text-[11px] text-gray-300');
        if (part) {
            right.appendChild(el('div', 'text-yellow-400 font-bold', part.baseTorso ? BASE_TORSO_NOTE : `${part.cost} C`));
            const statsText = formatPartStats(part);
            if (statsText) {
                right.appendChild(el('div', 'text-[10px] text-gray-400', statsText));
            }
        }
        row.appendChild(right);

        list.appendChild(row);
    }

    container.appendChild(list);
}

function getStatusText(state) {
    if (state.error) return state.error;
    switch (state.status) {
        case 'idle':
            return 'Erstelle einen Raum oder gib einen Raumcode ein.';
        case 'connecting':
            return 'Verbindung wird vorbereitet…';
        case 'waiting':
            return state.role === 'host'
                ? 'Raum geöffnet – teile den Code und warte auf deinen Gegner.'
                : `Suche Raum ${state.roomCode}…`;
        case 'connected':
            if (!state.protocolOk) return 'Verbunden – prüfe Protokollversion…';
            if (!state.remoteBot) return 'Verbunden – tausche Bot-Daten aus…';
            return 'Verbunden – beide Bots bereit.';
        case 'reconnecting':
            return `Verbindung unterbrochen – warte auf Wiederkehr (${state.reconnectSecondsLeft} s)`;
        case 'ended':
            return state.error || 'Verbindung beendet.';
        default:
            return '';
    }
}

async function copyRoomCode(code) {
    if (!code) return;
    try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(code);
        } else {
            const ta = document.createElement('textarea');
            ta.value = code;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
        }
        showToast(`Raumcode ${code} kopiert!`);
    } catch {
        showToast('Raumcode konnte nicht kopiert werden.');
    }
}

function buildViewSkeleton(root) {
    root.textContent = '';

    // Sektor-Header
    const header = el('div', 'flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b border-gray-800/80');
    const titleGroup = el('div', 'flex items-center space-x-2');
    titleGroup.appendChild(el('span', 'section-badge !mb-0 text-[10px]', 'Sektor // Online'));
    titleGroup.appendChild(el('h2', 'text-base md:text-lg font-bold text-white', 'Online-Verbindung'));
    header.appendChild(titleGroup);

    const turnBadge = el('span', 'text-[11px] font-mono text-gray-400', '');
    turnBadge.id = 'online-turn-status';
    header.appendChild(turnBadge);
    root.appendChild(header);

    // Steuerungs-Karte
    const controlCard = el('div', 'card p-4 mb-4');
    controlCard.id = 'online-control-card';

    // Lobby-Aktionen (idle / ended)
    const lobbyRow = el('div', 'flex flex-col sm:flex-row items-stretch sm:items-center gap-3');
    lobbyRow.id = 'online-lobby-controls';

    const createBtn = el('button', 'btn btn-primary py-2 px-4 text-xs', 'Raum erstellen');
    createBtn.id = 'online-create-btn';
    createBtn.type = 'button';
    lobbyRow.appendChild(createBtn);

    const joinForm = el('div', 'flex flex-1 items-center gap-2');
    const codeInput = document.createElement('input');
    codeInput.id = 'online-code-input';
    codeInput.type = 'text';
    codeInput.maxLength = 8;
    codeInput.autocomplete = 'off';
    codeInput.spellcheck = false;
    codeInput.placeholder = 'RAUMCODE (6 ZEICHEN)';
    codeInput.setAttribute('aria-label', 'Raumcode eingeben');
    codeInput.className = 'online-code-input flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-xs font-mono uppercase tracking-widest text-white focus:outline-none focus:border-cyan-400';

    const joinBtn = el('button', 'btn btn-secondary py-2 px-4 text-xs', 'Beitreten');
    joinBtn.id = 'online-join-btn';
    joinBtn.type = 'button';

    joinForm.append(codeInput, joinBtn);
    lobbyRow.appendChild(joinForm);
    controlCard.appendChild(lobbyRow);

    // Aktiver Raum (connecting / waiting / connected / reconnecting)
    const activeRow = el('div', 'hidden flex flex-wrap items-center justify-between gap-3');
    activeRow.id = 'online-active-controls';

    const codeGroup = el('div', 'flex flex-wrap items-center gap-2');
    codeGroup.appendChild(el('span', 'text-xs text-gray-400 font-mono', 'Raumcode:'));
    const codeDisplay = el('span', 'text-base md:text-lg font-black font-mono tracking-widest text-cyan-400 bg-gray-900 px-3 py-1 rounded-lg border border-cyan-500/40', '------');
    codeDisplay.id = 'online-room-code';
    codeGroup.appendChild(codeDisplay);

    const copyBtn = el('button', 'btn btn-secondary py-1.5 px-3 text-xs', 'Code kopieren');
    copyBtn.id = 'online-copy-code-btn';
    copyBtn.type = 'button';
    codeGroup.appendChild(copyBtn);
    activeRow.appendChild(codeGroup);

    const leaveBtn = el('button', 'btn btn-secondary py-1.5 px-3 text-xs text-red-400 border-red-500/40 hover:!border-red-400', 'Raum verlassen');
    leaveBtn.id = 'online-leave-btn';
    leaveBtn.type = 'button';
    activeRow.appendChild(leaveBtn);

    controlCard.appendChild(activeRow);

    // Bereit für den Kampf (sichtbar, sobald verbunden)
    const readyRow = el('div', 'hidden mt-3 flex flex-wrap items-center gap-3');
    readyRow.id = 'online-ready-row';
    const readyBtn = el('button', 'btn btn-danger py-2 px-5 text-sm min-h-[44px]', 'Bereit');
    readyBtn.id = 'online-ready-btn';
    readyBtn.type = 'button';
    const readyStatus = el('span', 'text-xs font-mono text-gray-300', '');
    readyStatus.id = 'online-ready-status';
    readyRow.append(readyBtn, readyStatus);
    controlCard.appendChild(readyRow);

    // Status-Zeile
    const statusBox = el('div', 'mt-3 px-3 py-2 rounded-lg text-xs font-mono border border-gray-800 bg-gray-900/70 text-cyan-300', '');
    statusBox.id = 'online-status';
    statusBox.setAttribute('role', 'status');
    controlCard.appendChild(statusBox);

    root.appendChild(controlCard);

    // Bot-Vergleich (2 Spalten auf Desktop, gestapelt auf Mobile)
    const botsGrid = el('div', 'grid grid-cols-1 md:grid-cols-2 gap-4');
    botsGrid.id = 'online-bots-grid';

    const localCard = el('div', 'card p-4 border-emerald-500/30');
    localCard.id = 'online-local-bot';
    botsGrid.appendChild(localCard);

    const remoteCard = el('div', 'card p-4 border-cyan-500/30');
    remoteCard.id = 'online-remote-bot';
    botsGrid.appendChild(remoteCard);

    root.appendChild(botsGrid);

    // Events
    createBtn.addEventListener('click', () => {
        session?.create();
    });

    const triggerJoin = () => {
        session?.join(codeInput.value);
    };
    joinBtn.addEventListener('click', triggerJoin);
    codeInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') triggerJoin();
    });

    copyBtn.addEventListener('click', () => {
        const current = session?.getState();
        if (current?.roomCode) copyRoomCode(current.roomCode);
    });

    leaveBtn.addEventListener('click', () => {
        session?.leave();
    });
}

function updateUI(state) {
    const root = document.getElementById('online-view');
    if (!root) return;

    const lobbyControls = document.getElementById('online-lobby-controls');
    const activeControls = document.getElementById('online-active-controls');
    const codeDisplay = document.getElementById('online-room-code');
    const statusBox = document.getElementById('online-status');
    const turnBadge = document.getElementById('online-turn-status');
    const localCard = document.getElementById('online-local-bot');
    const remoteCard = document.getElementById('online-remote-bot');

    const isRoomOpen = state.status === 'connecting' || state.status === 'waiting' || state.status === 'connected' || state.status === 'reconnecting';

    if (lobbyControls) lobbyControls.classList.toggle('hidden', isRoomOpen);
    if (activeControls) activeControls.classList.toggle('hidden', !isRoomOpen);
    if (codeDisplay) codeDisplay.textContent = state.roomCode || '------';
    if (turnBadge) turnBadge.textContent = state.turnStatus ? `Transport: ${state.turnStatus}` : '';

    if (statusBox) {
        statusBox.textContent = getStatusText(state);
        const isError = Boolean(state.error) || state.status === 'ended';
        const isWarn = state.status === 'reconnecting';
        statusBox.className = 'mt-3 px-3 py-2 rounded-lg text-xs font-mono border ' + (
            isError
                ? 'border-red-500/50 bg-red-950/40 text-red-300'
                : isWarn
                    ? 'border-amber-500/50 bg-amber-950/40 text-amber-300'
                    : state.status === 'connected' && state.remoteBot
                        ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-300'
                        : 'border-gray-800 bg-gray-900/70 text-cyan-300'
        );
    }

    const player = typeof currentGetPlayer === 'function' ? currentGetPlayer() : null;
    const displayedLocalBot = state.localBot || createLocalOnlineBotCopy(player?.robot);

    if (localCard) {
        renderBotCard(localCard, {
            title: 'Dein Bot',
            powerId: 'online-local-power',
            bot: displayedLocalBot,
            emptyText: 'Keine Teile ausgerüstet.',
            accentClass: 'text-emerald-400',
            subtitle: 'Kopie (voll repariert) – Spielstand bleibt unverändert',
        });
    }

    if (remoteCard) {
        const remoteEmpty = state.status === 'connected'
            ? 'Warte auf Bot-Daten des Gegners…'
            : state.status === 'waiting'
                ? 'Warte auf Verbindung des Gegners…'
                : 'Noch kein Gegner verbunden.';
        renderBotCard(remoteCard, {
            title: 'Gegner-Bot',
            powerId: 'online-remote-power',
            bot: state.remoteBot,
            emptyText: remoteEmpty,
            accentClass: 'text-cyan-400',
            subtitle: state.remoteBot ? 'Voll reparierte Kopie aus deiner Teileliste' : 'Wird nach dem Verbinden angezeigt',
        });
    }
}

export function renderOnline(getPlayer, { combat, audio }) {
    currentGetPlayer = getPlayer;
    const root = document.getElementById('online-view');
    if (!root) return;

    if (!skeletonBuilt) {
        buildViewSkeleton(root);
        skeletonBuilt = true;
    }

    if (!session) {
        const testTransport = resolveInjectedTestTransport();
        session = createOnlineSession({
            transport: testTransport,
            getLocalRobot: () => (typeof currentGetPlayer === 'function' ? currentGetPlayer()?.robot : null),
        });
        unsubscribe = session.onChange(updateUI);
        battleView = createOnlineBattleView({ session, combat, audio });

        const stored = loadStoredOnlineSession();
        const codeInput = document.getElementById('online-code-input');
        if (stored && codeInput && !codeInput.value) {
            codeInput.value = stored.roomCode;
        }
    }

    updateUI(session.getState());
    battleView.update();
}

export function leaveOnlineIfActive() {
    if (session) {
        session.leave();
    }
    if (battleView) {
        battleView.dispose();
        battleView = null;
    }
    if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
    }
    session = null;
}

export function getOnlineSession() {
    return session;
}
