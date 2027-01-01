/**
 * Charts for the activity levels tab: one measure per chart, so that no two
 * scales share a plot.
 */

import { h, clock } from './ui.js';

const HEIGHT = 150;
const MARGIN = { top: 10, right: 12, bottom: 22, left: 46 };

function svg(tag, attributes = {}, ...children) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    element.append(...children);
    return element;
}

/** Evenly spaced round numbers from 0 to at least `highest`. */
function valueTicks(highest, smallestStep) {
    const rough = highest / 3;
    const power = 10 ** Math.floor(Math.log10(rough || 1));
    const round = [1, 2, 5, 10].map(n => n * power).find(n => n >= rough);
    const step = Math.max(round, smallestStep);
    return Array.from({ length: Math.max(1, Math.ceil(highest / step)) + 1 }, (_, i) => i * step);
}

/** Round clock times between two moments, about `count` of them. */
function timeTicks(from, to, count) {
    const minute = 60_000;
    const step = [5, 10, 15, 30, 60, 120, 240, 360, 720].map(n => n * minute).find(n => (to - from) / n <= count) ?? 1440 * minute;
    const zone = new Date(to).getTimezoneOffset() * minute;
    const ticks = [];
    for (let at = Math.ceil((from - zone) / step) * step + zone; at <= to; at += step) ticks.push(at);
    return ticks;
}

/**
 * A line over time. `format` turns a value into text, `max` fixes the top of the
 * scale (100 for percentages). Leave out points that have no value.
 */
export function lineChart({ title, format, max, smallestStep = 0 }) {
    const latest = h('span', { className: 'admin-chart__latest' });
    const plot = h('div', { className: 'admin-chart__plot', tabIndex: 0, role: 'img' });
    const tip = h('div', { className: 'admin-chart__tip', hidden: true });
    const element = h('figure', { className: 'admin-chart' },
        h('figcaption', { className: 'admin-chart__title' }, h('span', {}, title), latest),
        h('div', { className: 'admin-chart__box' }, plot, tip));

    let data = { points: [], from: 0, to: 1, step: 1 };
    let selected = -1;
    let marker = null;
    let position = null;

    function draw() {
        const width = plot.clientWidth;
        if (!width) return;
        const { points, from, to, step } = data;
        const ticks = valueTicks(max ?? Math.max(...points.map(p => p.value), smallestStep, Number.MIN_VALUE), smallestStep);
        const top = max ?? ticks.at(-1);
        const x = at => MARGIN.left + (at - from) / (to - from) * (width - MARGIN.left - MARGIN.right);
        const y = value => HEIGHT - MARGIN.bottom - value / top * (HEIGHT - MARGIN.top - MARGIN.bottom);
        position = point => [x(point.at), y(point.value)];

        const root = svg('svg', { width, height: HEIGHT, 'aria-hidden': 'true' });
        for (const value of ticks.filter(t => t <= top)) {
            root.append(
                svg('line', { class: value ? 'admin-chart__grid' : 'admin-chart__axis', x1: MARGIN.left, x2: width - MARGIN.right, y1: y(value), y2: y(value) }),
                svg('text', { class: 'admin-chart__tick', x: MARGIN.left - 8, y: y(value) + 4, 'text-anchor': 'end' }, format(value)));
        }
        for (const at of timeTicks(from, to, Math.floor(width / 70))) {
            // The last label would stick out of the chart
            root.append(svg('text', { class: 'admin-chart__tick', x: Math.min(x(at), width - 18), y: HEIGHT - 6, 'text-anchor': 'middle' }, clock(at)));
        }

        // Nothing was measured while the service was down, so leave a gap
        const runs = [];
        points.forEach((point, i) => {
            if (i === 0 || point.at - points[i - 1].at > 2.5 * step) runs.push([]);
            runs.at(-1).push(point);
        });
        for (const run of runs) {
            const line = run.map(point => position(point).map(n => n.toFixed(1)).join(',')).join('L');
            root.append(
                svg('path', { class: 'admin-chart__area', d: `M${x(run[0].at).toFixed(1)},${y(0)}L${line}L${x(run.at(-1).at).toFixed(1)},${y(0)}Z` }),
                svg('path', { class: 'admin-chart__line', d: `M${line}h0` })); // h0 makes a lone point show as a dot
        }
        if (points.length) {
            const [cx, cy] = position(points.at(-1));
            root.append(svg('circle', { class: 'admin-chart__dot', cx, cy, r: 4 }));
        }
        marker = svg('g', { visibility: 'hidden' },
            svg('line', { class: 'admin-chart__cross', y1: MARGIN.top, y2: HEIGHT - MARGIN.bottom }),
            svg('circle', { class: 'admin-chart__dot', r: 4 }));
        root.append(marker);
        plot.replaceChildren(root);
        select(selected);
    }

    /** Show the value of one point, or none for -1. */
    function select(index) {
        const point = data.points[index];
        selected = point ? index : -1;
        tip.hidden = !point;
        marker?.setAttribute('visibility', point ? 'visible' : 'hidden');
        if (!point || !marker) return;
        const [px, py] = position(point);
        const [line, dot] = marker.children;
        line.setAttribute('x1', px);
        line.setAttribute('x2', px);
        dot.setAttribute('cx', px);
        dot.setAttribute('cy', py);
        tip.replaceChildren(h('strong', {}, format(point.value)), h('span', {}, clock(point.at, data.step < 60_000)));
        // Keep clear of the pointer, and inside the chart
        const isRight = px > plot.clientWidth / 2;
        tip.style.left = isRight ? '' : `${px + 12}px`;
        tip.style.right = isRight ? `${plot.clientWidth - px + 12}px` : '';
    }

    plot.addEventListener('pointermove', event => {
        if (!data.points.length || !position) return;
        const at = event.clientX - plot.getBoundingClientRect().left;
        const distance = point => Math.abs(position(point)[0] - at);
        select(data.points.reduce((best, point, i, all) => (distance(point) < distance(all[best]) ? i : best), 0));
    });
    plot.addEventListener('pointerleave', () => select(-1));
    plot.addEventListener('blur', () => select(-1));
    plot.addEventListener('keydown', event => {
        const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!move) return;
        event.preventDefault();
        const last = data.points.length - 1;
        select(selected < 0 ? last : Math.min(last, Math.max(0, selected + move)));
    });
    new ResizeObserver(draw).observe(plot);

    return {
        element,
        update(next) {
            // The same point has a different index once newer ones arrive
            const at = data.points[selected]?.at;
            data = next;
            selected = at === undefined ? -1 : data.points.findIndex(point => point.at === at);
            const values = data.points.map(point => point.value);
            latest.textContent = values.length ? format(values.at(-1)) : '';
            plot.setAttribute('aria-label', values.length
                ? `${title}: now ${format(values.at(-1))}, highest ${format(Math.max(...values))}`
                : `${title}: no data yet`);
            draw();
        },
    };
}

/** Ranked horizontal bars with their value at the end. */
export function barList(rows, format) {
    const highest = Math.max(...rows.map(row => row.value), 1);
    return h('table', { className: 'admin-bars' }, h('tbody', {}, rows.map(row =>
        h('tr', {},
            h('th', { scope: 'row' }, row.name),
            h('td', { className: 'admin-bars__track' }, h('span', { className: 'admin-bars__bar', style: `width: ${100 * row.value / highest}%` })),
            h('td', { className: 'admin-bars__value' }, format(row.value))))));
}
