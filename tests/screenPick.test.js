import { describe, it, expect } from 'vitest';
import { closestPointOnTriangle } from '../js/ui/screenPick.js';

const a = { x: 0, y: 0 };
const b = { x: 10, y: 0 };
const c = { x: 0, y: 10 };

describe('closestPointOnTriangle', () => {
    it('liefert den Punkt selbst, wenn er im Dreieck liegt, in beiden Umlaufrichtungen', () => {
        expect(closestPointOnTriangle({ x: 2, y: 3 }, a, b, c)).toEqual({ x: 2, y: 3 });
        expect(closestPointOnTriangle({ x: 2, y: 3 }, a, c, b)).toEqual({ x: 2, y: 3 });
    });

    it('liefert außerhalb den nächsten Punkt auf Kante oder Ecke', () => {
        expect(closestPointOnTriangle({ x: 4, y: -5 }, a, b, c)).toEqual({ x: 4, y: 0 });
        expect(closestPointOnTriangle({ x: 15, y: -2 }, a, b, c)).toEqual({ x: 10, y: 0 });
    });

    it('verträgt ein zum Strich entartetes Dreieck', () => {
        expect(closestPointOnTriangle({ x: 5, y: 4 }, a, b, { x: 5, y: 0 })).toEqual({ x: 5, y: 0 });
    });
});
