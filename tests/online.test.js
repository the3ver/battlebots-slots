import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { ALL_PARTS } from '../js/data/parts.js';
import { getRobotPower } from '../js/services/battleEngine.js';
import {
    ROOM_CODE_ALPHABET,
    ROOM_CODE_LENGTH,
    generateRoomCode,
    normalizeRoomCode,
    isValidRoomCode,
} from '../js/net/roomCode.js';
import {
    PROTOCOL_VERSION,
    MAX_MESSAGE_BYTES,
    serializeBotForOnline,
    createLocalOnlineBotCopy,
    validateAndBuildRemoteBot,
    validateIncomingPacket,
} from '../js/net/botPayload.js';
import { fetchTurnConfig } from '../js/net/turnConfig.js';
import { createTrysteroTransport } from '../js/net/trysteroTransport.js';
import { createMemoryTransportHub, resolveInjectedTestTransport } from '../js/net/testTransport.js';
import {
    createOnlineSession,
    RECONNECT_TIMEOUT_SECONDS,
    HEARTBEAT_INTERVAL_MS,
    HEARTBEAT_TIMEOUT_MS,
    VERSION_MISMATCH_MESSAGE,
    INVALID_BOT_MESSAGE,
    PEER_LEFT_MESSAGE,
    RECONNECT_EXPIRED_MESSAGE,
    ROOM_FULL_MESSAGE,
} from '../js/net/onlineSession.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const flushMicrotasks = async () => {
    for (let i = 0; i < 6; i++) {
        await Promise.resolve();
    }
};

function makeDamagedRobot() {
    const wpn = ALL_PARTS.find(p => p.id === 'wpn001');
    const arm = ALL_PARTS.find(p => p.id === 'arm001');
    const leg = ALL_PARTS.find(p => p.id === 'leg001');
    return {
        'L-Arm': { ...wpn, instanceId: 'own-l', currentHP: 1 },
        'R-Arm': null,
        'Rumpf': { ...arm, instanceId: 'own-r', currentHP: 5 },
        'Beine': { ...leg, instanceId: 'own-b', currentHP: 2 },
        'Energie': null,
    };
}

function makeSecondRobot() {
    const wpn = ALL_PARTS.find(p => p.id === 'wpn005');
    const arm = ALL_PARTS.find(p => p.id === 'arm004');
    const pwr = ALL_PARTS.find(p => p.id === 'pwr001');
    return {
        'L-Arm': { ...wpn, instanceId: 'p2-l', currentHP: 10 },
        'R-Arm': null,
        'Rumpf': { ...arm, instanceId: 'p2-r', currentHP: 10 },
        'Beine': null,
        'Energie': { ...pwr, instanceId: 'p2-e', currentHP: 10 },
    };
}

describe('roomCode', () => {
    it('generates 6-char codes without ambiguous characters using crypto.getRandomValues', () => {
        expect(ROOM_CODE_LENGTH).toBe(6);
        const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');
        try {
            for (let i = 0; i < 40; i++) {
                const code = generateRoomCode();
                expect(code).toHaveLength(6);
                expect(isValidRoomCode(code)).toBe(true);
                expect(code).not.toMatch(/[0O1IL]/);
                for (const ch of code) {
                    expect(ROOM_CODE_ALPHABET).toContain(ch);
                }
            }
            expect(spy).toHaveBeenCalled();
        } finally {
            spy.mockRestore();
        }
    });

    it('normalizes and validates 6-char room codes', () => {
        expect(normalizeRoomCode(' ab-cd23 ')).toBe('ABCD23');
        expect(isValidRoomCode('ABCD23')).toBe(true);
        expect(isValidRoomCode('AB0D23')).toBe(false);
        expect(isValidRoomCode('ABCD2')).toBe(false);
        expect(isValidRoomCode('ABCDEFG')).toBe(false);
    });
});

