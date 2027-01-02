/**
 * Arena Ladder, Boss Preview, Battle Result Progress & Championship UI Renderer.
 */
import { ALL_PARTS } from '../data/parts.js';
import { ARENAS, TOTAL_ARENAS, getArenaById, getBossPartsSummary } from '../data/arenas.js';
import { getArenaTheme } from '../data/arenaThemes.js';
import { RARITY_CONFIG } from '../config/rarity.js';
import { getRobotPower } from '../services/battleEngine.js';
import {
    normalizeProgression,
    getArenaWins,
    isArenaUnlocked,
    isBossUnlocked,
    isBossDefeated,
    isRobotBattleReady,
    checkDeadEndStatus,
} from '../services/progression.js';
import { emergencyBannerHtml } from './emergencyBanner.js';

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getPowerAssessment(playerPower, recommendedPower, battleReady) {
    if (playerPower <= 0) {
        return { label: 'Kein Bot ausgerüstet', toneClass: 'text-red-400 border-red-500/40 bg-red-950/50' };
    }
    if (!battleReady) {
        return { label: 'Nicht kampfbereit', toneClass: 'text-red-400 border-red-500/40 bg-red-950/50' };
    }
    const ratio = playerPower / Math.max(1, recommendedPower);
    if (ratio < 0.75) {
        return { label: 'Unterlegen', toneClass: 'text-red-400 border-red-500/40 bg-red-950/50' };
    }
    if (ratio <= 1.2) {
        return { label: 'Passend', toneClass: 'text-emerald-300 border-emerald-500/40 bg-emerald-950/50' };
    }
    return { label: 'Stark überlegen', toneClass: 'text-cyan-300 border-cyan-500/40 bg-cyan-950/50' };
}

function renderArenaStepCard(arena, prog, isSelected) {
    const unlocked = isArenaUnlocked(prog, arena.id);
    const wins = getArenaWins(prog, arena.id);
    const bossOpen = isBossUnlocked(prog, arena.id);
    const bossDone = isBossDefeated(prog, arena.id);
    const progressPct = Math.min(100, Math.round((Math.min(wins, arena.winsRequired) / arena.winsRequired) * 100));

    let statusBadge = '';
    if (!unlocked) {
        statusBadge = '<span class="ladder-status-badge ladder-status-badge--locked">🔒 Gesperrt</span>';
    } else if (bossDone) {
        statusBadge = '<span class="ladder-status-badge ladder-status-badge--cleared">✅ Besiegt</span>';
    } else if (bossOpen) {
        statusBadge = '<span class="ladder-status-badge ladder-status-badge--boss">💀 Boss bereit</span>';
    } else {
        statusBadge = `<span class="ladder-status-badge ladder-status-badge--active">${wins}/${arena.winsRequired} Siege</span>`;
    }

    const selectedClass = isSelected ? 'is-selected' : '';
    const lockedClass = unlocked ? '' : 'is-locked';
    const theme = getArenaTheme(arena.id);
    const ladderVars = `--ladder-bg: ${theme.ladder.bg}; --ladder-border: ${theme.ladder.border}; --ladder-selected-bg: ${theme.ladder.selectedBg}; --ladder-selected-border: ${theme.ladder.selectedBorder}; --ladder-accent: ${theme.ladder.accent};`;

    return `
        <button
            type="button"
            class="ladder-arena-btn ${selectedClass} ${lockedClass}"
            data-action="select-arena"
            data-arena-id="${arena.id}"
            data-arena-theme="${escapeHtml(theme.key)}"
            style="${ladderVars}"
            ${unlocked ? '' : 'disabled'}
            aria-pressed="${isSelected ? 'true' : 'false'}"
        >
            <div class="flex items-center justify-between gap-2 w-full">
                <div class="flex items-center gap-2 min-w-0 text-left">
                    <span class="text-base leading-none shrink-0" aria-hidden="true">${escapeHtml(arena.icon)}</span>
                    <div class="min-w-0">
                        <div class="text-xs font-bold text-white truncate">Arena ${arena.id}: ${escapeHtml(arena.name)}</div>
                        <div class="text-[10px] ladder-arena-subtitle font-mono truncate">${escapeHtml(arena.theme)} · ~${arena.recommendedPower} C</div>
                    </div>
                </div>
                <div class="shrink-0">${statusBadge}</div>
            </div>
            ${unlocked ? `
                <div class="w-full h-1.5 rounded-full bg-gray-800 overflow-hidden mt-1.5">
                    <div class="h-full rounded-full ${bossDone ? 'bg-emerald-400' : (bossOpen ? 'bg-amber-400' : 'bg-cyan-400')}" style="width: ${bossDone ? 100 : progressPct}%"></div>
                </div>
            ` : ''}
        </button>
    `;
}

