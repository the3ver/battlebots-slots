/**
 * Vorauswahl für Fingertipps: Wo liegen Meshes auf dem Bildschirm in der Nähe eines Punkts?
 * Reine Projektion ohne Raycasts; ob dort wirklich das Mesh zu sehen ist, prüft der Aufrufer.
 */

/** Nächster Punkt auf dem 2D-Dreieck abc zu p. Liegt p darin, ist es p selbst. */
export function closestPointOnTriangle(p, a, b, c) {
    const side = (u, v) => (v.x - u.x) * (p.y - u.y) - (v.y - u.y) * (p.x - u.x);
    const d1 = side(a, b);
    const d2 = side(b, c);
    const d3 = side(c, a);
    const degenerate = d1 === 0 && d2 === 0 && d3 === 0;
    if (!degenerate && ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0))) {
        return { x: p.x, y: p.y };
    }

    let best = null;
    let bestDistance = Infinity;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const dx = v.x - u.x;
        const dy = v.y - u.y;
        const lengthSq = dx * dx + dy * dy;
        const t = lengthSq > 0 ? Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.y - u.y) * dy) / lengthSq)) : 0;
        const q = { x: u.x + t * dx, y: u.y + t * dy };
        const distance = Math.hypot(q.x - p.x, q.y - p.y);
        if (distance < bestDistance) {
            best = q;
            bestDistance = distance;
        }
    }
    return best;
}

// Kantenpunkte trifft ein Raycast oft nicht, deshalb ein Stück ins Dreieck hinein.
const INSET_PX = 0.75;

/**
 * Sichtbare-Kandidaten im Umkreis, nächste zuerst.
 *
 * @param {object} THREE
 * @param {object[]} meshes Meshes mit aktueller matrixWorld
 * @param {object} camera Kamera mit aktueller matrixWorldInverse
 * @param {{ left: number, top: number, width: number, height: number }} rect Canvas in Client-Koordinaten
 * @param {{ x: number, y: number }} point Tipp in Client-Koordinaten
 * @param {number} radius Umkreis in px
 * @returns {{ x: number, y: number, distance: number }[]}
 */
export function screenCandidates(THREE, meshes, camera, rect, point, radius) {
    const vertex = new THREE.Vector3();
    const candidates = [];

    for (const mesh of meshes) {
        const position = mesh.geometry?.attributes?.position;
        if (!position) continue;

        const projected = [];
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < position.count; i++) {
            vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).project(camera);
            const x = rect.left + ((vertex.x + 1) / 2) * rect.width;
            const y = rect.top + ((1 - vertex.y) / 2) * rect.height;
            projected.push({ x, y });
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x);
            maxY = Math.max(maxY, y);
        }
        // Vorauswahl über die Box auf dem Bildschirm
        if (point.x < minX - radius || point.x > maxX + radius) continue;
        if (point.y < minY - radius || point.y > maxY + radius) continue;

        const index = mesh.geometry.index;
        const count = index ? index.count : position.count;
        for (let i = 0; i + 2 < count; i += 3) {
            const [a, b, c] = [0, 1, 2].map((k) => projected[index ? index.getX(i + k) : i + k]);
            const q = closestPointOnTriangle(point, a, b, c);
            const towardX = (a.x + b.x + c.x) / 3 - q.x;
            const towardY = (a.y + b.y + c.y) / 3 - q.y;
            const length = Math.hypot(towardX, towardY);
            const step = length > 0 ? Math.min(INSET_PX, length) / length : 0;
            const x = q.x + towardX * step;
            const y = q.y + towardY * step;
            const distance = Math.hypot(x - point.x, y - point.y);
            if (distance <= radius) candidates.push({ x, y, distance });
        }
    }

    return candidates.sort((a, b) => a.distance - b.distance);
}
