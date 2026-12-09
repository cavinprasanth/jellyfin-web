import { describe, expect, it } from 'vitest';

import {
    BufferState,
    getBufferedAhead,
    getBufferState,
    getConnectionSpeed,
    getNeededBitrate,
    getReceivedBitrate,
    getSegmentLoads,
    getSegmentPoints,
    getTransferRate,
    type LoadedFragment,
    type SegmentLoad,
    StatHistory
} from './bufferStats';

function createMediaElement(currentTime: number, ranges: [number, number][], state: Partial<HTMLMediaElement> = {}) {
    return {
        currentTime,
        paused: false,
        seeking: false,
        readyState: HTMLMediaElement.HAVE_ENOUGH_DATA,
        ...state,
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

function createFragment(first: number, end: number, loaded: number, duration = 6, aborted = false): LoadedFragment {
    return { duration, stats: { aborted, loaded, loading: { start: first - 50, first, end } } };
}

/** A 6 s segment of `mbps` media that took `seconds` to arrive and finished at `end` ms */
function createLoad(end: number, mbps: number, seconds: number): SegmentLoad {
    return { start: end - seconds * 1000, end, bits: mbps * 1e6 * 6, duration: 6 };
}

describe('getSegmentLoads()', () => {
    it('should keep finished loads, oldest first', () => {
        const loads = getSegmentLoads([
            createFragment(5000, 6000, 1000),
            createFragment(1000, 2000, 2000),
            createFragment(0, 0, 0),
            createFragment(7000, 0, 500),
            createFragment(8000, 9000, 3000, 6, true)
        ]);

        expect(loads).toEqual([
            { start: 1000, end: 2000, bits: 16000, duration: 6 },
            { start: 5000, end: 6000, bits: 8000, duration: 6 }
        ]);
    });
});

describe('getConnectionSpeed()', () => {
    it('should take the median transfer rate of the last three segments', () => {
        const loads = [createLoad(1000, 15, 0.5), createLoad(2000, 15, 9), createLoad(3000, 15, 3), createLoad(4000, 15, 2)];

        // The last three arrived at 10, 30 and 45 Mbps
        expect(getConnectionSpeed(loads)).toBe(getTransferRate(loads[2]));
        expect(getConnectionSpeed(loads)).toBe(30e6);
    });

    it('should return 0 without segments', () => {
        expect(getConnectionSpeed([])).toBe(0);
    });
});

describe('getNeededBitrate()', () => {
    it('should average the media bitrate of the last ten segments', () => {
        const loads = [createLoad(1000, 100, 1)];
        for (let i = 2; i <= 11; i++) {
            loads.push(createLoad(i * 1000, i % 2 ? 10 : 20, 1));
        }

        expect(getNeededBitrate(loads)).toBe(15e6);
    });
});

describe('getReceivedBitrate()', () => {
    it('should count the part of each transfer inside the range', () => {
        // 12 Mbps of media arriving over 6 s, so 12 Mbps on the wire
        const loads = [createLoad(6000, 12, 6)];

        expect(getReceivedBitrate(loads, 0, 6000)).toBe(12e6);
        expect(getReceivedBitrate(loads, 3000, 9000)).toBe(6e6);
        expect(getReceivedBitrate(loads, 6000, 9000)).toBe(0);
    });
});

describe('getSegmentPoints()', () => {
    it('should hold each value until the next segment and skip those before start', () => {
        const loads = [createLoad(1000, 10, 1), createLoad(5000, 20, 1), createLoad(8000, 30, 1)];

        expect(getSegmentPoints(loads, 6000, 10000, load => load.bits)).toEqual([
            { time: 5000, value: 120e6 },
            { time: 8000, value: 120e6 },
            { time: 8000, value: 180e6 },
            { time: 10000, value: 180e6 }
        ]);
    });
});

describe('getBufferState()', () => {
    const fastLoads = [createLoad(1000, 15, 2), createLoad(2000, 15, 2)];
    const slowLoads = [createLoad(1000, 15, 9), createLoad(2000, 15, 9)];

    it('should report seeking before anything else', () => {
        expect(getBufferState(createMediaElement(0, [], { seeking: true }), 0, 30, slowLoads)).toBe(BufferState.Seeking);
    });

    it('should report a stall when playing with nothing buffered', () => {
        const mediaElement = createMediaElement(0, [], { readyState: HTMLMediaElement.HAVE_CURRENT_DATA });

        expect(getBufferState(mediaElement, 0, 30, fastLoads)).toBe(BufferState.Stalled);
    });

    it('should report a connection slower than the stream', () => {
        expect(getBufferState(createMediaElement(0, []), 20, 30, slowLoads)).toBe(BufferState.CantKeepUp);
    });

    it('should report filling until less than a segment would fit', () => {
        expect(getBufferState(createMediaElement(0, []), 20, 30, fastLoads)).toBe(BufferState.Filling);
        expect(getBufferState(createMediaElement(0, []), 25, 30, fastLoads)).toBe(BufferState.ToppingUp);
        expect(getBufferState(createMediaElement(0, [], { paused: true }), 25, 30, fastLoads)).toBe(BufferState.Full);
    });
});
