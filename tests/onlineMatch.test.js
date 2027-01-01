import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createOnlineMatch, STALL_LIMIT_MS, PAUSE_BUDGET_MS, ABORT_MESSAGES } from '../js/net/onlineMatch.js';
import { createOnlineSession } from '../js/net/onlineSession.js';
import { createMemoryTransportHub } from '../js/net/testTransport.js';
import { checksumState } from '../js/net/lockstep.js';
import { ALL_PARTS } from '../js/data/parts.js';
import { describeOnlineResult } from '../js/ui/resultText.js';

const part = (id) => ({ ...ALL_PARTS.find((p) => p.id === id), instanceId: id, currentHP: 1 });
const STRONG = { 'L-Arm': part('wpn014'), 'R-Arm': part('wpn015'), Rumpf: part('arm004'), Beine: null, Energie: part('pwr004') };
const WEAK = { 'L-Arm': part('wpn001'), 'R-Arm': null, Rumpf: part('arm001'), Beine: part('leg001'), Energie: null };

let hub;
let players;

/** sessionStorage eines Tabs: übersteht das Neuladen. */
function memoryStorage() {
    const values = new Map();
    return {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: (key) => values.delete(key),
    };
}

async function createPlayer(name, robot, storage = memoryStorage()) {
    const doc = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
    const eventTarget = new EventTarget();
    const transport = hub.createTransport(name);
    const session = createOnlineSession({
        transport, getLocalRobot: () => robot, doc, eventTarget, storage,
    });
    const player = { name, session, doc, ends: [], seeds: [], eventTarget, storage, robot };
    player.match = createOnlineMatch({
        session,
        isHidden: () => doc.visibilityState === 'hidden',
        onStart: (battle) => player.seeds.push(battle.sim.seed),
        onEnd: (outcome) => player.ends.push(outcome),
    });
    return player;
}

/** Seite neu laden und mit dem vorbelegten Raumcode wieder beitreten. */
async function reload(i, code) {
    const old = players[i];
    old.eventTarget.dispatchEvent(new Event('pagehide'));
    old.match.dispose();
    players[i] = await createPlayer(`${old.name}-neu`, old.robot, old.storage);
    await run(1000);
    await players[i].session.join(code);
    await run(500);
}

const run = (ms) => vi.advanceTimersByTimeAsync(ms);
const attack = (player) => ['L-Arm', 'R-Arm'].forEach((slot) => player.match.press({ type: 'attack', slot }));

/** Beide greifen an, bis beide ein Ergebnis haben. */
async function fightToEnd(maxMs = 120000) {
    for (let t = 0; t < maxMs && players.some((p) => p.match.phase === 'fight'); t += 200) {
        players.forEach(attack);
        await run(200);
    }
}

async function connect(hostRobot = STRONG, guestRobot = WEAK) {
    players = [await createPlayer('host', hostRobot), await createPlayer('guest', guestRobot)];
    const code = await players[0].session.create();
    await players[1].session.join(code);
    await run(100);
    return code;
}

async function startFight() {
    players.forEach((p) => p.match.ready());
    await run(100);
    players.forEach((p) => p.match.countdownDone());
    await run(500);
}

const results = () => players.map((p) => p.ends.at(-1)?.result);

beforeEach(() => {
    vi.useFakeTimers();
    hub = createMemoryTransportHub();
});

afterEach(() => {
    players?.forEach((p) => {
        p.match.dispose();
        p.session.leave();
    });
    vi.useRealTimers();
});