describe('botPayload validation & serialization', () => {
    it('serializes only part IDs per slot', () => {
        const robot = makeDamagedRobot();
        expect(serializeBotForOnline(robot)).toEqual({
            'L-Arm': 'wpn001',
            'R-Arm': null,
            'Rumpf': 'arm001',
            'Beine': 'leg001',
            'Energie': null,
        });
    });

    it('creates a fully repaired local copy without mutating the original robot', () => {
        const original = makeDamagedRobot();
        const copy = createLocalOnlineBotCopy(original, ALL_PARTS);

        expect(copy['L-Arm'].currentHP).toBe(copy['L-Arm'].stats.hp);
        expect(copy['Rumpf'].currentHP).toBe(copy['Rumpf'].stats.hp);
        expect(original['L-Arm'].currentHP).toBe(1);
        expect(original['Rumpf'].currentHP).toBe(5);
    });

    it('builds a valid remote bot strictly from ALL_PARTS', () => {
        const res = validateAndBuildRemoteBot({
            'L-Arm': 'wpn005',
            'R-Arm': null,
            'Rumpf': 'arm004',
            'Beine': null,
            'Energie': 'pwr001',
        }, ALL_PARTS);

        expect(res.ok).toBe(true);
        expect(res.robot['L-Arm'].name).toBe('Laser-Pistole');
        expect(res.robot['L-Arm'].currentHP).toBe(50);
        expect(getRobotPower(res.robot)).toBe(70 + 60 + 10);
    });

    it('rejects manipulated bot payloads', () => {
        // Unknown part ID
        expect(validateAndBuildRemoteBot({ 'L-Arm': 'wpn999' }, ALL_PARTS).ok).toBe(false);
        // Wrong slot type (armor in weapon slot)
        expect(validateAndBuildRemoteBot({ 'L-Arm': 'arm001' }, ALL_PARTS).ok).toBe(false);
        // Tool in robot slot
        expect(validateAndBuildRemoteBot({ 'Rumpf': 'tool001' }, ALL_PARTS).ok).toBe(false);
        // Forged object instead of ID string
        expect(validateAndBuildRemoteBot({ 'L-Arm': { id: 'wpn001', stats: { damage: 9999 } } }, ALL_PARTS).ok).toBe(false);
        // Unexpected extra key
        expect(validateAndBuildRemoteBot({ 'L-Arm': 'wpn001', hacked: true }, ALL_PARTS).ok).toBe(false);
        // Non-object
        expect(validateAndBuildRemoteBot('wpn001', ALL_PARTS).ok).toBe(false);
        // Oversized payload
        expect(validateAndBuildRemoteBot({ 'L-Arm': 'x'.repeat(MAX_MESSAGE_BYTES + 10) }, ALL_PARTS).ok).toBe(false);
    });

    it('validates incoming packet version and size', () => {
        expect(validateIncomingPacket({ type: 'hello', v: PROTOCOL_VERSION }).ok).toBe(true);
        expect(validateIncomingPacket({ type: 'hello', v: PROTOCOL_VERSION + 1 })).toMatchObject({
            ok: false,
            versionMismatch: true,
        });
        expect(validateIncomingPacket({ type: 'hello' })).toMatchObject({
            ok: false,
            versionMismatch: true,
        });
        expect(validateIncomingPacket({ type: 'bot', v: PROTOCOL_VERSION, pad: 'a'.repeat(MAX_MESSAGE_BYTES) }).ok).toBe(false);
    });
});

describe('fetchTurnConfig', () => {
    it('returns iceServers when worker responds with valid payload', async () => {
        const servers = [{ urls: 'turn:example.org:3478', username: 'u', credential: 'p' }];
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ iceServers: servers }),
        });

        const result = await fetchTurnConfig({ fetchImpl: fetchMock });
        expect(result).toEqual(servers);
    });

    it('falls back to null on HTTP error or network failure', async () => {
        const errFetch = vi.fn().mockResolvedValue({ ok: false, status: 503 });
        expect(await fetchTurnConfig({ fetchImpl: errFetch })).toBeNull();

        const throwFetch = vi.fn().mockRejectedValue(new Error('network down'));
        expect(await fetchTurnConfig({ fetchImpl: throwFetch })).toBeNull();
    });
});

