/** Summaries with their uncertainty for the balance report. All intervals are 95 %. */
const Z = 1.96;

/** Mean of independent scores, with the half width of its interval. */
export function meanInterval(scores) {
    const n = scores.length;
    if (n === 0) return { n: 0, mean: null, half: null };
    const mean = scores.reduce((s, v) => s + v, 0) / n;
    const variance = n > 1 ? scores.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1) : 0;
    if (variance === 0) {
        // All scores alike says nothing about the spread: take the Wilson interval of that share
        const { low, high } = shareInterval(mean * n, n);
        return { n, mean, half: (high - low) / 2 };
    }
    return { n, mean, half: Z * Math.sqrt(variance / n) };
}

/** Wilson interval of a share, also sound at 0 % and 100 %. */
export function shareInterval(wins, n) {
    if (n === 0) return { share: null, low: null, high: null };
    const share = wins / n;
    const center = (share + Z * Z / (2 * n)) / (1 + Z * Z / n);
    const half = (Z / (1 + Z * Z / n)) * Math.sqrt(share * (1 - share) / n + Z * Z / (4 * n * n));
    return { share, low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

/** Quantile with the interval given by the order statistics around it. */
export function quantileInterval(values, q) {
    const sorted = [...values].sort((a, b) => a - b);
    const n = sorted.length;
    if (n === 0) return { n: 0, value: null, low: null, high: null };
    const at = (i) => sorted[Math.max(0, Math.min(n - 1, i))];
    const spread = Z * Math.sqrt(n * q * (1 - q));
    return { n, value: at(Math.floor(n * q)), low: at(Math.floor(n * q - spread)), high: at(Math.ceil(n * q + spread)) };
}

// P(|X| > z) of a standard normal variable, Abramowitz-Stegun 26.2.17
function twoSidedTail(z) {
    const t = 1 / (1 + 0.2316419 * z);
    const poly = t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return 2 * poly * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
}

/** z of a 95 % interval that holds for all `comparisons` at once (Bonferroni). */
export function familyZ(comparisons) {
    let low = 0;
    let high = 10;
    for (let i = 0; i < 50; i++) {
        const mid = (low + high) / 2;
        if (twoSidedTail(mid) > 0.05 / Math.max(1, comparisons)) low = mid;
        else high = mid;
    }
    return high;
}

/**
 * 'stark' or 'schwach' only if the whole interval lies outside the tolerated band.
 * `half` is a 95 % half width; it is widened for the number of things compared.
 */
export function judgeWinShare({ mean, half }, { low = 0.43, high = 0.57, comparisons = 1 } = {}) {
    if (mean === null) return '';
    const margin = half * (comparisons > 1 ? familyZ(comparisons) / Z : 1);
    if (mean - margin > high) return 'stark';
    if (mean + margin < low) return 'schwach';
    return '';
}
