/**
 * Online-Kampf in der Oberfläche: Bereit-Knopf im Warteraum, Arena mit der gemeinsamen
 * Bedienung aus arenaCombat.js, Warte-Anzeigen und Ergebnis mit Revanche.
 * Den Ablauf führt js/net/onlineMatch.js, der Spielstand wird nirgends angefasst.
 */
import { createOnlineMatch } from '../net/onlineMatch.js';
import { unmountArena } from './renderArena.js';
import { describeBattleResult } from './resultText.js';
import { openModalDialog, closeModalDialog } from './dialog.js';

const byId = (id) => document.getElementById(id);

const WAIT_TEXTS = {
    reconnect: ['Verbindung unterbrochen', (s) => `Warte auf den Gegner: noch ${s} s, dann Ende ohne Wertung.`],
    'peer-paused': ['Gegner pausiert', (s) => `App im Hintergrund oder Handy gesperrt. Noch ${s} s.`],
};

export function createOnlineBattleView({ session, combat, audio }) {
    let shown = false;

    const match = createOnlineMatch({
        session,
        onStart: startFight,
        onTick(events, battle) {
            combat.playEvents(events, battle.sim, battle.ownSide);
            combat.refresh(battle, battle.ownSide);
            markQueued();
        },
        onEnd: endFight,
        onChange: update,
    });

    function currentBattle() {
        const { battle, phase } = match;
        if (!battle || phase === 'lobby') return null;
        return {
            state: battle,
            ownSide: battle.ownSide,
            active: phase === 'fight' && !battle.sim.ended,
            push(action) {
                match.press(action);
                markQueued();
            },
            surrender: () => match.surrender(),
        };
    }

    /** Gedrückte Knöpfe sofort kennzeichnen, der Tick dazu läuft erst etwas später. */
    function markQueued() {
        const pending = match.battle?.lockstep.pendingActions() ?? [];
        const queued = new Set(pending.map((a) => (a.type === 'dash' ? 'Beine' : a.slot)));
        document.querySelectorAll('#arena-controls button[data-slot]').forEach((button) => {
            const isQueued = queued.has(button.dataset.slot) && !button.disabled;
            button.classList.toggle('is-queued', isQueued);
            const status = button.querySelector('.arena-btn-status');
            if (isQueued && status) status.textContent = 'Befehl läuft';
        });
    }

    function showArena(show) {
        if (shown === show) return;
        shown = show;
        byId('online-view')?.classList.toggle('active-view', !show);
        byId('arena-view')?.classList.toggle('active-view', show);
        byId('arena-ladder-panel')?.classList.toggle('hidden', show);
        byId('arena-combat-panel')?.classList.toggle('hidden', !show);
        if (!show) {
            combat.cancelCountdown();
            combat.resetSurrender();
            unmountArena();
        }
        combat.takeOver(show ? currentBattle : null);
    }

    function startFight(battle) {
        closeResult();
        showArena(true);
        byId('arena-combat-badge').textContent = 'Online-Kampf';
        byId('arena-opponent-title').textContent = '⚔️ Gegner';
        combat.resetSurrender();
        combat.render(battle, battle.ownSide);
        combat.runCountdown(() => match.countdownDone());
    }

    function endFight(outcome) {
        combat.cancelCountdown();
        combat.resetSurrender();
        // Selbst verlassen: kein Ergebnisfenster, direkt zurück in den Warteraum.
        if (session.getState().status === 'idle') {
            exit();
            return;
        }
        const title = byId('online-result-title');
        const reason = byId('online-result-reason');
        if (outcome.result) {
            combat.refresh(match.battle, match.battle.ownSide);
            audio.playResult(outcome.result);
            const text = describeBattleResult(outcome.result, match.battle.sim);
            const won = outcome.result.startsWith('win');
            let heading = text.title;
            if (outcome.surrendered && outcome.result !== 'draw') {
                heading = won ? '🏆 Sieg – Gegner hat aufgegeben' : '🏳️ Aufgegeben – Niederlage';
            }
            title.textContent = heading;
            title.className = `text-xl md:text-2xl font-black mb-3 ${text.toneClass}`;
            reason.textContent = 'Freundschaftskampf: kein Schaden, keine Credits.';
        } else {
            title.textContent = 'Ende ohne Wertung';
            title.className = 'text-xl md:text-2xl font-black mb-3 text-amber-400';
            reason.textContent = outcome.message;
        }
        openModalDialog(byId('online-result-modal'), {
            initialFocus: byId('online-exit-btn'),
            labelledBy: 'online-result-title',
            describedBy: 'online-result-reason',
        });
        update();
    }

    function closeResult() {
        const modal = byId('online-result-modal');
        if (modal && !modal.classList.contains('hidden')) closeModalDialog(modal);
    }

    function updateResult(info) {
        const rematch = byId('online-rematch-btn');
        if (!rematch) return;
        rematch.disabled = !info.canReady;
        rematch.textContent = info.ready ? 'Warte auf Gegner…' : 'Revanche';
        let status = '';
        if (!info.connected) status = session.getState().error || 'Verbindung beendet.';
        else if (info.peerReady) status = 'Gegner will eine Revanche.';
        byId('online-result-status').textContent = status;
    }

    function updateReady(info) {
        const row = byId('online-ready-row');
        if (!row) return;
        row.classList.toggle('hidden', !info.connected);
        const button = byId('online-ready-btn');
        button.disabled = !info.canReady;
        button.textContent = info.ready ? '✔ Bereit' : 'Bereit';
        let status = 'Beide drücken „Bereit“, dann beginnt der Kampf.';
        if (info.missingWeapon) status = 'Beide Bots brauchen mindestens eine Waffe.';
        else if (info.ready) status = 'Warte auf den Gegner…';
        else if (info.peerReady) status = 'Gegner ist bereit.';
        byId('online-ready-status').textContent = status;
    }

    function updateWait(info) {
        const overlay = byId('arena-net-overlay');
        const pill = byId('arena-net-pill');
        if (!overlay || !pill) return;
        const wait = shown ? info.wait : null;
        const texts = wait && WAIT_TEXTS[wait.kind];
        overlay.classList.toggle('hidden', !texts);
        overlay.dataset.kind = texts ? wait.kind : '';
        if (texts) {
            byId('arena-net-title').textContent = texts[0];
            byId('arena-net-text').textContent = texts[1](wait.seconds);
        }
        let note = '';
        if (shown && info.surrenderPending) note = '🏳️ Aufgabe wird übertragen…';
        else if (wait?.kind === 'net') note = '⏳ Warte auf den Gegner…';
        pill.textContent = note;
        pill.classList.toggle('hidden', !note);
    }

    function update() {
        const info = match.getInfo();
        updateReady(info);
        updateResult(info);
        updateWait(info);
    }

    function exit() {
        closeResult();
        showArena(false);
        update();
    }

    function leaveRoom() {
        exit();
        session.leave();
    }

    const onVisibility = () => match.visibilityChanged();
    const bindings = [
        ['online-ready-btn', () => match.ready()],
        ['online-rematch-btn', () => match.ready()],
        ['online-exit-btn', leaveRoom],
        ['arena-net-leave-btn', leaveRoom],
    ];
    bindings.forEach(([id, handler]) => byId(id)?.addEventListener('click', handler));
    document.addEventListener('visibilitychange', onVisibility);

    return {
        update,
        dispose() {
            exit();
            match.dispose();
            bindings.forEach(([id, handler]) => byId(id)?.removeEventListener('click', handler));
            document.removeEventListener('visibilitychange', onVisibility);
        },
    };
}
