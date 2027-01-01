import { describe, it, expect } from 'vitest';
import { createBattle, ROBOT_SLOTS } from '../js/services/battleSim.js';
import {
    createLockstep, encodeFrame, decodeFrame, checksumState, FRAME_LIMIT, INPUT_DELAY_TICKS,
} from '../js/net/lockstep.js';
import { createLocalOnlineBotCopy } from '../js/net/botPayload.js';
import { fixedBuilds } from './helpers/fixedFights.js';

const builds = fixedBuilds().map((parts) => createLocalOnlineBotCopy(
    Object.fromEntries(ROBOT_SLOTS.map((slot, i) => [slot, parts[i]])),
));

function random(seed) {
    let s = seed >>> 0 || 1;
    return () => {
        s ^= s << 13; s >>>= 0;
        s ^= s >>> 17;
        s ^= s << 5; s >>>= 0;
        return s / 4294967296;
    };
}

const newSide = (ownSide, n) => {
    const sim = createBattle({ robotA: builds[n % builds.length], robotB: builds[(n * 7 + 3) % builds.length], seed: n });
    return { sim, lockstep: createLockstep({ sim, ownSide }) };
};

function randomPress(rng) {
    const r = rng();
    if (r < 0.1) return { type: 'dash' };
    const slot = rng() < 0.5 ? 'L-Arm' : 'R-Arm';
    const target = ROBOT_SLOTS[Math.floor(rng() * 7)];
    return { type: 'attack', slot, ...(target ? { targetSlot: target } : {}) };
}

/** Zwei getrennte Instanzen über ein Netz mit Verzögerung, Vertauschung, Verlust und Doppeln. */
function playOverBadNetwork(n, { corrupt = false, surrenderAt = null } = {}) {
    const rng = random(n * 2654435761 + 17);
    const sides = [newSide('a', n), newSide('b', n)];
    const inFlight = [];
    const ticksAt = [[], []];
    for (let now = 0; now < 60000; now++) {
        sides.forEach((side, i) => {
            if (rng() < 0.15) return; // Diese Seite hängt in diesem Schritt.
            const { lockstep } = side;
            if (rng() < 0.3) lockstep.press(randomPress(rng));
            if (surrenderAt === side.sim.tick && i === n % 2) lockstep.press({ type: 'surrender' });
            if (lockstep.advance()) ticksAt[i].push(side.sim.tick);
            const message = { in: lockstep.outgoing(), sum: lockstep.latestSum(), end: lockstep.final() };
            const copies = rng() < 0.1 ? 0 : rng() < 0.05 ? 2 : 1;
            for (let c = 0; c < copies; c++) {
                inFlight.push({ to: 1 - i, at: now + 1 + Math.floor(rng() * 8), message: structuredClone(message) });
            }
        });
        for (let m = inFlight.length - 1; m >= 0; m--) {
            if (inFlight[m].at > now) continue;
            const [{ to, message }] = inFlight.splice(m, 1);
            const { lockstep } = sides[to];
            expect(lockstep.receive(message.in)).toBe(true);
            if (message.sum) {
                lockstep.receiveSum(message.sum.tick, corrupt && to === 0 ? message.sum.sum ^ 1 : message.sum.sum);
            }
            if (message.end) lockstep.receiveFinal(message.end.tick, message.end.sum);
        }
        const done = sides.map((s) => s.lockstep.desync || s.lockstep.confirmed);
        if (done[0] && done[1]) break;
        if (corrupt && (done[0] || done[1])) break;
    }
    return sides;
}

