// Hörprobe: rendert alle Klänge aus js/services/audio.js nacheinander in eine WAV-Datei.
// Aufruf: node scripts/render-sounds.mjs <zielordner>
// Exit 1, wenn die Hörprobe oder die lauteste Überlagerung übersteuert.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { startServer } from './static-server.mjs';

const RATE = 48000;
const PAUSE_S = 0.6;
const MAX_PEAK = 0.99;

const outDir = process.argv[2];
if (!outDir) {
    console.error('Aufruf: node scripts/render-sounds.mjs <zielordner>');
    process.exit(2);
}

const { server, origin } = await startServer();
const browser = await chromium.launch();
let result;
try {
    const page = await browser.newPage();
    // Leeres Dokument vom eigenen Server, damit das Modul ohne Spielstart geladen wird.
    await page.goto(`${origin}/package.json`);
    result = await page.evaluate(async ({ rate, pause }) => {
        const { SOUNDS, MAX_VOICES, soundDuration, scheduleSound, createOutput } = await import('/js/services/audio.js');

        async function render(entries, length) {
            const ctx = new OfflineAudioContext(1, Math.ceil(length * rate), rate);
            const output = createOutput(ctx);
            entries.forEach(({ name, at }) => scheduleSound(ctx, output, name, at));
            return (await ctx.startRendering()).getChannelData(0);
        }
        const peakOf = (samples) => samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);

        let cursor = 0.2;
        const timeline = Object.keys(SOUNDS).map((name) => {
            const entry = { name, at: cursor, duration: soundDuration(name) };
            cursor += entry.duration + pause;
            return entry;
        });
        const samples = await render(timeline, cursor);
        for (const entry of timeline) {
            entry.peak = peakOf(samples.subarray(Math.floor(entry.at * rate), Math.ceil((entry.at + entry.duration) * rate)));
        }

        const names = Object.keys(SOUNDS);
        const loudest = [...timeline].sort((a, b) => b.peak - a.peak).slice(0, MAX_VOICES);
        const stackPeak = peakOf(await render(loudest.map(({ name }) => ({ name, at: 0 })), 1));
        // Auch ohne Stimmenbegrenzung hält der Begrenzer den Pegel.
        const allPeak = peakOf(await render(names.map((name) => ({ name, at: 0 })), 1));

        const pcm = new Int16Array(samples.length);
        samples.forEach((v, i) => { pcm[i] = Math.round(Math.max(-1, Math.min(1, v)) * 32767); });
        const bytes = new Uint8Array(pcm.buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        return { timeline, peak: peakOf(samples), stackPeak, allPeak, pcm: btoa(binary) };
    }, { rate: RATE, pause: PAUSE_S });
} finally {
    await browser.close();
    server.close();
}

function wav(pcm) {
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + pcm.length, 4);
    header.write('WAVEfmt ', 8);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20); // PCM
    header.writeUInt16LE(1, 22); // mono
    header.writeUInt32LE(RATE, 24);
    header.writeUInt32LE(RATE * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([header, pcm]);
}

const list = [
    ...result.timeline.map((e) => `${e.at.toFixed(2).padStart(6)} s  ${e.name.padEnd(16)} ${e.duration.toFixed(2)} s  Spitze ${e.peak.toFixed(2)}`),
    '',
    `Spitze Hörprobe: ${result.peak.toFixed(3)}`,
    `Spitze der lautesten Stimmen gleichzeitig: ${result.stackPeak.toFixed(3)}`,
    `Spitze aller Klänge gleichzeitig: ${result.allPeak.toFixed(3)}`,
].join('\n');

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'battlebots-klaenge.wav'), wav(Buffer.from(result.pcm, 'base64')));
await writeFile(join(outDir, 'battlebots-klaenge.txt'), `${list}\n`);
console.log(list);

const silent = result.timeline.filter((e) => e.peak < 0.02);
if (silent.length || Math.max(result.peak, result.stackPeak, result.allPeak) >= MAX_PEAK) {
    console.error(`Fehler: ${silent.length ? `stumm: ${silent.map((e) => e.name).join(', ')}` : 'übersteuert'}`);
    process.exit(1);
}
