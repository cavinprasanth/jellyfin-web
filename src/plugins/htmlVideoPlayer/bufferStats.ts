import type { Fragment, LoadStats } from 'hls.js';

import type { GraphPoint } from 'components/playerstats/statGraph';

/** The parts of an hls.js fragment that the stats read */
export type LoadedFragment = Pick<Fragment, 'duration'> & {
    stats: Pick<LoadStats, 'aborted' | 'loaded' | 'loading'>;
};

/** A segment hls.js finished loading, timed with performance.now() */
export interface SegmentLoad {
    /** Time of the first byte */
    start: number;
    /** Time of the last byte */
    end: number;
    bits: number;
    /** Media duration in seconds */
    duration: number;
}

export enum BufferState {
    Seeking = 'BufferStateSeeking',
    Stalled = 'BufferStateStalled',
    CantKeepUp = 'BufferStateCantKeepUp',
    Filling = 'BufferStateFilling',
    Full = 'BufferStateFull',
    ToppingUp = 'BufferStateToppingUp'
}

const SPEED_SEGMENTS = 3;
const NEEDED_SEGMENTS = 10;

/** Returns the seconds of media buffered ahead of the playhead. */
export function getBufferedAhead({ buffered, currentTime }: HTMLMediaElement): number {
    for (let i = 0; i < buffered.length; i++) {
        // The playhead can sit just before the first buffered frame, e.g. right after a seek
        if (buffered.start(i) - 0.1 <= currentTime && currentTime <= buffered.end(i)) {
            return buffered.end(i) - currentTime;
        }
    }

    return 0;
}

/** Keeps the values added during the last `duration` milliseconds. */
export class StatHistory {
    private readonly duration: number;
    private points: GraphPoint[] = [];

    constructor(duration: number) {
        this.duration = duration;
    }

    add(time: number, value: number): GraphPoint[] {
        this.points.push({ time, value });

        while (this.points[0].time < time - this.duration) {
            this.points.shift();
        }

        return this.points;
    }
}

/** Returns the segments that finished loading, oldest first. */
export function getSegmentLoads(fragments: LoadedFragment[]): SegmentLoad[] {
    return fragments
        .filter(({ duration, stats }) => (
            !stats.aborted
            && stats.loaded > 0
            && duration > 0
            && stats.loading.first > 0
            && stats.loading.end > stats.loading.first
        ))
        .map(({ duration, stats }) => ({
            start: stats.loading.first,
            end: stats.loading.end,
            bits: stats.loaded * 8,
            duration
        }))
        .sort((a, b) => a.end - b.end);
}

/** Bits per second while the segment was arriving, from its first byte to its last. */
export function getTransferRate(load: SegmentLoad): number {
    return load.bits / (load.end - load.start) * 1000;
}

/** Bits per second of media in the segment. */
export function getMediaBitrate(load: SegmentLoad): number {
    return load.bits / load.duration;
}

/** Median transfer rate of the latest segments, so one slow request does not swing it. */
export function getConnectionSpeed(loads: SegmentLoad[]): number {
    const rates = loads.slice(-SPEED_SEGMENTS).map(getTransferRate).sort((a, b) => a - b);

    return rates.length ? rates[Math.floor(rates.length / 2)] : 0;
}

/** Average media bitrate of the latest segments, the rate playback consumes. */
export function getNeededBitrate(loads: SegmentLoad[]): number {
    const recent = loads.slice(-NEEDED_SEGMENTS);

    return recent.length ? recent.reduce((sum, load) => sum + getMediaBitrate(load), 0) / recent.length : 0;
}

/** Bits per second received between start and end, with each segment spread evenly over its transfer. */
export function getReceivedBitrate(loads: SegmentLoad[], start: number, end: number): number {
    let bits = 0;

    for (const load of loads) {
        const overlap = Math.min(load.end, end) - Math.max(load.start, start);
        if (overlap > 0) {
            bits += load.bits * overlap / (load.end - load.start);
        }
    }

    return bits / (end - start) * 1000;
}

/** Returns the received bitrate for each `step` milliseconds between start and end. */
export function getReceivedBitratePoints(loads: SegmentLoad[], start: number, end: number, step: number): GraphPoint[] {
    const points: GraphPoint[] = [];

    for (let time = start; time < end; time += step) {
        points.push({ time: time + step / 2, value: getReceivedBitrate(loads, time, time + step) });
    }

    return points;
}

/** Returns a step line that holds each segment's value from when it loaded until the next one did. */
export function getSegmentPoints(
    loads: SegmentLoad[],
    start: number,
    end: number,
    getValue: (load: SegmentLoad) => number
): GraphPoint[] {
    const points: GraphPoint[] = [];

    loads.forEach((load, i) => {
        const until = i + 1 < loads.length ? loads[i + 1].end : end;
        if (until >= start) {
            const value = getValue(load);
            points.push({ time: load.end, value }, { time: until, value });
        }
    });

    return points;
}

export function getBufferState(
    mediaElement: HTMLMediaElement,
    bufferedAhead: number,
    targetBuffer: number,
    loads: SegmentLoad[]
): BufferState {
    const lastLoad = loads[loads.length - 1];
    const connectionSpeed = getConnectionSpeed(loads);

    if (mediaElement.seeking) {
        return BufferState.Seeking;
    }
    if (!mediaElement.paused && bufferedAhead < 0.5 && mediaElement.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
        return BufferState.Stalled;
    }
    if (connectionSpeed && connectionSpeed < getNeededBitrate(loads)) {
        return BufferState.CantKeepUp;
    }
    // hls.js loads whole segments, so the buffer is full once less than one segment would fit
    if (bufferedAhead < targetBuffer - (lastLoad?.duration ?? 0)) {
        return BufferState.Filling;
    }

    return mediaElement.paused ? BufferState.Full : BufferState.ToppingUp;
}
