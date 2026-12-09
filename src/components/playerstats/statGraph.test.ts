import { describe, expect, it } from 'vitest';

import { renderStatGraph } from './statGraph';

const RANGE = { start: 0, end: 1000, max: 10 };

describe('renderStatGraph()', () => {
    it('should scale points to the graph', () => {
        const svg = renderStatGraph([{
            className: 'line',
            points: [{ time: 0, value: 0 }, { time: 500, value: 5 }, { time: 1000, value: 10 }]
        }], RANGE);

        expect(svg).toContain('<polyline class="line" points="0.0,15.5 55.0,8.0 110.0,0.5"></polyline>');
    });

    it('should clamp values above max and times before start', () => {
        const svg = renderStatGraph([{
            className: 'line',
            points: [{ time: -500, value: 20 }, { time: 1000, value: 10 }]
        }], RANGE);

        expect(svg).toContain('points="0.0,0.5 110.0,0.5"');
    });

    it('should close a filled series along the bottom edge', () => {
        const svg = renderStatGraph([{
            className: 'area',
            filled: true,
            points: [{ time: 0, value: 10 }, { time: 1000, value: 10 }]
        }], RANGE);

        expect(svg).toContain('<polygon class="area playerStats-graph-area" points="0.0,16 0.0,0.5 110.0,0.5 110.0,16"></polygon>');
    });

    it('should skip series with fewer than two points', () => {
        const svg = renderStatGraph([{ className: 'line', points: [{ time: 0, value: 1 }] }], RANGE);

        expect(svg).not.toContain('polyline');
    });

    it('should not divide by a zero max', () => {
        const svg = renderStatGraph([{
            className: 'line',
            points: [{ time: 0, value: 0 }, { time: 1000, value: 0 }]
        }], { ...RANGE, max: 0 });

        expect(svg).toContain('points="0.0,15.5 110.0,15.5"');
    });
});
