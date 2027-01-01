/**
 * Kurze Klänge aus der Web Audio API, ohne Audiodateien.
 * Ton darf das Spiel nie stören: Ohne Web Audio, ohne localStorage und bei jedem Fehler bleibt es stumm.
 */

import { isWinResult } from './battleEngine.js';

// Eigener Schlüssel, unabhängig vom Spielstand.
export const MUTE_STORAGE_KEY = 'roboArena_muted';
export const MAX_VOICES = 4;
const DUPLICATE_WINDOW_S = 0.04;
const MASTER_GAIN = 1.5;
// Abstand, damit Abschuss, Einschlag und Zerstörung desselben Ticks nacheinander hörbar sind.
const IMPACT_DELAY_S = 0.07;
const END_DELAY_S = 0.3;

const tone = (type, from, to, duration, peak, at = 0) => ({ wave: type, from, to, duration, peak, at });
const noise = (filter, from, to, duration, peak, at = 0) => ({ noise: filter, from, to, duration, peak, at });

// Die Spitzenwerte der Schichten eines Klangs bleiben zusammen bei höchstens 0,4.
export const SOUNDS = Object.freeze({
    attack_stich: { priority: 1, layers: [tone('square', 1500, 2400, 0.06, 0.12), noise('highpass', 4000, 6000, 0.05, 0.1)] },
    attack_schlag: { priority: 1, layers: [tone('triangle', 150, 80, 0.14, 0.24), noise('lowpass', 600, 200, 0.12, 0.14)] },
    attack_klinge: { priority: 1, layers: [noise('bandpass', 1800, 6500, 0.16, 0.34)] },
    attack_energie: { priority: 1, layers: [tone('sawtooth', 1100, 220, 0.16, 0.18)] },
    attack_explosiv: { priority: 1, layers: [noise('lowpass', 900, 120, 0.24, 0.26), tone('sine', 95, 40, 0.22, 0.14)] },
    hit: { priority: 2, layers: [tone('sine', 220, 60, 0.1, 0.28), noise('lowpass', 1800, 400, 0.05, 0.12)] },
    miss: { priority: 1, layers: [noise('bandpass', 1100, 300, 0.2, 0.38)] },
    destroyed: { priority: 3, layers: [noise('lowpass', 3500, 150, 0.45, 0.24), tone('square', 240, 45, 0.4, 0.14)] },
    countdown: { priority: 3, layers: [tone('sine', 660, 660, 0.12, 0.25)] },
    countdown_go: { priority: 3, layers: [tone('square', 990, 990, 0.25, 0.16)] },
    victory: {
        priority: 4,
        layers: [
            tone('triangle', 523, 523, 0.12, 0.3),
            tone('triangle', 659, 659, 0.12, 0.3, 0.12),
            tone('triangle', 784, 784, 0.12, 0.3, 0.24),
            tone('triangle', 1047, 1047, 0.3, 0.3, 0.36),
        ],
    },
    defeat: {
        priority: 4,
        layers: [
            tone('triangle', 392, 392, 0.18, 0.3),
            tone('triangle', 311, 311, 0.18, 0.3, 0.18),
            tone('triangle', 233, 185, 0.38, 0.3, 0.36),
        ],
    },
    draw: { priority: 4, layers: [tone('triangle', 440, 440, 0.16, 0.3), tone('triangle', 440, 440, 0.28, 0.3, 0.2)] },
    buy: { priority: 3, layers: [tone('sine', 880, 880, 0.08, 0.22), tone('sine', 1320, 1320, 0.14, 0.22, 0.08)] },
});

const ATTACK_SOUND_BY_CATEGORY = {
    Stich: 'attack_stich',
    Schlag: 'attack_schlag',
    Klinge: 'attack_klinge',
    Energie: 'attack_energie',
    Explosiv: 'attack_explosiv',
};

/** Klang zum Kampfergebnis (mapSimResultForSide oder 'surrender'); Aufgeben zählt als Niederlage. */
export function soundForResult(result) {
    if (result === 'draw') return 'draw';
    return isWinResult(result) ? 'victory' : 'defeat';
}

export function soundDuration(name) {
    return Math.max(...SOUNDS[name].layers.map((layer) => layer.at + layer.duration));
}

/** Übersetzt die Anzeige-Ereignisse eines Ticks (mapEventsToAnimations) in Klänge. */
export function soundsForAnimations(animations, sim) {
    const sounds = [];
    for (const anim of animations || []) {
        if (anim.type === 'attack') {
            const category = sim?.sides?.[anim.side]?.parts?.[anim.slot]?.category;
            sounds.push({ name: ATTACK_SOUND_BY_CATEGORY[category] || 'attack_schlag', delay: 0 });
        } else if (anim.type === 'hit') {
            sounds.push({ name: 'hit', delay: IMPACT_DELAY_S });
        } else if (anim.type === 'dodge') {
            sounds.push({ name: 'miss', delay: IMPACT_DELAY_S });
        } else if (anim.type === 'part_destroyed') {
            sounds.push({ name: 'destroyed', delay: IMPACT_DELAY_S * 2 });
        }
    }
    return sounds;
}

/** Linear bis 0,7, darüber weich; nie lauter als 0,95. Dient als Begrenzer. */
export function createLimiterCurve(length = 2049) {
    const knee = 0.7;
    const room = 0.25;
    return Float32Array.from({ length }, (_, i) => {
        const x = (i / (length - 1)) * 2 - 1;
        const level = Math.abs(x);
        const limited = level <= knee ? level : knee + room * Math.tanh((level - knee) / room);
        return Math.sign(x) * limited;
    });
}