describe('Lockstep', () => {
    it('Rahmen: jede gültige Zahl ist eine erlaubte Eingabe und kommt unverändert zurück', () => {
        for (let frame = 0; frame < FRAME_LIMIT; frame++) {
            const { actions, surrender } = decodeFrame(frame);
            expect(encodeFrame(surrender ? [...actions, { type: 'surrender' }] : actions)).toBe(frame);
        }
        expect(encodeFrame([{ type: 'attack', slot: 'Rumpf' }, { type: 'heal' }])).toBe(0);
    });

    it('300 Kämpfe über ein schlechtes Netz: 0 Abweichungen, beide Seiten mit demselben Endstand', () => {
        let ended = 0;
        for (let n = 1; n <= 300; n++) {
            const [a, b] = playOverBadNetwork(n);
            expect([n, a.lockstep.desync, b.lockstep.desync]).toEqual([n, false, false]);
            expect([n, a.lockstep.confirmed, b.lockstep.confirmed]).toEqual([n, true, true]);
            expect(checksumState(a.sim)).toBe(checksumState(b.sim));
            expect(a.sim.result).toEqual(b.sim.result);
            ended++;
        }
        expect(ended).toBe(300);
    }, 60000);

    it('Aufgeben ist eine Eingabe: beide Seiten sehen denselben Sieger', () => {
        for (let n = 1; n <= 20; n++) {
            const [a, b] = playOverBadNetwork(n, { surrenderAt: 10 });
            expect(a.sim.result).toEqual({ winner: n % 2 === 0 ? 'b' : 'a', reason: 'surrender' });
            expect(b.sim.result).toEqual(a.sim.result);
            expect(a.lockstep.confirmed && b.lockstep.confirmed).toBe(true);
        }
    });

    it('eine verfälschte Prüfsumme wird erkannt, ohne Ergebnis', () => {
        const [a] = playOverBadNetwork(5, { corrupt: true });
        expect(a.lockstep.desync).toBe(true);
        expect(a.lockstep.confirmed).toBe(false);
    });

    it('ein Tick läuft erst, wenn beide Eingaben da sind', () => {
        const { sim, lockstep } = newSide('a', 1);
        for (let t = 0; t < INPUT_DELAY_TICKS; t++) expect(lockstep.advance()).not.toBeNull();
        expect(lockstep.advance()).toBeNull();
        expect(lockstep.receive({ first: sim.tick + 1, frames: [0], ack: 0 })).toBe(true);
        expect(lockstep.advance()).not.toBeNull();
    });

    it('verwirft Ticks außerhalb des Fensters und lehnt unerlaubte Werte ab', () => {
        const { sim, lockstep } = newSide('a', 1);
        const far = 2 * INPUT_DELAY_TICKS + 1;
        expect(lockstep.receive({ first: far, frames: [1], ack: 0 })).toBe(true);
        while (lockstep.advance()) { /* nur die leeren Anfangsticks */ }
        expect(sim.tick).toBe(INPUT_DELAY_TICKS);
        for (const bad of [
            { first: 0, frames: [0], ack: 0 },
            { first: 5, frames: [FRAME_LIMIT], ack: 0 },
            { first: 5, frames: [1.5], ack: 0 },
            { first: 5, frames: new Array(65).fill(0), ack: 0 },
            { first: 5, frames: { type: 'dash' }, ack: 0 },
            { first: 5, frames: [0], ack: -1 },
        ]) expect(lockstep.receive(bad)).toBe(false);
    });

    it('Puffer bleiben auch in langen Kämpfen klein', () => {
        const sides = [newSide('a', 1), newSide('b', 1)];
        let mail = [[], []];
        const max = { own: 0, remote: 0, ownSums: 0, remoteSums: 0 };
        // Niemand greift an, der Kampf endet nicht. Schnelle Zustellung: Die Bestätigung eilt dem Tick voraus.
        for (let now = 0; now < 4000; now++) {
            sides.forEach(({ lockstep }, i) => {
                lockstep.advance();
                mail[1 - i].push({ at: now + 1, in: lockstep.outgoing(), sum: lockstep.latestSum() });
            });
            mail = mail.map((queue, i) => queue.filter((message) => {
                if (message.at > now) return true;
                sides[i].lockstep.receive(message.in);
                if (message.sum) sides[i].lockstep.receiveSum(message.sum.tick, message.sum.sum);
                return false;
            }));
            for (const { lockstep } of sides) {
                for (const [key, size] of Object.entries(lockstep.bufferSizes)) max[key] = Math.max(max[key], size);
            }
        }
        expect(sides[0].sim.tick).toBeGreaterThan(3000);
        expect(sides[0].lockstep.desync).toBe(false);
        expect(max.own).toBeLessThanOrEqual(4 * INPUT_DELAY_TICKS);
        expect(max.remote).toBeLessThanOrEqual(2 * INPUT_DELAY_TICKS);
        expect(max.ownSums).toBeLessThanOrEqual(11);
        expect(max.remoteSums).toBeLessThanOrEqual(11);
    });

    it('ein falscher Endstand beendet ohne Bestätigung', () => {
        const [a, b] = playOverBadNetwork(3);
        const lie = b.lockstep.final();
        a.lockstep.receiveFinal(lie.tick, lie.sum ^ 1);
        expect(a.lockstep.desync).toBe(true);
    });
});
