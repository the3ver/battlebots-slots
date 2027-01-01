/**
 * Lockstep für den Online-Kampf: Beide Seiten rechnen dieselbe Simulation (Gastgeber = 'a')
 * und tauschen nur Eingaben je Tick. Ein Tick läuft erst, wenn beide Eingaben da sind.
 * Vom Gegner wird nie Kampfzustand übernommen, nur Prüfsummen zum Vergleich.
 *
 * Ein Tick-Rahmen ist eine Zahl: Dash, Angriff links, Angriff rechts (je mit Ziel), Aufgeben.
 * Damit ist jede Zahl im Bereich gültig und alles andere abzulehnen.
 */
import { step, ROBOT_SLOTS } from '../services/battleSim.js';

export const INPUT_DELAY_TICKS = 4; // 200 ms
export const CHECKSUM_INTERVAL_TICKS = 20; // 1 s
export const MAX_FRAMES_PER_MESSAGE = 64;
const SUM_HISTORY_TICKS = 10 * CHECKSUM_INTERVAL_TICKS;
const ARM_STATES = 2 + ROBOT_SLOTS.length; // 0: kein Angriff, 1: ohne Ziel, 2..: Zielslot
const DASH_AND_ARMS = 2 * ARM_STATES * ARM_STATES;
export const FRAME_LIMIT = 2 * DASH_AND_ARMS;

export function encodeFrame(actions) {
    let dash = 0;
    let surrender = 0;
    const arms = { 'L-Arm': 0, 'R-Arm': 0 };
    for (const action of actions) {
        if (action.type === 'dash') dash = 1;
        else if (action.type === 'surrender') surrender = 1;
        else if (action.type === 'attack' && Object.hasOwn(arms, action.slot)) {
            // Mehrere Drücke vor demselben Tick: Das zuletzt gewählte Ziel gilt.
            arms[action.slot] = 2 + ROBOT_SLOTS.indexOf(action.targetSlot); // ohne Ziel: 1
        }
    }
    return dash + 2 * (arms['L-Arm'] + ARM_STATES * arms['R-Arm']) + DASH_AND_ARMS * surrender;
}

export function decodeFrame(frame) {
    const surrender = frame >= DASH_AND_ARMS;
    const rest = frame % DASH_AND_ARMS;
    const actions = rest % 2 ? [{ type: 'dash' }] : [];
    const both = Math.floor(rest / 2);
    [['L-Arm', both % ARM_STATES], ['R-Arm', Math.floor(both / ARM_STATES)]].forEach(([slot, value]) => {
        if (value === 0) return;
        actions.push({ type: 'attack', slot, ...(value > 1 ? { targetSlot: ROBOT_SLOTS[value - 2] } : {}) });
    });
    return { actions, surrender };
}

export const isValidFrame = (frame) => Number.isInteger(frame) && frame >= 0 && frame < FRAME_LIMIT;

/** FNV-1a über den ganzen Kampfzustand. Die Simulation baut ihn auf beiden Seiten gleich auf. */
export function checksumState(state) {
    const text = JSON.stringify(state);
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
        h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    }
    return h >>> 0;
}

