/**
 * Holt kurzlebige TURN-Zugangsdaten vom gemeinsamen Cloudflare-Worker.
 * Bei Timeout (3 s) oder Fehler wird null zurückgegeben (Fallback auf reines STUN).
 */

export const DEFAULT_TURN_API_URL = 'https://starshooter-api.starshooter.workers.dev/api/turn';
export const TURN_TIMEOUT_MS = 3000;

export async function fetchTurnConfig({
    url = DEFAULT_TURN_API_URL,
    timeoutMs = TURN_TIMEOUT_MS,
    fetchImpl = globalThis.fetch,
} = {}) {
    if (typeof fetchImpl !== 'function') return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetchImpl(url, {
            signal: controller.signal,
            cache: 'no-store',
        });
        if (!response.ok) return null;
        const payload = await response.json();
        if (payload && Array.isArray(payload.iceServers) && payload.iceServers.length > 0) {
            return payload.iceServers;
        }
        return null;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}
