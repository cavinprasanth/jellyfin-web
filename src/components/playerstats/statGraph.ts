export interface GraphPoint {
    /** Milliseconds, on the same clock as the graph's start and end */
    time: number;
    value: number;
}

export interface GraphSeries {
    points: GraphPoint[];
    className: string;
    filled?: boolean;
}

export interface GraphRange {
    start: number;
    end: number;
    max: number;
}

const WIDTH = 110;
const HEIGHT = 16;

function renderSeries({ points, className, filled }: GraphSeries, { start, end, max }: GraphRange): string {
    if (points.length < 2) {
        return '';
    }

    const toX = (time: number) => (Math.max(0, time - start) / (end - start) * WIDTH).toFixed(1);
    const toY = (value: number) => (HEIGHT - 0.5 - Math.min(1, value / max) * (HEIGHT - 1)).toFixed(1);
    const line = points.map(point => `${toX(point.time)},${toY(point.value)}`).join(' ');
    const polyline = `<polyline class="${className}" points="${line}"></polyline>`;

    if (!filled) {
        return polyline;
    }

    const area = `${toX(points[0].time)},${HEIGHT} ${line} ${toX(points[points.length - 1].time)},${HEIGHT}`;
    return `<polygon class="${className} playerStats-graph-area" points="${area}"></polygon>${polyline}`;
}

/**
 * Renders series as a small inline SVG graph for the Playback Info panel.
 * Time runs left to right from range.start to range.end, values from 0 to range.max.
 */
export function renderStatGraph(series: GraphSeries[], range: GraphRange): string {
    const safeRange = { ...range, max: range.max || 1 };

    return `<svg class="playerStats-graph" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">`
        + series.map(s => renderSeries(s, safeRange)).join('')
        + '</svg>';
}
