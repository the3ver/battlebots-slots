import { describe, it, expect } from 'vitest';
import {
    createAudioService, createLimiterCurve, soundsForAnimations, soundDuration,
    SOUNDS, MAX_VOICES, MUTE_STORAGE_KEY,
} from '../js/services/audio.js';
import { mapSimResultForSide } from '../js/services/battleSim.js';
import { ALL_PARTS } from '../js/data/parts.js';

function createStorageMock() {
    const store = new Map();
    return { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); } };
}

function createFakeContextClass() {
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
    const node = (extra = {}) => ({ connect() {}, disconnect() {}, ...extra });
    const instances = [];
    class FakeContext {
        constructor() {
            this.state = 'running';
            this.currentTime = 0;
            this.sampleRate = 100;
            this.destination = node();
            this.started = [];
            this.stopped = new Set();
            instances.push(this);
        }
        source(extra) {
            const ctx = this;
            const src = node({
                ...extra,
                start() { ctx.started.push(src.soundName); },
                stop(at) { if (at === undefined) ctx.stopped.add(src.soundName); },
            });
            return src;
        }
        createOscillator() { return this.source({ frequency: param() }); }
        createBufferSource() { return this.source({}); }
        createGain() { return node({ gain: param() }); }
        createBiquadFilter() { return node({ frequency: param() }); }
        createWaveShaper() { return node(); }
        createBuffer(_c, length) { const data = new Float32Array(length); return { getChannelData: () => data }; }
        resume() { this.state = 'running'; return Promise.resolve(); }
        suspend() { this.state = 'suspended'; return Promise.resolve(); }
    }
    return { FakeContext, instances };
}

function setup({ storage = createStorageMock(), doc = { hidden: false } } = {}) {
    const { FakeContext, instances } = createFakeContextClass();
    const audio = createAudioService({ storage, AudioContextClass: FakeContext, doc });
    return { audio, instances, storage, doc, heard: () => [...new Set(instances.flatMap((c) => c.started))] };
}