function renderBossPartsList(boss, allParts = ALL_PARTS) {
    const entries = getBossPartsSummary(boss, allParts);
    return entries.map(({ slot, part }) => {
        if (!part) {
            return `
                <div class="ladder-boss-part ladder-boss-part--empty">
                    <span class="text-[10px] font-mono text-gray-500">${escapeHtml(slot)}</span>
                    <span class="text-[11px] text-gray-500 italic">Leer</span>
                </div>
            `;
        }
        const rarityConf = RARITY_CONFIG[part.rarity] || { color: 'text-gray-200' };
        const metaTag = part.category
            ? `${part.category}`
            : (part.special?.text ? 'Spezial' : `${part.stats?.hp ?? 0} HP`);
        const specialLine = part.special?.text
            ? `<div class="text-[10px] text-purple-300 leading-tight mt-0.5">${escapeHtml(part.special.text)}</div>`
            : '';

        return `
            <div class="ladder-boss-part">
                <div class="flex items-center justify-between gap-1.5">
                    <span class="text-[10px] font-mono text-gray-400 shrink-0">${escapeHtml(slot)}</span>
                    <span class="text-[11px] font-bold ${rarityConf.color} truncate">${escapeHtml(part.name)}</span>
                    <span class="text-[10px] font-mono text-cyan-300 shrink-0">${escapeHtml(metaTag)}</span>
                </div>
                ${specialLine}
            </div>
        `;
    }).join('');
}