export function createLockstep({ sim, ownSide }) {
    const delay = INPUT_DELAY_TICKS;
    const peerSide = ownSide === 'a' ? 'b' : 'a';
    const own = new Map();
    const remote = new Map();
    for (let t = 1; t <= delay; t++) {
        own.set(t, 0);
        remote.set(t, 0);
    }
    const ownSums = new Map();
    const remoteSums = new Map();
    let queued = [];
    let ownLast = delay;
    let remoteContiguous = delay;
    let peerAck = delay;
    let remoteFinal = null;
    let finalSum = null;
    let desync = false;

    const isSumTick = (tick) => Number.isInteger(tick) && tick > 0 && tick % CHECKSUM_INTERVAL_TICKS === 0;

    function compare(tick) {
        if (ownSums.has(tick) && remoteSums.has(tick)) {
            if (ownSums.get(tick) !== remoteSums.get(tick)) desync = true;
            remoteSums.delete(tick);
        }
    }

    function checkFinal() {
        if (!remoteFinal) return;
        if (sim.ended) {
            if (remoteFinal.tick !== sim.tick || remoteFinal.sum !== finalSum) desync = true;
        } else if (sim.tick >= remoteFinal.tick) {
            desync = true;
        }
    }

    /** Führt den nächsten Tick aus, wenn beide Eingaben da sind. Sonst null. */
    function advance() {
        const tick = sim.tick + 1;
        if (sim.ended || desync || !own.has(tick) || !remote.has(tick)) return null;
        const frames = { [ownSide]: decodeFrame(own.get(tick)), [peerSide]: decodeFrame(remote.get(tick)) };
        let events;
        if (frames.a.surrender || frames.b.surrender) {
            sim.tick = tick;
            sim.timeMs = tick * sim.tickMs;
            sim.ended = true;
            const winner = frames.a.surrender && frames.b.surrender ? null : (frames.a.surrender ? 'b' : 'a');
            sim.result = { winner, reason: winner === null ? 'draw' : 'surrender' };
            events = [{ type: 'end', ...sim.result }];
        } else {
            events = step(sim, { a: frames.a.actions, b: frames.b.actions });
        }
        remote.delete(tick);
        // Ausgeführt und schon bestätigt: wird nie wieder gebraucht.
        if (tick <= peerAck) own.delete(tick);

        ownLast = tick + delay;
        own.set(ownLast, sim.ended ? 0 : encodeFrame(queued));
        queued = [];

        if (sim.ended) {
            finalSum = checksumState(sim);
        } else if (isSumTick(tick)) {
            ownSums.set(tick, checksumState(sim));
            // Ältere Summen nimmt receiveSum nicht mehr an.
            ownSums.delete(tick - SUM_HISTORY_TICKS - CHECKSUM_INTERVAL_TICKS);
            compare(tick);
        }
        checkFinal();
        return events;
    }

    return {
        get bufferSizes() {
            return { own: own.size, remote: remote.size, ownSums: ownSums.size, remoteSums: remoteSums.size };
        },
        press(action) {
            if (!sim.ended) queued.push(action);
        },
        /** Noch nicht ausgeführte eigene Eingaben, für die Anzeige der Knöpfe. */
        pendingActions() {
            const frames = [];
            for (let t = sim.tick + 1; t <= ownLast; t++) frames.push(...decodeFrame(own.get(t) ?? 0).actions);
            return [...queued, ...frames];
        },
        advance,
        /** Eigene Rahmen, die der Gegner noch nicht bestätigt hat. */
        outgoing() {
            const first = peerAck + 1;
            const frames = [];
            for (let t = first; t <= ownLast && frames.length < MAX_FRAMES_PER_MESSAGE; t++) frames.push(own.get(t));
            return { first, frames, ack: remoteContiguous };
        },
        /**
         * Rahmen des Gegners ab Tick `first`. Doppelte und vertauschte sind harmlos, der erste
         * Wert je Tick gilt. Außerhalb des Fensters wird verworfen. false bei ungültigen Daten.
         */
        receive({ first, frames, ack }) {
            if (!Number.isInteger(first) || first < 1 || !Number.isInteger(ack) || ack < 0) return false;
            if (!Array.isArray(frames) || frames.length > MAX_FRAMES_PER_MESSAGE || !frames.every(isValidFrame)) return false;
            // Der Gegner kann höchstens `delay` Ticks weiter sein als unser letzter Rahmen.
            const max = sim.tick + 2 * delay;
            frames.forEach((frame, i) => {
                const tick = first + i;
                if (tick > sim.tick && tick <= max && !remote.has(tick)) remote.set(tick, frame);
            });
            while (remote.has(remoteContiguous + 1) || remoteContiguous < sim.tick) remoteContiguous++;
            // Bestätigt werden kann nur, was wir geschickt haben.
            if (ack > peerAck && ack <= ownLast) {
                for (let t = peerAck + 1; t <= Math.min(ack, sim.tick); t++) own.delete(t);
                peerAck = ack;
            }
            return true;
        },
        latestSum() {
            const tick = [...ownSums.keys()].pop();
            return tick === undefined ? null : { tick, sum: ownSums.get(tick) };
        },
        receiveSum(tick, sum) {
            if (!isSumTick(tick) || !Number.isInteger(sum)) return;
            if (tick > sim.tick + 2 * delay || tick < sim.tick - SUM_HISTORY_TICKS) return;
            remoteSums.set(tick, sum);
            compare(tick);
        },
        final() {
            return sim.ended ? { tick: sim.tick, sum: finalSum } : null;
        },
        receiveFinal(tick, sum) {
            if (!Number.isInteger(tick) || !Number.isInteger(sum) || tick < 1) return;
            remoteFinal = { tick, sum };
            checkFinal();
        },
        get desync() {
            return desync;
        },
        /** Beendet und vom Gegner mit demselben Endzustand bestätigt. */
        get confirmed() {
            return sim.ended && !desync && remoteFinal !== null;
        },
        get surrenderPending() {
            return !sim.ended && (queued.some((a) => a.type === 'surrender')
                || [...own].some(([t, f]) => t > sim.tick && f >= DASH_AND_ARMS));
        },
    };
}