describe('createOnlineSession', () => {
    it('connects two peers, exchanges bots, and keeps original savegame intact', async () => {
        const hub = createMemoryTransportHub();
        const robotA = makeDamagedRobot();
        const robotB = makeSecondRobot();

        const host = createOnlineSession({
            transport: hub.createTransport('host'),
            getLocalRobot: () => robotA,
        });
        const guest = createOnlineSession({
            transport: hub.createTransport('guest'),
            getLocalRobot: () => robotB,
        });

        const code = await host.create('ABCD23');
        expect(code).toBe('ABCD23');
        expect(host.getState().status).toBe('waiting');

        const joined = await guest.join('abcd23');
        expect(joined).toBe(true);
        await flushMicrotasks();

        expect(host.getState().status).toBe('connected');
        expect(guest.getState().status).toBe('connected');
        expect(host.getState().protocolOk).toBe(true);
        expect(guest.getState().protocolOk).toBe(true);

        expect(getRobotPower(host.getState().remoteBot)).toBe(getRobotPower(robotB));
        expect(getRobotPower(guest.getState().remoteBot)).toBe(getRobotPower(robotA));
        expect(host.getState().localBot['L-Arm'].currentHP).toBe(30);
        expect(robotA['L-Arm'].currentHP).toBe(1);

        host.leave();
        await flushMicrotasks();
        expect(guest.getState().status).toBe('ended');
        expect(guest.getState().error).toBe(PEER_LEFT_MESSAGE);
    });

    it('runs 15s reconnect countdown on disconnect and ends on timeout', async () => {
        vi.useFakeTimers();
        try {
            const hub = createMemoryTransportHub();
            const host = createOnlineSession({
                transport: hub.createTransport('host'),
                getLocalRobot: makeDamagedRobot,
            });
            const guest = createOnlineSession({
                transport: hub.createTransport('guest'),
                getLocalRobot: makeSecondRobot,
            });

            await host.create('KMN345');
            await guest.join('KMN345');
            await flushMicrotasks();
            expect(host.getState().status).toBe('connected');

            hub.simulateDisconnect('KMN345', 'guest');
            expect(host.getState().status).toBe('reconnecting');
            expect(host.getState().reconnectSecondsLeft).toBe(RECONNECT_TIMEOUT_SECONDS);

            vi.advanceTimersByTime(5000);
            expect(host.getState().status).toBe('reconnecting');
            expect(host.getState().reconnectSecondsLeft).toBe(10);

            vi.advanceTimersByTime(10000);
            expect(host.getState().status).toBe('ended');
            expect(host.getState().error).toBe(RECONNECT_EXPIRED_MESSAGE);
        } finally {
            vi.useRealTimers();
        }
    });

    it('resumes session when peer reconnects within 15s', async () => {
        vi.useFakeTimers();
        try {
            const hub = createMemoryTransportHub();
            const host = createOnlineSession({
                transport: hub.createTransport('host'),
                getLocalRobot: makeDamagedRobot,
            });
            const guest = createOnlineSession({
                transport: hub.createTransport('guest'),
                getLocalRobot: makeSecondRobot,
            });

            await host.create('PQRS45');
            await guest.join('PQRS45');
            await flushMicrotasks();

            hub.simulateDisconnect('PQRS45', 'guest');
            vi.advanceTimersByTime(4000);
            expect(host.getState().status).toBe('reconnecting');
            expect(host.getState().reconnectSecondsLeft).toBe(11);

            hub.simulateReconnect('PQRS45', 'guest');
            await flushMicrotasks();
            expect(host.getState().status).toBe('connected');
            expect(host.getState().reconnectSecondsLeft).toBe(0);

            // Advancing past original 15s must not end the session while heartbeats flow
            await vi.advanceTimersByTimeAsync(20000);
            expect(host.getState().status).toBe('connected');
        } finally {
            vi.useRealTimers();
        }
    });

    it('aborts on wrong protocol version and rejects manipulated bot data', async () => {
        const hub = createMemoryTransportHub();
        const host = createOnlineSession({
            transport: hub.createTransport('host'),
            getLocalRobot: makeDamagedRobot,
        });
        await host.create('TUVW56');

        hub.injectRawMessage('TUVW56', 'host', { type: 'hello', v: PROTOCOL_VERSION + 99 });
        expect(host.getState().status).toBe('ended');
        expect(host.getState().error).toBe(VERSION_MISMATCH_MESSAGE);

        const host2 = createOnlineSession({
            transport: hub.createTransport('host2'),
            getLocalRobot: makeDamagedRobot,
        });
        await host2.create('XYZ234');
        hub.injectRawMessage('XYZ234', 'host2', { type: 'hello', v: PROTOCOL_VERSION });
        hub.injectRawMessage('XYZ234', 'host2', {
            type: 'bot',
            v: PROTOCOL_VERSION,
            slots: { 'L-Arm': 'tool001', 'Rumpf': '<img src=x onerror=alert(1)>' },
        });
        expect(host2.getState().status).toBe('ended');
        expect(host2.getState().error).toBe(INVALID_BOT_MESSAGE);
        expect(host2.getState().remoteBot).toBeNull();
    });

    it('B1: detects silent peer drop via application-level heartbeat without onPeerLeave', async () => {
        vi.useFakeTimers();
        try {
            const hub = createMemoryTransportHub();
            const host = createOnlineSession({
                transport: hub.createTransport('host'),
                getLocalRobot: makeDamagedRobot,
            });
            const guest = createOnlineSession({
                transport: hub.createTransport('guest'),
                getLocalRobot: makeSecondRobot,
            });

            await host.create('HB2345');
            await guest.join('HB2345');
            await flushMicrotasks();
            expect(host.getState().status).toBe('connected');

            // Heartbeats keep session alive across many intervals
            for (let i = 0; i < 5; i++) {
                vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS);
                await flushMicrotasks();
            }
            expect(host.getState().status).toBe('connected');

            // Silence guest without triggering onPeerLeave
            hub.simulateSilentDrop('HB2345', 'guest');
            vi.advanceTimersByTime(HEARTBEAT_TIMEOUT_MS + 1000);
            await flushMicrotasks();
            expect(host.getState().status).toBe('reconnecting');
            expect(host.getState().reconnectSecondsLeft).toBeGreaterThan(0);

            // After 15s countdown, session ends
            vi.advanceTimersByTime(RECONNECT_TIMEOUT_SECONDS * 1000);
            expect(host.getState().status).toBe('ended');
            expect(host.getState().error).toBe(RECONNECT_EXPIRED_MESSAGE);
        } finally {
            vi.useRealTimers();
        }
    });

    it('B1: sends pagehide leave to trigger immediate reconnect countdown and cleans up listener', async () => {
        vi.useFakeTimers();
        try {
            const hub = createMemoryTransportHub();
            const guestWindow = new EventTarget();
            const host = createOnlineSession({
                transport: hub.createTransport('host'),
                getLocalRobot: makeDamagedRobot,
            });
            const guest = createOnlineSession({
                transport: hub.createTransport('guest'),
                getLocalRobot: makeSecondRobot,
                eventTarget: guestWindow,
            });

            await host.create('PH2345');
            await guest.join('PH2345');
            await flushMicrotasks();
            expect(host.getState().status).toBe('connected');

            guestWindow.dispatchEvent(new Event('pagehide'));
            await flushMicrotasks();

            expect(host.getState().status).toBe('reconnecting');
            expect(host.getState().reconnectSecondsLeft).toBe(RECONNECT_TIMEOUT_SECONDS);
        } finally {
            vi.useRealTimers();
        }
    });

    it('B1: does not falsely disconnect when tab is briefly hidden and returns to visible', async () => {
        vi.useFakeTimers();
        try {
            const hub = createMemoryTransportHub();
            const guestDoc = new EventTarget();
            guestDoc.visibilityState = 'visible';

            const host = createOnlineSession({
                transport: hub.createTransport('host'),
                getLocalRobot: makeDamagedRobot,
            });
            const guest = createOnlineSession({
                transport: hub.createTransport('guest'),
                getLocalRobot: makeSecondRobot,
                doc: guestDoc,
            });

            await host.create('VKS234');
            await guest.join('VKS234');
            await flushMicrotasks();
            expect(host.getState().status).toBe('connected');

            // Guest tab goes hidden -> notifies host, stops sending heartbeats briefly (10s)
            guestDoc.visibilityState = 'hidden';
            guestDoc.dispatchEvent(new Event('visibilitychange'));
            await flushMicrotasks();

            hub.simulateSilentDrop('VKS234', 'guest');
            vi.advanceTimersByTime(10000);
            await flushMicrotasks();

            // Must still be connected while briefly hidden (< hidden grace timeout)
            expect(host.getState().status).toBe('connected');

            // Guest tab returns visible -> resumes heartbeats
            hub.restoreSilentDrop('VKS234', 'guest');
            guestDoc.visibilityState = 'visible';
            guestDoc.dispatchEvent(new Event('visibilitychange'));
            await flushMicrotasks();

            expect(host.getState().status).toBe('connected');
        } finally {
            vi.useRealTimers();
        }
    });

    it('B2: rejects third peer with Raum voll and protects active session from interference', async () => {
        const hub = createMemoryTransportHub();
        const host = createOnlineSession({
            transport: hub.createTransport('host'),
            getLocalRobot: makeDamagedRobot,
        });
        const guest = createOnlineSession({
            transport: hub.createTransport('guest'),
            getLocalRobot: makeSecondRobot,
        });
        const intruder = createOnlineSession({
            transport: hub.createTransport('intruder'),
            getLocalRobot: makeDamagedRobot,
        });

        await host.create('FUK234');
        await guest.join('FUK234');
        await flushMicrotasks();

        expect(host.getState().status).toBe('connected');
        expect(host.getState().peerId).toBe('guest');
        expect(guest.getState().status).toBe('connected');
        expect(guest.getState().peerId).toBe('host');

        // Third peer joins
        await intruder.join('FUK234');
        await flushMicrotasks();

        // Intruder receives room_full
        expect(intruder.getState().status).toBe('ended');
        expect(intruder.getState().error).toBe(ROOM_FULL_MESSAGE);

        // Host & guest remain unaffected and bound to each other
        expect(host.getState().status).toBe('connected');
        expect(host.getState().peerId).toBe('guest');
        expect(guest.getState().status).toBe('connected');
        expect(guest.getState().peerId).toBe('host');

        // Even if an intruder injects leave, invalid bot, or wrong version, active session ignores it
        hub.injectRawMessage('FUK234', 'host', { type: 'leave', v: PROTOCOL_VERSION }, 'intruder-2');
        hub.injectRawMessage('FUK234', 'host', { type: 'hello', v: 999 }, 'intruder-2');
        hub.injectRawMessage('FUK234', 'host', { type: 'bot', v: PROTOCOL_VERSION, slots: { 'L-Arm': 'wpn001' } }, 'intruder-2');
        await flushMicrotasks();

        expect(host.getState().status).toBe('connected');
        expect(host.getState().peerId).toBe('guest');
        expect(getRobotPower(host.getState().remoteBot)).toBe(getRobotPower(makeSecondRobot()));
    });

    it('B2: allows reconnect with new peerId via sessionStorage secret and rejects intruder during countdown', async () => {
        vi.useFakeTimers();
        try {
            const hub = createMemoryTransportHub();
            const guestStore = new Map();
            const mockSessionStorage = {
                getItem: (k) => (guestStore.has(k) ? guestStore.get(k) : null),
                setItem: (k, v) => guestStore.set(k, String(v)),
                removeItem: (k) => guestStore.delete(k),
            };
            const guestWindow = new EventTarget();

            const host = createOnlineSession({
                transport: hub.createTransport('host'),
                getLocalRobot: makeDamagedRobot,
            });
            const guest1 = createOnlineSession({
                transport: hub.createTransport('guest-1'),
                getLocalRobot: makeSecondRobot,
                eventTarget: guestWindow,
                storage: mockSessionStorage,
            });

            await host.create('RECN23');
            await guest1.join('RECN23');
            await flushMicrotasks();
            expect(host.getState().status).toBe('connected');

            // Guest reloads page (pagehide) -> host starts 15s countdown
            guestWindow.dispatchEvent(new Event('pagehide'));
            await flushMicrotasks();
            expect(host.getState().status).toBe('reconnecting');

            // Intruder without secret tries to steal the free slot during countdown
            const intruder = createOnlineSession({
                transport: hub.createTransport('intruder'),
                getLocalRobot: makeDamagedRobot,
            });
            await intruder.join('RECN23');
            await flushMicrotasks();
            expect(intruder.getState().status).toBe('ended');
            expect(intruder.getState().error).toBe(ROOM_FULL_MESSAGE);
            expect(host.getState().status).toBe('reconnecting');

            // Guest returns after reload with a NEW peerId and same sessionStorage
            vi.advanceTimersByTime(4000);
            const guest2 = createOnlineSession({
                transport: hub.createTransport('guest-2'),
                getLocalRobot: makeSecondRobot,
                storage: mockSessionStorage,
            });
            await guest2.join('RECN23');
            await flushMicrotasks();

            expect(host.getState().status).toBe('connected');
            expect(host.getState().peerId).toBe('guest-2');
            expect(guest2.getState().status).toBe('connected');
            expect(getRobotPower(host.getState().remoteBot)).toBe(getRobotPower(makeSecondRobot()));
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('B4: vendor Trystero integrity', () => {
    it('matches documented SHA-256 hash in TRYSTERO-LICENSE.txt', () => {
        const licensePath = resolve(__dirname, '../js/net/vendor/TRYSTERO-LICENSE.txt');
        const vendorPath = resolve(__dirname, '../js/net/vendor/trystero-torrent.esm.js');
        const licenseText = readFileSync(licensePath, 'utf8');
        const match = licenseText.match(/^SHA-256:\s*([a-f0-9]{64})$/m);
        expect(match).not.toBeNull();

        const expectedHash = match[1];
        const actualHash = createHash('sha256').update(readFileSync(vendorPath)).digest('hex');
        expect(actualHash).toBe(expectedHash);
    });
});

describe('B5: test transport localhost guard', () => {
    it('accepts injected test transport only on localhost and 127.0.0.1', () => {
        const fakeTransport = { connect: vi.fn() };
        expect(resolveInjectedTestTransport({ location: { hostname: 'localhost' }, __BBS_ONLINE_TRANSPORT__: fakeTransport })).toBe(fakeTransport);
        expect(resolveInjectedTestTransport({ location: { hostname: '127.0.0.1' }, __BBS_ONLINE_TRANSPORT__: fakeTransport })).toBe(fakeTransport);
        expect(resolveInjectedTestTransport({ location: { hostname: 'the3ver.github.io' }, __BBS_ONLINE_TRANSPORT__: fakeTransport })).toBeNull();
        expect(resolveInjectedTestTransport({ location: { hostname: 'localhost.evil.com' }, __BBS_ONLINE_TRANSPORT__: fakeTransport })).toBeNull();
        expect(resolveInjectedTestTransport({ location: { hostname: '' }, __BBS_ONLINE_TRANSPORT__: fakeTransport })).toBeNull();
        expect(resolveInjectedTestTransport(null)).toBeNull();
    });
});

describe('trysteroTransport adapter (Trystero 0.27 object API)', () => {
    it('extracts peerId strings from object events and passes { target } on targeted send', async () => {
        let joinCb = null;
        let leaveCb = null;
        let msgCb = null;
        const sendSpy = vi.fn().mockResolvedValue(undefined);

        const fakeRoom = {
            makeAction: () => ({
                send: sendSpy,
                onMessage: (cb) => { msgCb = cb; },
            }),
            onPeerJoin: (cb) => { joinCb = cb; },
            onPeerLeave: (cb) => { leaveCb = cb; },
            leave: vi.fn(),
        };

        const transport = createTrysteroTransport({
            importer: async () => ({ joinRoom: () => fakeRoom }),
            turnFetcher: async () => null,
        });

        const joined = [];
        const left = [];
        const received = [];
        const handle = await transport.connect('ABCDEF', {
            onPeerJoin: (id) => joined.push(id),
            onPeerLeave: (id) => left.push(id),
            onMessage: (data, id) => received.push({ data, id }),
        });

        joinCb({ peerId: 'peer-a', userId: 'u1', roles: [] });
        msgCb({ type: 'hello', v: 1 }, { peerId: 'peer-a', userId: 'u1' });
        leaveCb({ peerId: 'peer-a', userId: 'u1' });

        expect(joined).toEqual(['peer-a']);
        expect(received).toEqual([{ data: { type: 'hello', v: 1 }, id: 'peer-a' }]);
        expect(left).toEqual(['peer-a']);

        handle.send({ type: 'room_full', v: 1 }, 'peer-b');
        expect(sendSpy).toHaveBeenCalledWith({ type: 'room_full', v: 1 }, { target: 'peer-b' });
    });
});