export function renderArenaLadder(player, marketItems = [], handlers = {}) {
    const container = document.getElementById('arena-ladder-panel');
    if (!container || !player) return;

    const prog = normalizeProgression(player);
    const selectedArena = getArenaById(prog.selectedArenaId) || ARENAS[0];
    const selectedTheme = getArenaTheme(selectedArena.id);
    const detailVars = `--ladder-bg: ${selectedTheme.ladder.bg}; --ladder-border: ${selectedTheme.ladder.selectedBorder}; --ladder-accent: ${selectedTheme.ladder.accent};`;
    const playerPower = getRobotPower(player.robot);
    const battleReady = isRobotBattleReady(player.robot);
    const deadEnd = checkDeadEndStatus(player, marketItems, ALL_PARTS);

    const wins = getArenaWins(prog, selectedArena.id);
    const winsRemaining = Math.max(0, selectedArena.winsRequired - wins);
    const bossOpen = isBossUnlocked(prog, selectedArena.id);
    const bossDone = isBossDefeated(prog, selectedArena.id);
    const powerInfo = getPowerAssessment(playerPower, selectedArena.recommendedPower, battleReady);

    const boss = selectedArena.boss;
    const rewardPart = ALL_PARTS.find((p) => p.id === boss.reward?.partId);
    const rewardSummary = bossDone
        ? '✅ Einmalige Boss-Belohnung bereits erhalten'
        : `🎁 Erst-Sieg: +${boss.reward?.credits || 0} C${rewardPart ? ` & ${rewardPart.name}` : ''}`;

    const isLowerArena = selectedArena.id < prog.highestUnlockedArena;
    const lowerArenaNote = isLowerArena
        ? '<p class="text-[11px] text-amber-300/90 mt-1">Frühere Arena: spielbar, aber höhere Arenen zahlen mehr Credits.</p>'
        : '';

    const emergencyHtml = emergencyBannerHtml(deadEnd, {
        bannerId: 'ladder-emergency-banner',
        buttonId: 'emergency-recovery-btn',
    });

    const championBadgeHtml = prog.completedLadder ? `
        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-400/50">
            👑 Champion (${prog.defeatedBosses.length}/${TOTAL_ARENAS} Bosse)
        </span>
    ` : `
        <span class="text-[11px] font-mono text-gray-400">
            Fortschritt: Arena ${prog.highestUnlockedArena}/${TOTAL_ARENAS} · ${prog.defeatedBosses.length}/${TOTAL_ARENAS} Bosse
        </span>
    `;

    container.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b border-gray-800/80">
            <div class="flex items-center space-x-2">
                <span class="section-badge !mb-0 text-[10px]">Sektor // Arenen-Leiter</span>
                <h2 class="text-base md:text-lg font-bold text-white">Kampf-Leiter</h2>
            </div>
            <div>${championBadgeHtml}</div>
        </div>

        ${emergencyHtml}

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <!-- Linke Spalte: 5 Arenen -->
            <div class="lg:col-span-5 space-y-2" id="ladder-arena-list" aria-label="Arenen-Auswahl">
                ${ARENAS.map((arena) => renderArenaStepCard(arena, prog, arena.id === selectedArena.id)).join('')}
            </div>

            <!-- Rechte Spalte: Gewählte Arena, Stärke-Vergleich, Boss-Vorschau & Kampfstart -->
            <div class="lg:col-span-7 space-y-3" id="ladder-arena-detail">
                <!-- Stärke-Vergleich & Startknöpfe -->
                <div class="card p-3.5 ladder-detail-card" data-arena-theme="${escapeHtml(selectedTheme.key)}" style="${detailVars}">
                    <div class="flex flex-wrap items-start justify-between gap-2 mb-2">
                        <div>
                            <div class="text-xs font-mono ladder-detail-kicker uppercase tracking-wider">Arena ${selectedArena.id} · ${escapeHtml(selectedArena.theme)}</div>
                            <h3 class="text-base font-black text-white">${escapeHtml(selectedArena.icon)} ${escapeHtml(selectedArena.name)}</h3>
                        </div>
                        <span class="px-2 py-1 rounded-lg text-[11px] font-bold font-mono border ${powerInfo.toneClass}">
                            ${escapeHtml(powerInfo.label)}
                        </span>
                    </div>

                    <div class="grid grid-cols-2 gap-2 my-2.5">
                        <div class="bg-gray-900/80 rounded-lg p-2 border border-gray-800">
                            <div class="text-[10px] uppercase tracking-wider text-gray-400 font-mono">Dein Bot</div>
                            <div id="ladder-player-power" class="text-sm font-black text-emerald-400 font-mono">${playerPower} C</div>
                        </div>
                        <div class="bg-gray-900/80 rounded-lg p-2 border border-gray-800">
                            <div class="text-[10px] uppercase tracking-wider text-gray-400 font-mono">Empfohlen</div>
                            <div id="ladder-recommended-power" class="text-sm font-black text-yellow-400 font-mono">${selectedArena.recommendedPower} C</div>
                        </div>
                    </div>

                    <div class="flex items-center justify-between text-xs text-gray-300 mb-1.5">
                        <span>Fortschritt bis zum Boss:</span>
                        <span id="ladder-arena-progress" class="font-mono font-bold ${bossOpen ? 'text-amber-300' : 'text-cyan-300'}">
                            ${bossDone ? 'Boss besiegt ✅' : (bossOpen ? 'Boss freigeschaltet!' : `${wins} / ${selectedArena.winsRequired} Siege`)}
                        </span>
                    </div>
                    ${lowerArenaNote}

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
                        <button
                            id="ladder-start-battle-btn"
                            type="button"
                            class="btn btn-primary min-h-[44px] text-xs font-bold"
                            data-action="start-normal-battle"
                            data-arena-id="${selectedArena.id}"
                        >
                            ⚔️ Kampf in Arena ${selectedArena.id}
                        </button>
                        <button
                            id="ladder-start-boss-btn"
                            type="button"
                            class="btn ${bossOpen ? 'btn-danger' : 'btn-secondary opacity-60'} min-h-[44px] text-xs font-bold"
                            data-action="start-boss-battle"
                            data-arena-id="${selectedArena.id}"
                            ${bossOpen ? '' : 'disabled'}
                        >
                            ${bossOpen
                                ? `💀 Boss: ${escapeHtml(boss.name)}`
                                : `🔒 Boss (noch ${winsRemaining} ${winsRemaining === 1 ? 'Sieg' : 'Siege'})`}
                        </button>
                    </div>
                    ${!battleReady && !deadEnd.isDeadEnd ? `
                        <p class="text-[11px] text-amber-300 mt-2">
                            Hinweis: Zum Kämpfen brauchst du eine intakte Waffe. Repariere oder kaufe eine; reichen die Credits nicht, verkaufe vorher Teile in der Werkstatt.
                        </p>
                    ` : ''}
                </div>

                <!-- Boss-Vorschau -->
                <div class="card p-3.5 border-red-500/35" id="ladder-boss-preview">
                    <div class="flex flex-wrap items-center justify-between gap-1.5 mb-2 pb-1.5 border-b border-gray-800">
                        <div>
                            <span class="text-[10px] font-mono uppercase tracking-wider text-red-400">Arena-Boss</span>
                            <h4 class="text-sm font-black text-white">💀 ${escapeHtml(boss.name)} <span class="text-xs font-normal text-gray-400">— ${escapeHtml(boss.title)}</span></h4>
                        </div>
                        <span class="text-[11px] font-mono px-2 py-0.5 rounded bg-red-950/70 border border-red-500/40 text-red-300">
                            Schwäche: ${escapeHtml((boss.recommendedCategories || []).join(' / '))}
                        </span>
                    </div>

                    <p class="text-xs text-gray-200 mb-2 leading-snug">
                        <strong class="text-amber-300">Eigenart:</strong> ${escapeHtml(boss.trait)}
                    </p>
                    <p class="text-xs text-emerald-300/95 mb-2.5 leading-snug bg-emerald-950/35 border border-emerald-500/25 rounded-lg p-2">
                        <strong>💡 Tipp:</strong> ${escapeHtml(boss.weaknessHint)}
                    </p>

                    <div class="text-[10px] uppercase tracking-wider text-gray-400 font-mono mb-1.5">Boss-Ausrüstung (5 Slots)</div>
                    <div class="space-y-1 mb-2.5" id="ladder-boss-parts">
                        ${renderBossPartsList(boss, ALL_PARTS)}
                    </div>

                    <div class="text-[11px] font-semibold ${bossDone ? 'text-emerald-400' : 'text-yellow-300'} pt-1.5 border-t border-gray-800">
                        ${escapeHtml(rewardSummary)}
                    </div>
                </div>
            </div>
        </div>
    `;

    // Bind button clicks cleanly
    container.querySelectorAll('button[data-action="select-arena"]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const arenaId = Number(btn.dataset.arenaId);
            if (handlers.onSelectArena) handlers.onSelectArena(arenaId);
        });
    });

    const normalBtn = container.querySelector('#ladder-start-battle-btn');
    if (normalBtn && handlers.onStartNormalBattle) {
        normalBtn.addEventListener('click', () => handlers.onStartNormalBattle(selectedArena.id));
    }

    const bossBtn = container.querySelector('#ladder-start-boss-btn');
    if (bossBtn && handlers.onStartBossBattle) {
        bossBtn.addEventListener('click', () => handlers.onStartBossBattle(selectedArena.id));
    }

    const emergencyBtn = container.querySelector('#emergency-recovery-btn');
    if (emergencyBtn && handlers.onEmergencyRecovery) {
        emergencyBtn.addEventListener('click', () => handlers.onEmergencyRecovery());
    }
}

export function renderBattleResultProgress(outcome) {
    const el = document.getElementById('battle-result-progress');
    if (!el) return;

    if (!outcome) {
        el.innerHTML = '';
        el.classList.add('hidden');
        return;
    }

    el.classList.remove('hidden');
    const lines = [];

    if (!outcome.won) {
        lines.push(`<div class="text-gray-300">Arena ${outcome.arenaId} (${escapeHtml(outcome.arenaName)}): Fortschritt bleibt erhalten (${Math.min(outcome.winsAfter, outcome.winsRequired)}/${outcome.winsRequired} Siege).</div>`);
    } else if (!outcome.isBoss) {
        if (outcome.bossNewlyUnlocked) {
            lines.push(`<div class="text-amber-300 font-bold">💀 Boss in Arena ${outcome.arenaId} freigeschaltet! (${outcome.winsAfter}/${outcome.winsRequired} Siege)</div>`);
        } else {
            lines.push(`<div class="text-cyan-300 font-semibold">Arena ${outcome.arenaId}: ${Math.min(outcome.winsAfter, outcome.winsRequired)}/${outcome.winsRequired} Siege bis zum Boss</div>`);
        }
    } else {
        if (outcome.bossDefeatedFirstTime) {
            lines.push(`<div class="text-emerald-300 font-bold">🏆 Boss von Arena ${outcome.arenaId} besiegt!</div>`);
            if (outcome.bossBonusCredits > 0 || outcome.bossBonusPart) {
                const partText = outcome.bossBonusPart ? ` & "${escapeHtml(outcome.bossBonusPart.name)}"` : '';
                lines.push(`<div class="text-yellow-300 font-bold mt-1">🎁 Boss-Belohnung: +${outcome.bossBonusCredits} C${partText}</div>`);
            }
            if (outcome.nextArenaUnlocked) {
                lines.push(`<div class="text-cyan-300 font-bold mt-1">🔓 Arena ${outcome.nextArenaUnlocked.id} (${escapeHtml(outcome.nextArenaUnlocked.name)}) freigeschaltet!</div>`);
            }
            if (outcome.ladderCompletedFirstTime) {
                lines.push(`<div class="text-emerald-300 font-black mt-1">👑 Alle 5 Arenen gemeistert!</div>`);
            }
        } else {
            lines.push(`<div class="text-emerald-300 font-semibold">Boss von Arena ${outcome.arenaId} erneut besiegt!</div>`);
        }
    }

    el.innerHTML = `<div class="p-2.5 rounded-xl bg-gray-900/90 border border-gray-700/80 space-y-0.5">${lines.join('')}</div>`;
}
