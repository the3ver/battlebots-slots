/**
 * Raumcode-Erzeugung und -Prüfung für Online-Verbindungen.
 * Verwendet ein Alphabet ohne verwechselbare Zeichen (kein 0/O, 1/I/L)
 * und kryptografisch sichere Zufallszahlen (crypto.getRandomValues).
 */

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

const VALID_ROOM_CODE_RE = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

function fillRandomBytes(buffer, getRandomValues) {
    if (typeof getRandomValues === 'function') {
        return getRandomValues(buffer);
    }
    if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
        return globalThis.crypto.getRandomValues(buffer);
    }
    throw new Error('crypto.getRandomValues ist nicht verfügbar.');
}

export function generateRoomCode(getRandomValues = null) {
    const alphabetLen = ROOM_CODE_ALPHABET.length;
    const maxValid = Math.floor(256 / alphabetLen) * alphabetLen;
    const buf = new Uint8Array(ROOM_CODE_LENGTH * 2);
    let code = '';
    while (code.length < ROOM_CODE_LENGTH) {
        fillRandomBytes(buf, getRandomValues);
        for (let i = 0; i < buf.length && code.length < ROOM_CODE_LENGTH; i++) {
            if (buf[i] < maxValid) {
                code += ROOM_CODE_ALPHABET.charAt(buf[i] % alphabetLen);
            }
        }
    }
    return code;
}

export function generateSessionSecret(getRandomValues = null) {
    const bytes = new Uint8Array(16);
    fillRandomBytes(bytes, getRandomValues);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

export function normalizeRoomCode(input) {
    if (typeof input !== 'string') return '';
    return input.trim().toUpperCase().replace(/[\s-]+/g, '');
}

export function isValidRoomCode(code) {
    return typeof code === 'string' && VALID_ROOM_CODE_RE.test(code);
}
