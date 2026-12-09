import type { GraphPoint } from 'components/playerstats/statGraph';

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