describe('Ton', () => {
    it('erzeugt den AudioContext erst bei einer Nutzereingabe', () => {
        const { audio, instances } = setup();
        expect(audio.play('hit')).toBe(false);
        expect(instances).toHaveLength(0);
        audio.unlock();
        audio.unlock();
        expect(instances).toHaveLength(1);
        expect(audio.play('hit')).toBe(true);
    });

    it('stumm: kein Kontext, kein Klang, Einstellung im eigenen Schlüssel', () => {
        const { audio, instances, storage, heard } = setup();
        audio.unlock();
        audio.setMuted(true);
        expect(audio.play('victory')).toBe(false);
        expect(heard()).toEqual([]);
        expect(storage.getItem(MUTE_STORAGE_KEY)).toBe('1');

        const reloaded = setup({ storage });
        expect(reloaded.audio.isMuted()).toBe(true);
        reloaded.audio.unlock();
        expect(reloaded.instances).toHaveLength(0);
        reloaded.audio.setMuted(false);
        expect(reloaded.instances).toHaveLength(1);
        expect(instances).toHaveLength(1);
    });

    it('läuft mit blockiertem Speicher und ohne Web Audio weiter', () => {
        const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
        const { audio } = setup({ storage: blocked });
        expect(() => audio.setMuted(true)).not.toThrow();
        expect(audio.isMuted()).toBe(true);

        const silent = createAudioService({ storage: null, AudioContextClass: undefined, doc: undefined });
        expect(() => { silent.attach(); silent.unlock(); silent.setMuted(false); silent.playResult('win'); }).not.toThrow();
        expect(silent.play('hit')).toBe(false);

        const Broken = class { constructor() { throw new Error('no audio device'); } };
        const broken = createAudioService({ storage: null, AudioContextClass: Broken, doc: { hidden: false } });
        expect(() => broken.unlock()).not.toThrow();
        expect(broken.play('hit')).toBe(false);
    });

    it('schweigt im Hintergrund-Tab und spielt danach wieder', () => {
        const { audio, doc, instances } = setup();
        audio.unlock();
        doc.hidden = true;
        audio.handleVisibilityChange();
        expect(instances[0].state).toBe('suspended');
        expect(audio.play('hit')).toBe(false);
        doc.hidden = false;
        audio.handleVisibilityChange();
        expect(audio.play('hit')).toBe(true);
    });

    it(`hält höchstens ${MAX_VOICES} Stimmen; wichtige Klänge verdrängen die ältesten unwichtigen`, () => {
        const { audio, instances } = setup();
        audio.unlock();
        const ctx = instances[0];
        for (const name of ['attack_stich', 'attack_schlag', 'attack_klinge', 'attack_energie']) {
            expect(audio.play(name)).toBe(true);
        }
        expect(audio.play('miss')).toBe(true);
        expect([...ctx.stopped]).toEqual(['attack_stich']);
        expect(audio.play('victory')).toBe(true);
        expect([...ctx.stopped]).toEqual(['attack_stich', 'attack_schlag']);

        for (const name of ['defeat', 'destroyed', 'buy']) audio.play(name);
        expect(audio.play('hit')).toBe(false);

        ctx.currentTime = 10;
        expect(audio.play('hit')).toBe(true);
    });

    it('spielt denselben Klang nicht doppelt zur selben Zeit', () => {
        const { audio } = setup();
        audio.unlock();
        expect(audio.play('hit')).toBe(true);
        expect(audio.play('hit')).toBe(false);
    });

    it('leitet aus den Anzeige-Ereignissen Klänge je Waffenkategorie ab', () => {
        const sim = { sides: { a: { parts: { 'L-Arm': { category: 'Energie' }, 'R-Arm': { category: 'Klinge' } } } } };
        const names = soundsForAnimations([
            { type: 'attack', side: 'a', slot: 'L-Arm' },
            { type: 'hit', side: 'b', slot: 'Rumpf' },
            { type: 'attack', side: 'a', slot: 'R-Arm' },
            { type: 'dodge', side: 'b', slot: 'Rumpf' },
            { type: 'part_destroyed', side: 'b', slot: 'Rumpf' },
            { type: 'heal', side: 'a', slot: 'Rumpf' },
        ], sim).map((s) => s.name);
        expect(names).toEqual(['attack_energie', 'hit', 'attack_klinge', 'miss', 'destroyed']);
    });

    it('hat für jedes Kampfergebnis den passenden Klang', () => {
        const outcomes = [null, 'a', 'b'].flatMap((winner) =>
            ['destroyed', 'tko', 'torso'].map((reason) => mapSimResultForSide({ winner, reason }, 'a')));
        const expected = {
            draw: 'draw',
            win: 'victory', win_tko: 'victory', win_torso: 'victory',
            loss: 'defeat', loss_tko: 'defeat', loss_torso: 'defeat',
            surrender: 'defeat', // kommt nicht aus der Simulation, sondern vom Knopf
        };
        expect(new Set([...outcomes, 'surrender'])).toEqual(new Set(Object.keys(expected)));
        for (const [result, sound] of Object.entries(expected)) {
            const { audio, heard } = setup();
            audio.unlock();
            audio.playResult(result);
            expect(heard(), result).toEqual([sound]);
        }
    });

    it('hat für jede Waffenkategorie aus ALL_PARTS einen eigenen Angriffsklang', () => {
        const categories = [...new Set(ALL_PARTS.filter((p) => p.type === 'Waffe').map((p) => p.category))];
        const sounds = categories.map((category) => {
            const sim = { sides: { a: { parts: { 'L-Arm': { category } } } } };
            return soundsForAnimations([{ type: 'attack', side: 'a', slot: 'L-Arm' }], sim)[0].name;
        });
        // Eine Kategorie ohne Eintrag liefe auf den Rückfall und teilte sich den Klang mit 'Schlag'.
        expect(new Set(sounds).size, sounds.join(', ')).toBe(categories.length);
    });

    it('bleibt kurz und leise genug', () => {
        for (const [name, sound] of Object.entries(SOUNDS)) {
            expect(soundDuration(name), name).toBeLessThanOrEqual(0.8);
            for (const at of sound.layers.map((l) => l.at)) {
                const overlapping = sound.layers.filter((l) => l.at <= at && at < l.at + l.duration);
                expect(overlapping.reduce((sum, l) => sum + l.peak, 0), name).toBeLessThanOrEqual(0.4 + 1e-9);
            }
        }
        const curve = createLimiterCurve();
        expect(Math.max(...curve.map(Math.abs))).toBeLessThan(0.95);
        expect(curve[(curve.length - 1) / 2]).toBe(0);
    });
});
