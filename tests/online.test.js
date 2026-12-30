import { describe, it, expect, vi } from 'vitest';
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
import { createMemoryTransportHub } from '../js/net/testTransport.js';
import {
    createOnlineSession,
    RECONNECT_TIMEOUT_SECONDS,
    VERSION_MISMATCH_MESSAGE,
    INVALID_BOT_MESSAGE,
    PEER_LEFT_MESSAGE,
    RECONNECT_EXPIRED_MESSAGE,
} from '../js/net/onlineSession.js';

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
    it('generates short codes without ambiguous characters', () => {
        for (let i = 0; i < 40; i++) {
            const code = generateRoomCode();
            expect(code).toHaveLength(ROOM_CODE_LENGTH);
            expect(isValidRoomCode(code)).toBe(true);
            expect(code).not.toMatch(/[0O1IL]/);
            for (const ch of code) {
                expect(ROOM_CODE_ALPHABET).toContain(ch);
            }
        }
    });

    it('normalizes and validates room codes', () => {
        expect(normalizeRoomCode(' ab-cd2 ')).toBe('ABCD2');
        expect(isValidRoomCode('ABCD2')).toBe(true);
        expect(isValidRoomCode('AB0D2')).toBe(false);
        expect(isValidRoomCode('ABC')).toBe(false);
        expect(isValidRoomCode('ABCDEF')).toBe(false);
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

        const code = await host.create('ABCD2');
        expect(code).toBe('ABCD2');
        expect(host.getState().status).toBe('waiting');

        const joined = await guest.join('abcd2');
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

            await host.create('KMN34');
            await guest.join('KMN34');
            await flushMicrotasks();
            expect(host.getState().status).toBe('connected');

            hub.simulateDisconnect('KMN34', 'guest');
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

            await host.create('PQRS4');
            await guest.join('PQRS4');
            await flushMicrotasks();

            hub.simulateDisconnect('PQRS4', 'guest');
            vi.advanceTimersByTime(4000);
            expect(host.getState().status).toBe('reconnecting');
            expect(host.getState().reconnectSecondsLeft).toBe(11);

            hub.simulateReconnect('PQRS4', 'guest');
            await flushMicrotasks();
            expect(host.getState().status).toBe('connected');
            expect(host.getState().reconnectSecondsLeft).toBe(0);

            // Advancing past original 15s must not end the session
            vi.advanceTimersByTime(20000);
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
        await host.create('TUVW5');

        hub.injectRawMessage('TUVW5', 'host', { type: 'hello', v: PROTOCOL_VERSION + 99 });
        expect(host.getState().status).toBe('ended');
        expect(host.getState().error).toBe(VERSION_MISMATCH_MESSAGE);

        const host2 = createOnlineSession({
            transport: hub.createTransport('host2'),
            getLocalRobot: makeDamagedRobot,
        });
        await host2.create('XYZ23');
        hub.injectRawMessage('XYZ23', 'host2', { type: 'hello', v: PROTOCOL_VERSION });
        hub.injectRawMessage('XYZ23', 'host2', {
            type: 'bot',
            v: PROTOCOL_VERSION,
            slots: { 'L-Arm': 'tool001', 'Rumpf': '<img src=x onerror=alert(1)>' },
        });
        expect(host2.getState().status).toBe('ended');
        expect(host2.getState().error).toBe(INVALID_BOT_MESSAGE);
        expect(host2.getState().remoteBot).toBeNull();
    });
});