describe('Online-Kampf', () => {
    it('startet erst, wenn beide bereit sind, und endet auf beiden Seiten gleich', async () => {
        await connect();
        players[0].match.ready();
        await run(2000);
        expect(players.map((p) => p.match.phase)).toEqual(['lobby', 'lobby']);
        expect(players[1].match.getInfo().peerReady).toBe(true);

        players[1].match.ready();
        await run(100);
        expect(players.map((p) => p.match.phase)).toEqual(['countdown', 'countdown']);
        expect(players[0].seeds).toEqual(players[1].seeds);
        const [host, guest] = players.map((p) => p.match.battle);
        expect([host.ownSide, guest.ownSide].sort()).toEqual(['a', 'b']);
        expect(host.sim).toEqual(guest.sim);
        // Voll repariert, obwohl die gespeicherten Teile 1 HP haben.
        expect(host.sim.sides.b.parts.Rumpf.currentHP).toBe(host.sim.sides.b.parts.Rumpf.stats.hp);

        players.forEach((p) => p.match.countdownDone());
        await fightToEnd();
        expect(results().map((r) => r.split('_')[0])).toEqual(['win', 'loss']);
        expect(checksumState(host.sim)).toBe(checksumState(guest.sim));
        expect(STRONG['L-Arm'].currentHP).toBe(1);
    });

    it('Revanche braucht beide und beginnt mit neuem Seed', async () => {
        await connect();
        await startFight();
        await fightToEnd();
        players[1].match.ready();
        await run(1000);
        expect(players.map((p) => p.match.phase)).toEqual(['over', 'over']);
        players[0].match.ready();
        await run(100);
        expect(players.map((p) => p.match.phase)).toEqual(['countdown', 'countdown']);
        expect(players[0].seeds).toEqual(players[1].seeds);
        expect(players[0].seeds[1]).not.toBe(players[0].seeds[0]);
        players.forEach((p) => p.match.countdownDone());
        await fightToEnd();
        expect(players.map((p) => p.ends.length)).toEqual([2, 2]);
    });

    it('Aufgeben zählt als Niederlage', async () => {
        await connect();
        await startFight();
        players[0].match.surrender();
        await run(1000);
        expect(players.map((p) => p.ends)).toEqual([
            [{ result: 'loss', surrendered: true }],
            [{ result: 'win', surrendered: true }],
        ]);
    });

    it('beide geben im selben Tick auf: Unentschieden, weil beide aufgegeben haben', async () => {
        await connect();
        await startFight();
        players.forEach((p) => p.match.surrender());
        await run(1000);
        for (const p of players) {
            const { result, surrendered } = p.ends.at(-1);
            expect(describeOnlineResult(result, surrendered, p.match.battle.sim))
                .toMatchObject({ title: '🤝 Unentschieden', reason: 'Beide haben aufgegeben' });
        }
    });

    it('ein erneut gezogener eigener Beitrag hängt die Revanche nicht auf', async () => {
        await connect();
        const draws = [[5, 5, 9], [6, 8]];
        players.forEach((p, i) => {
            p.match.dispose();
            p.match = createOnlineMatch({ session: p.session, randomUint32: () => draws[i].shift() });
        });
        await startFight();
        players[0].match.surrender();
        await run(1000);
        players.forEach((p) => p.match.ready());
        await run(1000);
        expect(players.map((p) => p.match.phase)).toEqual(['countdown', 'countdown']);
    });

    it('ein verlorenes abort wird auch nach "Revanche" wiederholt', async () => {
        await connect();
        const send = players[0].session.send;
        let losing = true;
        players[0].session.send = (packet) => (losing && packet.type === 'abort' ? true : send(packet));
        players[0].match.dispose();
        players[0].match = createOnlineMatch({ session: players[0].session });
        await startFight();
        const { id } = players[0].match.battle;
        players[1].session.send({ type: 'in', r: id, s: 999, p: false, f: 1, i: [9999], k: 0 });
        await run(20);
        expect(players.map((p) => p.match.phase)).toEqual(['over', 'fight']);
        players[0].match.ready();
        losing = false;
        await run(1000);
        expect(players[1].ends).toEqual([{ result: null, message: ABORT_MESSAGES.invalid }]);
    });

    it('im Countdown gehen neben "ready" auch Eingaben raus', async () => {
        await connect();
        const sent = [];
        const send = players[0].session.send;
        players[0].session.send = (packet) => (sent.push(packet.type), send(packet));
        players[0].match.dispose();
        players[0].match = createOnlineMatch({ session: players[0].session });
        // Der Gegner antwortet nach seinem "ready" nicht mehr.
        players[0].match.ready();
        players[1].session.send({ type: 'ready', n: 12 });
        await run(1000);
        expect(players[0].match.phase).toBe('countdown');
        expect(sent.filter((type) => type === 'in').length).toBeGreaterThan(2);
    });

    it('ohne Waffe gibt es kein Bereit', async () => {
        await connect(STRONG, { ...WEAK, 'L-Arm': null });
        expect(players.map((p) => p.match.getInfo().canReady)).toEqual([false, false]);
        expect(players[0].match.getInfo().missingWeapon).toBe(true);
    });

    it('Abbruch und Rückkehr in 15 s: derselbe Kampf läuft weiter', async () => {
        const code = await connect();
        await startFight();
        hub.simulateDisconnect(code, 'guest');
        await run(100);
        const tick = players[0].match.battle.sim.tick;
        await run(5000);
        expect(players[0].match.getInfo().wait.kind).toBe('reconnect');
        expect(players[0].match.battle.sim.tick).toBe(tick);
        hub.simulateReconnect(code, 'guest');
        await run(2000);
        expect(players[0].match.battle.sim.tick).toBeGreaterThan(tick);
        await fightToEnd();
        expect(results().map((r) => r.split('_')[0])).toEqual(['win', 'loss']);
    });

    it('Abbruch ohne Rückkehr: Ende ohne Wertung', async () => {
        const code = await connect();
        await startFight();
        hub.simulateDisconnect(code, 'guest');
        await run(30000);
        expect(results()).toEqual([null, null]);
        expect(players[0].ends).toHaveLength(1);
    });

    it('Tab im Hintergrund pausiert beide und geht danach weiter', async () => {
        await connect();
        await startFight();
        players[1].doc.visibilityState = 'hidden';
        players[1].match.visibilityChanged();
        await run(100);
        const ticks = players.map((p) => p.match.battle.sim.tick);
        await run(30000);
        expect(players.map((p) => p.match.battle.sim.tick)).toEqual(ticks);
        expect(players[0].match.getInfo().wait.kind).toBe('peer-paused');
        players[1].doc.visibilityState = 'visible';
        players[1].match.visibilityChanged();
        await fightToEnd();
        expect(results().map((r) => r.split('_')[0])).toEqual(['win', 'loss']);
    });

    it('eine Pause über der Höchstdauer endet ohne Wertung', async () => {
        await connect();
        await startFight();
        players[1].doc.visibilityState = 'hidden';
        players[1].match.visibilityChanged();
        await run(STALL_LIMIT_MS + 1000);
        expect(results()).toEqual([null, null]);
        expect(players[0].ends[0].message).toBe(ABORT_MESSAGES.stall);
    });

    it('viele kurze Pausen erschöpfen das Gesamtbudget', async () => {
        await connect(WEAK, WEAK);
        await startFight();
        const pause = async (hidden, ms) => {
            players[1].doc.visibilityState = hidden ? 'hidden' : 'visible';
            players[1].match.visibilityChanged();
            await run(ms);
        };
        for (let i = 0; i < Math.ceil(PAUSE_BUDGET_MS / 45000); i++) {
            await pause(true, 45000);
            await pause(false, 500);
        }
        expect(results()).toEqual([null, null]);
    });

    it('verfälschte Prüfsumme: Meldung und Ende ohne Wertung auf beiden Seiten', async () => {
        await connect(WEAK, WEAK);
        const send = players[1].session.send;
        players[1].session.send = (packet) => send(packet.c ? { ...packet, c: [packet.c[0], packet.c[1] ^ 1] } : packet);
        players[1].match.dispose();
        players[1].match = createOnlineMatch({ session: players[1].session, onEnd: (o) => players[1].ends.push(o) });
        await startFight();
        await run(3000);
        expect(players.map((p) => p.ends)).toEqual([
            [{ result: null, message: ABORT_MESSAGES.mismatch }],
            [{ result: null, message: ABORT_MESSAGES.mismatch }],
        ]);
    });

    it('unerlaubte Eingaben beenden den Kampf ohne Wertung', async () => {
        await connect();
        await startFight();
        const { id } = players[0].match.battle;
        players[1].session.send({ type: 'in', r: id, s: 999, p: false, f: 1, i: [9999], k: 0 });
        await run(100);
        expect(players[0].ends).toEqual([{ result: null, message: ABORT_MESSAGES.invalid }]);
    });

    it('eine Flut von Nachrichten wird begrenzt', async () => {
        await connect();
        await startFight();
        for (let i = 0; i < 2000; i++) players[1].session.send({ type: 'unsinn' });
        await run(100);
        expect(players[0].ends).toEqual([{ result: null, message: ABORT_MESSAGES.invalid }]);
    });

    it.each([['Gastgeber', 0], ['Gast', 1]])('%s lädt neu, tritt wieder bei: Kampf und Revanche laufen durch', async (_, i) => {
        const code = await connect();
        await startFight();
        await reload(i, code);
        expect(players[1 - i].ends.at(-1)).toEqual({ result: null, message: ABORT_MESSAGES.reload });

        for (let round = 0; round < 2; round++) {
            await startFight();
            const [one, two] = players.map((p) => p.match.battle);
            expect([one.ownSide, two.ownSide].sort()).toEqual(['a', 'b']);
            expect(one.sim.seed).toBe(two.sim.seed);
            await fightToEnd();
            expect(results().map((r) => r?.split('_')[0]).sort()).toEqual(['loss', 'win']);
        }
    });

    it('gleiche Seed-Beiträge: beide ziehen neu, statt dieselbe Seite zu nehmen', async () => {
        await connect();
        const draws = [[7, 11], [7, 12]];
        players.forEach((p, i) => {
            p.match.dispose();
            p.match = createOnlineMatch({ session: p.session, randomUint32: () => draws[i].shift() });
        });
        players.forEach((p) => p.match.ready());
        await run(1000);
        expect(players.map((p) => p.match.phase)).toEqual(['countdown', 'countdown']);
        expect(players.map((p) => p.match.battle.ownSide)).toEqual(['a', 'b']);
    });

    it('kurze Pausen im Wechsel zählen zum Gesamtbudget', async () => {
        await connect(WEAK, WEAK);
        await startFight();
        const pause = async (hidden, ms) => {
            players[1].doc.visibilityState = hidden ? 'hidden' : 'visible';
            players[1].match.visibilityChanged();
            await run(ms);
        };
        // 400 ms versteckt, 100 ms sichtbar: 180 s Pause sind nach 225 s erreicht.
        for (let i = 0; i < 520 && players[0].ends.length === 0; i++) {
            await pause(true, 400);
            await pause(false, 100);
        }
        expect(players[0].ends).toEqual([{ result: null, message: ABORT_MESSAGES.stall }]);
    }, 30000);

    it('Netzschwanken zählt nicht zum Pausenbudget', async () => {
        await connect(WEAK, WEAK);
        const send = players[1].session.send;
        let held = [];
        let holding = false;
        players[1].session.send = (packet) => (holding ? held.push(packet) : send(packet));
        players[1].match.dispose();
        players[1].match = createOnlineMatch({ session: players[1].session });
        await startFight();
        // Immer wieder 400 ms Funkloch, zusammen weit über 180 s Laufzeit.
        for (let i = 0; i < 600; i++) {
            holding = true;
            await run(400);
            holding = false;
            held.forEach(send);
            held = [];
            await run(100);
        }
        expect(players[0].ends).toEqual([]);
    }, 30000);

    it('meldet die noch nicht ausgeführten eigenen Eingaben', async () => {
        await connect();
        await startFight();
        players[0].match.press({ type: 'dash' });
        expect(players[0].match.pendingActions()).toEqual([{ type: 'dash' }]);
    });

    it('Gegner verlässt den Raum: Ende ohne Wertung', async () => {
        await connect();
        await startFight();
        players[1].session.leave();
        await run(100);
        expect(players[0].ends).toEqual([{ result: null, message: 'Gegner hat den Raum verlassen.' }]);
    });
});
