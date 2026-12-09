import { describe, expect, it } from 'vitest';

import { getBufferedAhead, StatHistory } from './bufferStats';

function createMediaElement(currentTime: number, ranges: [number, number][]) {
    return {
        currentTime,
        buffered: {
            length: ranges.length,
            start: (i: number) => ranges[i][0],
            end: (i: number) => ranges[i][1]
        }
    } as unknown as HTMLMediaElement;
}

describe('getBufferedAhead()', () => {
    it('should measure from the playhead to the end of its range', () => {
        expect(getBufferedAhead(createMediaElement(12, [[0, 4], [10, 30.5]]))).toBe(18.5);
    });

    it('should accept a playhead just before the range', () => {
        expect(getBufferedAhead(createMediaElement(9.95, [[10, 20]]))).toBeCloseTo(10.05);
    });

    it('should return 0 when the playhead is outside every range', () => {
        expect(getBufferedAhead(createMediaElement(5, [[10, 20]]))).toBe(0);
        expect(getBufferedAhead(createMediaElement(5, []))).toBe(0);
    });
});

describe('StatHistory', () => {
    it('should drop values older than its duration', () => {
        const history = new StatHistory(1000);

        history.add(0, 1);
        history.add(600, 2);

        expect(history.add(1200, 3)).toEqual([
            { time: 600, value: 2 },
            { time: 1200, value: 3 }
        ]);
    });
});
