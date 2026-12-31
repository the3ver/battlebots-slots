/**
 * UI Renderer for "Was gibt's Neues" / Changelog Modal
 */
import { CHANGELOG_HISTORY } from '../data/changelog.js';
import { CURRENT_VERSION } from '../config/constants.js';
import { setLastSeenVersion } from '../services/storage.js';
import { openModalDialog, closeModalDialog } from './dialog.js';

export function createHighlightCardHTML(highlight) {
    return `
        <div class="card p-3 bg-gray-900/80 border-cyan-500/20 hover:border-cyan-500/50 transition-colors text-left flex items-start gap-3">
            <div class="text-2xl p-1.5 rounded-lg bg-cyan-950/60 border border-cyan-500/30 flex-shrink-0 flex items-center justify-center w-10 h-10">
                ${highlight.icon}
            </div>
            <div class="flex-1 min-w-0">
                <h4 class="text-xs sm:text-sm font-bold text-cyan-300 mb-0.5">${highlight.title}</h4>
                <p class="text-[11px] sm:text-xs text-gray-300 leading-relaxed font-sans">${highlight.description}</p>
            </div>
        </div>
    `;
}

export function createReleaseEntryHTML(release, isCurrent = false) {
    const badgeHTML = release.badge
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 animate-pulse">${release.badge}</span>`
        : '';

    const highlightsHTML = release.highlights.map(createHighlightCardHTML).join('');

    return `
        <div class="space-y-2.5 ${isCurrent ? 'mb-4' : 'mb-3 pb-3 border-b border-gray-800/80'}">
            <div class="flex flex-wrap items-center justify-between gap-1.5 pb-1 border-b border-gray-800/60">
                <div class="flex items-center space-x-2">
                    <span class="text-sm sm:text-base font-black font-mono text-white">v${release.version}</span>
                    <span class="text-xs sm:text-sm font-bold text-gray-300">— ${release.title}</span>
                </div>
                <div class="flex items-center space-x-2">
                    <span class="text-[10px] font-mono text-gray-500">${release.date}</span>
                    ${badgeHTML}
                </div>
            </div>
            <div class="grid grid-cols-1 gap-2">
                ${highlightsHTML}
            </div>
        </div>
    `;
}

export function renderWhatsNewModal(changelog = CHANGELOG_HISTORY) {
    const modal = document.getElementById('whats-new-modal');
    if (!modal) return;

    const currentRelease = changelog.find(r => r.version === CURRENT_VERSION) || changelog[0];
    const olderReleases = changelog.filter(r => r !== currentRelease);

    const currentReleaseHTML = currentRelease ? createReleaseEntryHTML(currentRelease, true) : '';

    const olderReleasesHTML = olderReleases.length > 0 ? `
        <div class="mt-4 pt-3 border-t border-gray-800">
            <button id="toggle-older-versions-btn" class="w-full text-left flex items-center justify-between text-xs font-bold text-gray-400 hover:text-cyan-400 py-1.5 px-2 rounded hover:bg-gray-800/50 transition-colors">
                <span class="flex items-center space-x-1.5">
                    <span>📜</span>
                    <span>Frühere Updates anzeigen (${olderReleases.map(r => 'v' + r.version).join(', ')})</span>
                </span>
                <span id="toggle-older-icon" class="text-xs transform transition-transform">▼</span>
            </button>
            <div id="older-versions-container" class="hidden mt-3 space-y-4 pl-1">
                ${olderReleases.map(r => createReleaseEntryHTML(r, false)).join('')}
            </div>
        </div>
    ` : '';

    modal.innerHTML = `
        <div class="card app-dialog-panel app-dialog-panel--info p-5 md:p-6 rounded-2xl w-11/12 max-w-xl max-h-[90vh] flex flex-col text-left relative bg-gray-950/95 backdrop-blur-xl" role="dialog" aria-modal="true" aria-labelledby="whats-new-title" tabindex="-1">
            <!-- Header -->
            <div class="flex items-center justify-between pb-3 mb-3 border-b border-gray-800">
                <div class="flex items-center space-x-2.5">
                    <div class="w-3 h-3 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_10px_#22d3ee]"></div>
                    <div>
                        <h3 id="whats-new-title" class="text-base sm:text-lg font-black bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 bg-clip-text text-transparent leading-none">
                            WAS GIBT'S NEUES?
                        </h3>
                        <span class="text-[10px] text-gray-400 font-mono tracking-wider">PATCHNOTES & NEUERUNGEN</span>
                    </div>
                </div>
                <button id="close-whats-new-btn" type="button" class="dialog-btn text-gray-400 hover:text-white p-1 rounded-lg hover:bg-gray-800/60 transition-colors text-sm" aria-label="Schließen">
                    ✕
                </button>
            </div>

            <!-- Scrollable Content -->
            <div class="overflow-y-auto pr-1 flex-1 space-y-2 custom-scrollbar">
                ${currentReleaseHTML}
                ${olderReleasesHTML}
            </div>

            <!-- Footer Action -->
            <div class="mt-4 pt-3 border-t border-gray-800 flex justify-end">
                <button id="confirm-whats-new-btn" type="button" class="btn btn-primary dialog-btn w-full sm:w-auto px-6 text-xs font-bold flex items-center justify-center space-x-2">
                    <span>⚡</span>
                    <span>Verstanden & Weiterspielen</span>
                </button>
            </div>
        </div>
    `;

    // Event Listeners within Modal
    const closeBtn = document.getElementById('close-whats-new-btn');
    const confirmBtn = document.getElementById('confirm-whats-new-btn');
    const toggleOlderBtn = document.getElementById('toggle-older-versions-btn');
    const olderContainer = document.getElementById('older-versions-container');
    const toggleIcon = document.getElementById('toggle-older-icon');

    const handleDismiss = () => {
        closeWhatsNewModal();
        try {
            setLastSeenVersion(CURRENT_VERSION);
        } catch {
            // Ignore storage errors when localStorage is blocked
        }
    };

    if (closeBtn) closeBtn.addEventListener('click', handleDismiss);
    if (confirmBtn) confirmBtn.addEventListener('click', handleDismiss);

    if (toggleOlderBtn && olderContainer) {
        toggleOlderBtn.addEventListener('click', () => {
            const isHidden = olderContainer.classList.contains('hidden');
            olderContainer.classList.toggle('hidden', !isHidden);
            if (toggleIcon) {
                toggleIcon.innerText = isHidden ? '▲' : '▼';
            }
        });
    }
}

export function openWhatsNewModal() {
    renderWhatsNewModal();
    const modal = document.getElementById('whats-new-modal');
    if (modal) {
        const confirmBtn = document.getElementById('confirm-whats-new-btn');
        const handleDismiss = () => {
            closeWhatsNewModal();
            try {
                setLastSeenVersion(CURRENT_VERSION);
            } catch {
                // Ignore storage errors when localStorage is blocked
            }
        };
        openModalDialog(modal, {
            initialFocus: confirmBtn,
            labelledBy: 'whats-new-title',
            onCancel: handleDismiss,
            onConfirm: handleDismiss,
        });
    }
}

export function closeWhatsNewModal() {
    const modal = document.getElementById('whats-new-modal');
    if (modal) {
        closeModalDialog(modal);
    }
}
