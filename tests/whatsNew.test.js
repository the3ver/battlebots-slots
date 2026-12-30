import { describe, it, expect, beforeEach } from 'vitest';
import { LAST_SEEN_VERSION_KEY } from '../js/config/constants.js';
import { CURRENT_VERSION } from '../js/config/version.js';
import { CHANGELOG_HISTORY } from '../js/data/changelog.js';
import { getLastSeenVersion, setLastSeenVersion, shouldShowWhatsNew } from '../js/services/storage.js';

describe('What\'s New / Changelog Feature', () => {
    let mockStorage = {};

    beforeEach(() => {
        mockStorage = {};
    });

    const createStorageMock = () => ({
        getItem: (key) => mockStorage[key] || null,
        setItem: (key, val) => { mockStorage[key] = String(val); },
        removeItem: (key) => { delete mockStorage[key]; }
    });

    describe('Storage Helpers for Version Tracking', () => {
        it('returns null when no version has been saved', () => {
            const storage = createStorageMock();
            expect(getLastSeenVersion(storage)).toBeNull();
        });

        it('saves and loads the last seen version', () => {
            const storage = createStorageMock();
            setLastSeenVersion(CURRENT_VERSION, storage);
            expect(getLastSeenVersion(storage)).toBe(CURRENT_VERSION);
            expect(mockStorage[LAST_SEEN_VERSION_KEY]).toBe(CURRENT_VERSION);
        });

        it('shouldShowWhatsNew returns true when no version is stored', () => {
            const storage = createStorageMock();
            expect(shouldShowWhatsNew(CURRENT_VERSION, storage)).toBe(true);
        });

        it('shouldShowWhatsNew returns true when an older version is stored', () => {
            const storage = createStorageMock();
            setLastSeenVersion('1.1.0', storage);
            expect(shouldShowWhatsNew(CURRENT_VERSION, storage)).toBe(true);
        });

        it('shouldShowWhatsNew returns false when current version is stored', () => {
            const storage = createStorageMock();
            setLastSeenVersion(CURRENT_VERSION, storage);
            expect(shouldShowWhatsNew(CURRENT_VERSION, storage)).toBe(false);
        });
    });


    describe('Changelog Data Integrity', () => {
        it('has changelog history with valid entries', () => {
            expect(Array.isArray(CHANGELOG_HISTORY)).toBe(true);
            expect(CHANGELOG_HISTORY.length).toBeGreaterThan(0);
        });

        it('top release matches CURRENT_VERSION', () => {
            const topRelease = CHANGELOG_HISTORY[0];
            expect(topRelease.version).toBe(CURRENT_VERSION);
            expect(topRelease.title).toBeDefined();
            expect(topRelease.highlights.length).toBeGreaterThan(0);
        });

        it('each highlight entry has required properties', () => {
            CHANGELOG_HISTORY.forEach(release => {
                expect(release.version).toBeDefined();
                expect(release.title).toBeDefined();
                expect(release.date).toBeDefined();
                expect(Array.isArray(release.highlights)).toBe(true);

                release.highlights.forEach(h => {
                    expect(h.icon).toBeDefined();
                    expect(h.title).toBeDefined();
                    expect(h.description).toBeDefined();
                });
            });
        });
    });
});