export function createOutput(ctx) {
    const master = ctx.createGain();
    master.gain.value = MASTER_GAIN;
    const limiter = ctx.createWaveShaper();
    limiter.curve = createLimiterCurve();
    master.connect(limiter);
    limiter.connect(ctx.destination);
    return master;
}

const noiseBuffers = new WeakMap();

function noiseBuffer(ctx) {
    let buffer = noiseBuffers.get(ctx);
    if (!buffer) {
        buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        // Fester Startwert: Jede Aufnahme klingt gleich.
        let seed = 12345;
        for (let i = 0; i < data.length; i++) {
            seed = (seed * 48271) % 2147483647;
            data[i] = (seed / 2147483647) * 2 - 1;
        }
        noiseBuffers.set(ctx, buffer);
    }
    return buffer;
}

/** Legt die Knoten eines Klangs ab `when` an. Läuft in AudioContext und OfflineAudioContext. */
export function scheduleSound(ctx, destination, name, when) {
    const output = ctx.createGain();
    output.connect(destination);

    const sources = SOUNDS[name].layers.map((layer) => {
        const start = when + layer.at;
        const end = start + layer.duration;
        const envelope = ctx.createGain();
        envelope.gain.setValueAtTime(0.0001, start);
        envelope.gain.linearRampToValueAtTime(layer.peak, start + 0.005);
        envelope.gain.exponentialRampToValueAtTime(0.0001, end);
        envelope.connect(output);

        let source;
        let frequency;
        if (layer.noise) {
            source = ctx.createBufferSource();
            source.buffer = noiseBuffer(ctx);
            const filter = ctx.createBiquadFilter();
            filter.type = layer.noise;
            frequency = filter.frequency;
            source.connect(filter);
            filter.connect(envelope);
        } else {
            source = ctx.createOscillator();
            source.type = layer.wave;
            frequency = source.frequency;
            source.connect(envelope);
        }
        frequency.setValueAtTime(layer.from, start);
        frequency.exponentialRampToValueAtTime(layer.to, end);

        // Für Tests: macht am echten AudioContext sichtbar, welcher Klang startet.
        source.soundName = name;
        source.start(start);
        source.stop(end + 0.01);
        return source;
    });

    return { output, sources };
}

function defaultStorage() {
    try {
        return globalThis.localStorage ?? null;
    } catch {
        return null;
    }
}

export function createAudioService({
    storage = defaultStorage(),
    AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext,
    doc = globalThis.document,
} = {}) {
    let muted = false;
    try {
        muted = storage?.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
        // Blockierter Speicher: Einstellung gilt nur für diesen Besuch.
    }
    let ctx = null;
    let output = null;
    let voices = [];

    const isHidden = () => Boolean(doc?.hidden);

    function stopVoice(voice) {
        voice.output.disconnect();
        voice.sources.forEach((source) => source.stop());
    }

    function stopAll() {
        voices.forEach(stopVoice);
        voices = [];
    }

    /** Aus einer Nutzereingabe aufrufen: Browser erlauben Ton erst danach. */
    function unlock() {
        if (muted || isHidden() || !AudioContextClass) return;
        try {
            if (!ctx) {
                ctx = new AudioContextClass();
                output = createOutput(ctx);
            }
            if (ctx.state !== 'running') ctx.resume()?.catch(() => {});
        } catch {
            ctx = null;
            AudioContextClass = null;
        }
    }

    function play(name, delay = 0) {
        // Ein angehaltener Kontext würde Klänge sammeln und später auf einmal abspielen.
        if (muted || isHidden() || ctx?.state !== 'running' || !SOUNDS[name]) return false;
        try {
            const now = ctx.currentTime;
            const start = now + delay;
            voices = voices.filter((voice) => voice.end > now);
            if (voices.some((v) => v.name === name && Math.abs(v.start - start) < DUPLICATE_WINDOW_S)) return false;

            const { priority } = SOUNDS[name];
            if (voices.length >= MAX_VOICES) {
                // Bei gleicher Priorität weicht die älteste Stimme.
                const weakest = voices.reduce((low, v) => (v.priority < low.priority ? v : low));
                if (weakest.priority > priority) return false;
                stopVoice(weakest);
                voices = voices.filter((v) => v !== weakest);
            }
            voices.push({
                name,
                priority,
                start,
                end: start + soundDuration(name),
                ...scheduleSound(ctx, output, name, start),
            });
            return true;
        } catch {
            return false;
        }
    }

    function setMuted(value) {
        muted = Boolean(value);
        try {
            storage?.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
        } catch {
            // Siehe oben.
        }
        try {
            if (muted) stopAll();
            else unlock();
        } catch {
            voices = [];
        }
    }

    function handleVisibilityChange() {
        try {
            if (isHidden()) {
                stopAll();
                ctx?.suspend()?.catch(() => {});
            } else if (!muted) {
                ctx?.resume()?.catch(() => {});
            }
        } catch {
            voices = [];
        }
    }

    return {
        unlock,
        play,
        setMuted,
        handleVisibilityChange,
        isMuted: () => muted,
        playBattle(animations, sim) {
            soundsForAnimations(animations, sim).forEach(({ name, delay }) => play(name, delay));
        },
        playResult(result) {
            play(soundForResult(result), END_DELAY_S);
        },
        /** Bindet Freischaltung und Tab-Wechsel an das Dokument. */
        attach() {
            ['pointerup', 'touchend', 'click', 'keydown'].forEach((type) => doc?.addEventListener(type, unlock, true));
            doc?.addEventListener('visibilitychange', handleVisibilityChange);
        },
    };
}
