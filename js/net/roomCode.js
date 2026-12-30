/**
 * Raumcode-Erzeugung und -Prüfung für Online-Verbindungen.
 * Verwendet ein Alphabet ohne verwechselbare Zeichen (kein 0/O, 1/I/L).
 */

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;

const VALID_ROOM_CODE_RE = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

export function generateRoomCode(rng = Math.random) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        const idx = Math.floor(rng() * ROOM_CODE_ALPHABET.length);
        code += ROOM_CODE_ALPHABET.charAt(idx);
    }
    return code;
}

export function normalizeRoomCode(input) {
    if (typeof input !== 'string') return '';
    return input.trim().toUpperCase().replace(/[\s-]+/g, '');
}

export function isValidRoomCode(code) {
    return typeof code === 'string' && VALID_ROOM_CODE_RE.test(code);
}
