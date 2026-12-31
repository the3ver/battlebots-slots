/**
 * Emergency loaner banner, shared by the arena ladder and the workshop.
 */
export function emergencyBannerHtml(status, { bannerId, buttonId }) {
    if (!status.isDeadEnd) return '';
    const cause = status.marketLacksWeapon
        ? 'Der Schwarzmarkt führt gerade keine Waffe, die du bezahlen kannst. Nach dem nächsten Kampf gibt es neue Ware.'
        : 'Dein Bot ist nicht kampfbereit, und auch durch Verkaufen reicht dein Geld für keine Waffe aus dem aktuellen Angebot.';
    return `
        <div id="${bannerId}" class="card p-3 border-amber-400/60 bg-amber-950/35 mb-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="text-left min-w-0">
                    <div class="text-xs font-black text-amber-300">🛠️ Keine Sackgasse — Kostenlose Notfall-Hilfe</div>
                    <p class="text-[11px] text-gray-200 mt-0.5">${cause} Du bekommst eine kostenlose Leihwaffe (nicht verkäuflich).</p>
                </div>
                <button id="${buttonId}" type="button" class="btn btn-primary text-xs min-h-[44px] px-4 shrink-0">
                    🔧 Notfall-Hilfe (0 C)
                </button>
            </div>
        </div>
    `;
}
