/**
 * Ablauf eines Online-Kampfs über eine verbundene Online-Sitzung: Bereit, Lockstep, Pause,
 * Abbruch, Ergebnis, Revanche. Ohne DOM und ohne Spielstand: Gekämpft wird mit den voll
 * reparierten Kopien aus der Sitzung, nichts davon wird gespeichert.
 *
 * Nachrichten (nur vom gebundenen Partner, das prüft die Sitzung):
 *   ready { n }                          bereit, n ist der eigene Seed-Beitrag
 * Aus beiden Beiträgen entsteht die Kampf-ID r (zugleich der Seed): der kleinere Beitrag zuerst,
 * sein Besitzer ist Seite 'a'. Die Rolle taugt dafür nicht, nach dem Neuladen sind beide 'guest'.
 *   in    { r, s, p, f, i, k, c, e, ok } Eingaben ab Tick f, Bestätigung k, Pause p,
 *                                        Prüfsumme c und Endstand e je [Tick, Summe]
 *   abort { r, why }                    Ende ohne Wertung
 * Alles wird wiederholt, bis die Antwort da ist: Verluste und Reihenfolge sind egal.
 */
import { createBattle, mapSimResultForSide, TICK_MS, ROBOT_SLOTS } from '../services/battleSim.js';
import { createLockstep } from './lockstep.js';

export const RESEND_MS = 200;
export const DRIVE_MS = 25;
export const WAIT_NOTICE_MS = 500;
/** Längste Pause am Stück (Tab im Hintergrund, Handy gesperrt, Netzwarten). */
export const STALL_LIMIT_MS = 60000;
/** Alle Pausen eines Kampfs zusammen. */
export const PAUSE_BUDGET_MS = 180000;
export const MESSAGES_PER_SECOND = 100;
export const MESSAGE_BURST = 300;
const DROPPED_LIMIT = 1000;
const ABORT_RESEND_MS = 10000;
const MAX_CATCH_UP_MS = 250;

export const ABORT_MESSAGES = Object.freeze({
    mismatch: 'Die beiden Kampfstände weichen voneinander ab – Ende ohne Wertung.',
    stall: 'Der Kampf stand zu lange still – Ende ohne Wertung.',
    invalid: 'Ungültige Daten vom Gegner – Ende ohne Wertung.',
    reload: 'Der Gegner hat die Seite neu geladen – Ende ohne Wertung.',
});

const isUint32 = (n) => Number.isInteger(n) && n >= 0 && n <= 0xFFFFFFFF;
const hasWeapon = (robot) => Boolean(robot?.['L-Arm'] || robot?.['R-Arm']);

/** Beide Seiten bauen den Bot gleich auf, die Prüfsumme läuft auch über die instanceId. */
export function battleRobot(robot, side) {
    return Object.fromEntries(ROBOT_SLOTS.map((slot) => {
        const part = robot?.[slot];
        return [slot, part ? { ...part, instanceId: `${side}-${slot}-${part.id}` } : null];
    }));
}

