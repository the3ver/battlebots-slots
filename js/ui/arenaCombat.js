/**
 * Bedienung und Anzeige eines laufenden Arenakampfs, gemeinsam für den normalen Kampf und
 * den Online-Kampf: Countdown, Aufgeben in zwei Schritten, Zielwahl, Angriff, Dash und die
 * Anzeige je Tick. Wer die Simulation antreibt, bleibt beim Aufrufer.
 *
 * `getBattle()` liefert den laufenden Kampf oder null:
 * { state: { sim, selectedTargetSlot }, ownSide, active, push(action), surrender() }
 */
import { showToast } from './toast.js';
import {
    renderArena,
    updateEnergyBars,
    updatePartUI,
    updateArenaTargetUI,
    updateCooldownsAndButtons,
    applyArenaEvents,
    getArenaScene,
} from './renderArena.js';
import { resolveArenaSides, resolveValidTargetSlot } from './arenaViewModel.js';

const SURRENDER_CONFIRM_MIN_DELAY_MS = 400;

export function createArenaCombat({ audio, getBattle: getOwnBattle, onTakeOver = () => {} }) {
    let takenOver = null; // der Online-Kampf liefert dann den laufenden Kampf
    const getBattle = () => (takenOver ? takenOver() : getOwnBattle());
    let countdownTimerId = null;
    let surrenderConfirmTimerId = null;
    let surrenderArmed = false;
    let surrenderArmedAt = 0;

    function resetSurrender() {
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

    function cancelCountdown() {
        if (countdownTimerId) {
            clearTimeout(countdownTimerId);
            countdownTimerId = null;
        }
        const overlay = document.getElementById('arena-countdown-overlay');
        if (overlay) overlay.classList.add('hidden');
    }

    function runCountdown(onComplete) {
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
            audio.play(step === steps[steps.length - 1] ? 'countdown_go' : 'countdown');
        };

        const nextStep = () => {
            if (currentStep < steps.length) {
                setStep(steps[currentStep]);
                currentStep++;
                const delay = currentStep === steps.length ? 700 : 1000;
                countdownTimerId = setTimeout(nextStep, delay);
            } else {
                overlay.style.opacity = '0';
                countdownTimerId = setTimeout(() => {
                    overlay.classList.add('hidden');
                    if (onComplete) onComplete();
                }, 300);
            }
        };

        nextStep();
    }

    /** Anzeige nach einem Tick: Treffer, Blitzen und Ton. */
    function playEvents(events, sim, ownSide) {
        const animations = applyArenaEvents(events, sim, {
            ownSide,
            onRevive: () => {
                showToast('🩸 Set-Bonus aktiviert: Rumpf-Wiederbelebung (+30% HP)!');
            },
        });
        audio.playBattle(animations, sim);
    }

    /** Energie, Teile, Zielmarke und Knöpfe auf den Stand der Simulation bringen. */
    function refresh(state, ownSide) {
        const { enemySide } = resolveArenaSides(ownSide);
        updateEnergyBars(state.sim, { ownSide });
        Object.values(state.sim.sides.a.parts || {}).forEach(updatePartUI);
        Object.values(state.sim.sides.b.parts || {}).forEach(updatePartUI);
        state.selectedTargetSlot = resolveValidTargetSlot(state.sim, enemySide, state.selectedTargetSlot);
        updateArenaTargetUI(state, { ownSide });
        updateCooldownsAndButtons(state, { ownSide });
    }

    function toggleTarget(slot) {
        const battle = getBattle();
        if (!battle?.state?.sim) return null;
        const { state, ownSide } = battle;
        const valid = resolveValidTargetSlot(state.sim, resolveArenaSides(ownSide).enemySide, slot);
        if (!valid) return state.selectedTargetSlot ?? null;

        state.selectedTargetSlot = state.selectedTargetSlot === valid ? null : valid;
        updateArenaTargetUI(state, { ownSide });
        updateCooldownsAndButtons(state, { ownSide });
        return state.selectedTargetSlot;
    }

    function attack(slot) {
        const battle = getBattle();
        if (!battle?.active || !battle.state?.sim) return;
        const { state, ownSide } = battle;
        const validTarget = resolveValidTargetSlot(state.sim, resolveArenaSides(ownSide).enemySide, state.selectedTargetSlot);
        const action = { type: 'attack', slot };
        if (validTarget) {
            action.targetSlot = validTarget;
        }
        battle.push(action);
    }

    function dash() {
        const battle = getBattle();
        if (!battle?.active || !battle.state?.sim) return;
        battle.push({ type: 'dash' });
    }

    function handleClick(event) {
        const battle = getBattle();
        if (!battle) return;

        const attackBtn = event.target.closest('button[data-action="player-attack"]');
        if (attackBtn && !attackBtn.disabled && attackBtn.dataset.slot) {
            attack(attackBtn.dataset.slot);
            return;
        }

        const dashBtn = event.target.closest('button[data-action="player-dash"]');
        if (dashBtn && !dashBtn.disabled) {
            dash();
            return;
        }

        const opponentPartRow = event.target.closest('#opponent-robot-parts .arena-part-row[data-slot]');
        if (opponentPartRow && opponentPartRow.dataset.slot) {
            toggleTarget(opponentPartRow.dataset.slot);
            return;
        }

        if (event.target.closest('#arena-stage')) {
            const hit = getArenaScene()?.pickPartAtClientPoint(event.clientX, event.clientY);
            if (hit?.slot && hit.side === resolveArenaSides(battle.ownSide).enemySide) {
                toggleTarget(hit.slot);
            }
        }
    }

    /** Einmal beim Start: Klicks in der Arena und der Aufgeben-Knopf. */
    function bind() {
        document.addEventListener('click', handleClick);

        const surrenderBtn = document.getElementById('arena-surrender-btn');
        if (!surrenderBtn) return;
        surrenderBtn.dataset.confirmArmed = 'false';
        surrenderBtn.addEventListener('click', () => {
            if (!getBattle()?.active) return;
            if (!surrenderArmed) {
                surrenderArmed = true;
                surrenderArmedAt = Date.now();
                surrenderBtn.dataset.confirmArmed = 'true';
                surrenderBtn.classList.add('is-armed');
                surrenderBtn.textContent = '⚠️ Wirklich aufgeben?';
                if (surrenderConfirmTimerId) clearTimeout(surrenderConfirmTimerId);
                surrenderConfirmTimerId = setTimeout(resetSurrender, 3500);
                return;
            }
            if (Date.now() - surrenderArmedAt < SURRENDER_CONFIRM_MIN_DELAY_MS) {
                return;
            }
            resetSurrender();
            getBattle()?.surrender();
        });
    }

    return {
        bind,
        takeOver(getOtherBattle) {
            takenOver = getOtherBattle;
            onTakeOver();
        },
        isTakenOver: () => takenOver !== null,
        runCountdown,
        cancelCountdown,
        resetSurrender,
        render: (state, ownSide) => renderArena(state, null, null, { ownSide }),
        playEvents,
        refresh,
        toggleTarget,
        attack,
        dash,
    };
}
