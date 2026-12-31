import { describe, it, expect, vi } from 'vitest';
import { createAutoSaver, resolveStartupSave, SAVE_ERROR_MESSAGE } from '../js/services/autoSave.js';

describe('AutoSave Coordinator (js/services/autoSave.js)', () => {
    it('persists player data and reports success without triggering error callback', () => {
        const save = vi.fn(() => true);
        const onSaveError = vi.fn();
        const autoSaver = createAutoSaver({ save, onSaveError });

        const player = { credits: 150, inventory: [], tools: [], robot: {} };
        const res = autoSaver.persist(player);

        expect(save).toHaveBeenCalledWith(player);
        expect(res).toEqual({ saved: true, notified: false });
        expect(onSaveError).not.toHaveBeenCalled();
        expect(autoSaver.hasNotifiedError()).toBe(false);
    });

    it('notifies once when saving fails (storage full or blocked) and suppresses repeated errors', () => {
        const save = vi.fn(() => false);
        const onSaveError = vi.fn();
        const autoSaver = createAutoSaver({ save, onSaveError });
        const player = { credits: 100 };

        const first = autoSaver.persist(player);
        const second = autoSaver.persist(player);
        const third = autoSaver.persist(player);

        expect(first).toEqual({ saved: false, notified: true });
        expect(second).toEqual({ saved: false, notified: false });
        expect(third).toEqual({ saved: false, notified: false });
        expect(onSaveError).toHaveBeenCalledTimes(1);
        expect(onSaveError).toHaveBeenCalledWith(SAVE_ERROR_MESSAGE);
    });

    it('resets error notification flag after a subsequent successful save', () => {
        let shouldSucceed = false;
        const save = vi.fn(() => shouldSucceed);
        const onSaveError = vi.fn();
        const autoSaver = createAutoSaver({ save, onSaveError });

        autoSaver.persist({ credits: 100 });
        expect(onSaveError).toHaveBeenCalledTimes(1);

        shouldSucceed = true;
        expect(autoSaver.persist({ credits: 120 })).toEqual({ saved: true, notified: false });
        expect(autoSaver.hasNotifiedError()).toBe(false);

        shouldSucceed = false;
        expect(autoSaver.persist({ credits: 140 })).toEqual({ saved: false, notified: true });
        expect(onSaveError).toHaveBeenCalledTimes(2);
    });

    it('suspends saving while paused (corrupted-kept) and resumes saving after resume()', () => {
        const save = vi.fn(() => true);
        const onSaveError = vi.fn();
        const autoSaver = createAutoSaver({ save, onSaveError });

        expect(autoSaver.isPaused()).toBe(false);
        autoSaver.pause();
        expect(autoSaver.isPaused()).toBe(true);

        const pausedResult = autoSaver.persist({ credits: 80 });
        expect(pausedResult).toEqual({ saved: false, notified: false, paused: true });
        expect(save).not.toHaveBeenCalled();
        expect(onSaveError).not.toHaveBeenCalled();

        autoSaver.resume();
        expect(autoSaver.isPaused()).toBe(false);

        const resumedResult = autoSaver.persist({ credits: 60 });
        expect(resumedResult).toEqual({ saved: true, notified: false });
        expect(save).toHaveBeenCalledTimes(1);
        expect(save).toHaveBeenCalledWith({ credits: 60 });
    });
});

describe('Startup Save Resolution (resolveStartupSave)', () => {
    it('starts fresh when no saved game exists', async () => {
        const confirmResetCorrupted = vi.fn();
        const clear = vi.fn();

        const outcome = await resolveStartupSave({
            hasSave: () => false,
            load: () => null,
            clear,
            confirmResetCorrupted,
        });

        expect(outcome).toEqual({ status: 'fresh', player: null });
        expect(confirmResetCorrupted).not.toHaveBeenCalled();
        expect(clear).not.toHaveBeenCalled();
    });

    it('auto-loads a valid save without asking the user', async () => {
        const savedPlayer = { credits: 320, inventory: [], tools: [], robot: {} };
        const confirmResetCorrupted = vi.fn();
        const clear = vi.fn();

        const outcome = await resolveStartupSave({
            hasSave: () => true,
            load: () => savedPlayer,
            clear,
            confirmResetCorrupted,
        });

        expect(outcome).toEqual({ status: 'loaded', player: savedPlayer });
        expect(confirmResetCorrupted).not.toHaveBeenCalled();
        expect(clear).not.toHaveBeenCalled();
    });

    it('does NOT delete a corrupted save until the user confirms reset', async () => {
        const clear = vi.fn();
        const confirmResetCorrupted = vi.fn(async () => {
            expect(clear).not.toHaveBeenCalled();
            return false;
        });

        const outcome = await resolveStartupSave({
            hasSave: () => true,
            load: () => null,
            clear,
            confirmResetCorrupted,
        });

        expect(confirmResetCorrupted).toHaveBeenCalledTimes(1);
        expect(clear).not.toHaveBeenCalled();
        expect(outcome).toEqual({ status: 'corrupted-kept', player: null });
    });

    it('deletes a corrupted save and resets only after user confirmation', async () => {
        const clear = vi.fn();
        const confirmResetCorrupted = vi.fn(async () => {
            expect(clear).not.toHaveBeenCalled();
            return true;
        });

        const outcome = await resolveStartupSave({
            hasSave: () => true,
            load: () => null,
            clear,
            confirmResetCorrupted,
        });

        expect(confirmResetCorrupted).toHaveBeenCalledTimes(1);
        expect(clear).toHaveBeenCalledTimes(1);
        expect(outcome).toEqual({ status: 'corrupted-reset', player: null });
    });
});