export function createOnlineMatch({
    session,
    isHidden = () => Boolean(globalThis.document?.hidden),
    now = () => Date.now(),
    setIntervalFn = (fn, ms) => globalThis.setInterval(fn, ms),
    clearIntervalFn = (id) => globalThis.clearInterval(id),
    randomUint32 = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0],
    onStart = () => {},
    onTick = () => {},
    onEnd = () => {},
    onChange = () => {},
}) {
    let phase = 'lobby'; // 'lobby' | 'countdown' | 'fight' | 'over'
    let myNonce = null;
    let peerNonce = null;
    const usedPeerNonces = new Set(); // verspätete Wiederholungen starten keinen Kampf
    const usedOwnNonces = new Set(); // einen alten eigenen Wert überginge der Gegner
    let peerId = null;
    let battle = null; // { id, sim, ownSide, selectedTargetSlot, lockstep }
    let outcome = null; // { result, surrendered } oder { result: null, message }
    let timer = null;
    let lastDrive = 0;
    // Je Nachrichtenart ein Zeitstempel, sonst verdrängt eine die Wiederholung der anderen.
    let readySentAt = 0;
    let inputsSentAt = 0;
    let abortSentAt = 0;
    let lastProgress = 0;
    let pausedTotal = 0;
    let pausedInGap = 0; // davon seit dem letzten Tick schon gezählt
    let accumulator = 0;
    let sendSeq = 0;
    let peerSeq = 0;
    let peerPaused = false;
    let peerSeen = false;
    let tokens = MESSAGE_BURST;
    let tokensAt = now();
    let dropped = 0;
    let aborted = null; // { why, until }
    let waitShown = '';

    const sessionState = () => session.getState();
    const connected = () => {
        const s = sessionState();
        return s.status === 'connected' && s.protocolOk;
    };
    const running = () => phase === 'countdown' || phase === 'fight';

    function canFight() {
        const s = sessionState();
        return connected() && hasWeapon(s.localBot) && hasWeapon(s.remoteBot);
    }

    function wait() {
        if (!running()) return null;
        const s = sessionState();
        if (s.status === 'reconnecting') return { kind: 'reconnect', seconds: s.reconnectSecondsLeft };
        if (phase !== 'fight') return null;
        const stalledMs = now() - lastProgress;
        const seconds = Math.max(0, Math.ceil((STALL_LIMIT_MS - stalledMs) / 1000));
        if (peerPaused) return { kind: 'peer-paused', seconds };
        if (stalledMs >= WAIT_NOTICE_MS) return { kind: 'net', seconds };
        return null;
    }

    function getInfo() {
        const s = sessionState();
        return {
            phase,
            connected: connected(),
            canReady: !running() && myNonce === null && canFight(),
            ready: !running() && myNonce !== null,
            peerReady: !running() && peerNonce !== null,
            missingWeapon: connected() && Boolean(s.remoteBot) && !(hasWeapon(s.localBot) && hasWeapon(s.remoteBot)),
            outcome,
            wait: wait(),
            surrenderPending: Boolean(battle?.lockstep.surrenderPending),
        };
    }

    function sendReady() {
        readySentAt = now();
        session.send({ type: 'ready', n: myNonce });
    }

    function sendInputs() {
        const { lockstep } = battle;
        const { first, frames, ack } = lockstep.outgoing();
        const sum = lockstep.latestSum();
        const end = lockstep.final();
        inputsSentAt = now();
        sendSeq++;
        session.send({
            type: 'in',
            r: battle.id,
            s: sendSeq,
            p: isHidden(),
            f: first,
            i: frames,
            k: ack,
            ...(sum ? { c: [sum.tick, sum.sum] } : {}),
            ...(end ? { e: [end.tick, end.sum], ok: lockstep.confirmed } : {}),
        });
    }

    function start() {
        if (running() || myNonce === null || peerNonce === null || !canFight()) return;
        const s = sessionState();
        const ownSide = myNonce < peerNonce ? 'a' : 'b';
        const id = ownSide === 'a' ? `${myNonce}:${peerNonce}` : `${peerNonce}:${myNonce}`;
        usedPeerNonces.add(peerNonce);
        peerNonce = null;
        const sim = createBattle({
            robotA: battleRobot(ownSide === 'a' ? s.localBot : s.remoteBot, 'a'),
            robotB: battleRobot(ownSide === 'a' ? s.remoteBot : s.localBot, 'b'),
            seed: id,
        });
        battle = { id, sim, ownSide, selectedTargetSlot: null, lockstep: createLockstep({ sim, ownSide }) };
        phase = 'countdown';
        outcome = null;
        aborted = null;
        pausedTotal = 0;
        pausedInGap = 0;
        accumulator = 0;
        peerSeq = 0;
        peerPaused = false;
        peerSeen = false;
        dropped = 0;
        // Unsere Bereitschaft geht erneut raus, bis die ersten Eingaben des Gegners da sind.
        sendReady();
        onStart(battle);
        onChange();
    }

    function finish(next) {
        phase = 'over';
        myNonce = null;
        outcome = next;
        onEnd(next);
        onChange();
    }

    function abort(why, { notify = true } = {}) {
        if (!running()) return;
        if (notify) {
            aborted = { why, r: battle.id, until: now() + ABORT_RESEND_MS };
            session.send({ type: 'abort', r: battle.id, why });
        }
        finish({ result: null, message: ABORT_MESSAGES[why] });
    }

    function checkBattle() {
        const { lockstep, sim, ownSide } = battle;
        if (lockstep.desync) {
            abort('mismatch');
        } else if (lockstep.confirmed) {
            sendInputs();
            finish({ result: mapSimResultForSide(sim.result, ownSide), surrendered: sim.result.reason === 'surrender' });
        }
    }

    function drive() {
        const time = now();
        const elapsed = time - lastDrive;
        lastDrive = time;

        if (!running()) {
            if (myNonce !== null && time - readySentAt >= RESEND_MS) sendReady();
            if (aborted && time < aborted.until && time - abortSentAt >= RESEND_MS) {
                abortSentAt = time;
                session.send({ type: 'abort', r: aborted.r, why: aborted.why });
            }
            return;
        }
        if (!peerSeen && time - readySentAt >= RESEND_MS) sendReady();

        let ticked = false;
        if (phase === 'fight') {
            const stalledMs = time - lastProgress;
            // Pausen zählen ab der ersten Millisekunde, Netzwarten erst ab spürbarer Länge.
            if (isHidden() || peerPaused) {
                const counted = Math.min(elapsed, stalledMs - pausedInGap);
                pausedTotal += counted;
                pausedInGap += counted;
            }
            const netWait = stalledMs >= WAIT_NOTICE_MS ? stalledMs - pausedInGap : 0;
            if (stalledMs >= STALL_LIMIT_MS || pausedTotal + netWait >= PAUSE_BUDGET_MS) {
                abort('stall');
                return;
            }
            if (connected() && !isHidden() && !peerPaused) {
                accumulator = Math.min(MAX_CATCH_UP_MS, accumulator + elapsed);
                while (accumulator >= TICK_MS) {
                    const events = battle.lockstep.advance();
                    if (!events) break;
                    accumulator -= TICK_MS;
                    const gap = now() - lastProgress;
                    if (gap >= WAIT_NOTICE_MS) pausedTotal += gap - pausedInGap;
                    pausedInGap = 0;
                    lastProgress = now();
                    ticked = true;
                    onTick(events, battle);
                }
            }
        }
        if (ticked || time - inputsSentAt >= RESEND_MS) sendInputs();
        checkBattle();

        const shown = JSON.stringify([wait(), battle?.lockstep.surrenderPending]);
        if (shown !== waitShown) {
            waitShown = shown;
            onChange();
        }
    }

    function takeToken() {
        const time = now();
        tokens = Math.min(MESSAGE_BURST, tokens + ((time - tokensAt) / 1000) * MESSAGES_PER_SECOND);
        tokensAt = time;
        if (tokens < 1) {
            if (++dropped > DROPPED_LIMIT) abort('invalid');
            return false;
        }
        tokens -= 1;
        return true;
    }

    function onInputs(packet) {
        if (!battle || packet.r !== battle.id) return;
        const { lockstep } = battle;
        const isPair = (v) => v === undefined || (Array.isArray(v) && v.length === 2 && v.every(Number.isInteger));
        if (!Number.isInteger(packet.s) || typeof packet.p !== 'boolean' || !isPair(packet.c) || !isPair(packet.e)
            || !lockstep.receive({ first: packet.f, frames: packet.i, ack: packet.k })) {
            abort('invalid');
            return;
        }
        peerSeen = true;
        if (packet.s > peerSeq) {
            peerSeq = packet.s;
            if (peerPaused !== packet.p) {
                peerPaused = packet.p;
                onChange();
            }
        }
        if (packet.c) lockstep.receiveSum(...packet.c);
        if (packet.e) lockstep.receiveFinal(...packet.e);
        if (running()) {
            checkBattle();
        } else if (packet.e && packet.ok !== true && lockstep.confirmed) {
            sendInputs(); // Dem Gegner fehlt noch unser Endstand.
        }
    }

    /**
     * Eigener Seed-Beitrag: nie gleich dem des Gegners (sonst nähmen beide dieselbe Seite)
     * und nie ein früherer eigener.
     */
    function drawNonce() {
        let nonce = randomUint32();
        while (nonce === peerNonce || usedOwnNonces.has(nonce)) nonce = randomUint32();
        usedOwnNonces.add(nonce);
        return nonce;
    }

    function onMessage(packet) {
        if (!takeToken()) return;
        if (packet.type === 'ready') {
            if (!isUint32(packet.n) || usedPeerNonces.has(packet.n) || peerNonce === packet.n) return;
            if (packet.n === myNonce && !running()) {
                // Gleichzeitig gleich gezogen: Der Gegner sieht dasselbe und zieht auch neu.
                usedPeerNonces.add(packet.n);
                myNonce = drawNonce();
                sendReady();
            } else {
                peerNonce = packet.n;
                start();
            }
            onChange();
        } else if (packet.type === 'in') {
            onInputs(packet);
        } else if (packet.type === 'abort') {
            if (packet.r === battle?.id && Object.hasOwn(ABORT_MESSAGES, packet.why)) abort(packet.why, { notify: false });
        }
    }

    function resetReady() {
        myNonce = null;
        peerNonce = null;
        aborted = null;
    }

    function onSession(s) {
        if (s.status === 'connecting' || s.status === 'idle') {
            if (running()) finish({ result: null, message: 'Du hast den Raum verlassen – Ende ohne Wertung.' });
            resetReady();
            phase = 'lobby';
            battle = null;
            outcome = null;
            peerId = null;
        } else if (s.status === 'ended') {
            if (running()) finish({ result: null, message: s.error || 'Verbindung beendet – Ende ohne Wertung.' });
            resetReady();
            peerId = null;
        } else if (s.peerId && s.peerId !== peerId) {
            // Neue Peer-ID bei gleichem Raum: Der Gegner hat neu geladen und kennt den Kampf nicht mehr.
            if (peerId) {
                abort('reload', { notify: false });
                resetReady();
            }
            peerId = s.peerId;
        }
        start();
        onChange();
    }

    const unsubscribe = [session.onChange(onSession), session.onMessage(onMessage)];
    lastDrive = now();
    timer = setIntervalFn(drive, DRIVE_MS);

    return {
        getInfo,
        get battle() {
            return battle;
        },
        get phase() {
            return phase;
        },
        ready() {
            if (running() || myNonce !== null || !canFight()) return;
            myNonce = drawNonce();
            sendReady();
            start();
            onChange();
        },
        countdownDone() {
            if (phase !== 'countdown') return;
            phase = 'fight';
            lastProgress = now();
            lastDrive = now();
            onChange();
        },
        /** Eigene Eingaben, deren Tick noch aussteht. */
        pendingActions: () => battle?.lockstep.pendingActions() ?? [],
        /** Eingabe für den nächsten freien Tick. */
        press(action) {
            if (phase !== 'fight') return;
            battle.lockstep.press(action);
        },
        surrender() {
            if (phase !== 'fight') return;
            battle.lockstep.press({ type: 'surrender' });
            onChange();
        },
        /** Tab-Wechsel sofort melden, gedrosselte Timer kommen dafür zu spät. */
        visibilityChanged() {
            if (running()) sendInputs();
        },
        dispose() {
            if (timer !== null) clearIntervalFn(timer);
            timer = null;
            unsubscribe.forEach((off) => off());
        },
    };
}
