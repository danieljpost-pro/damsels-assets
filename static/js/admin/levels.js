/** Activity levels: how busy the game is, and how the server copes. */

import { barList, lineChart } from './charts.js';
import { button, clock, dateTime, h, plural, table } from './ui.js';

const whole = value => Math.round(value).toLocaleString();
const tenths = value => (value >= 100 ? whole(value) : String(Math.round(value * 10) / 10));
const percent = value => `${whole(value)}%`;
const ms = value => `${tenths(value)} ms`;
const degrees = value => `${whole(value)} °C`;
const mb = value => `${whole(value)} MB`;

const MEASURES = [
    { key: 'tabs_online', title: 'Open tabs', format: whole, chart: { smallestStep: 1 } },
    { key: 'people_in_rooms', title: 'People in rooms', format: whole },
    { key: 'rooms_in_use', title: 'Rooms in use', format: whole },
    { key: 'activities_under_way', title: 'Activities under way', format: whole },
    { key: 'requests_per_second', title: 'Requests per second', format: tenths, chart: {} },
    { key: 'response_ms', title: 'Response time', format: ms, chart: {}, hint: '95 of 100 requests are faster', warning: v => v > 500 && 'Slow' },
    { key: 'queued', title: 'Requests waiting', format: whole },
    { key: 'cpu_percent', title: 'Processor', format: percent, chart: { max: 100 } },
    { key: 'memory_used_percent', title: 'Memory used', format: percent, chart: { max: 100 }, warning: v => v > 90 && 'Almost full' },
    { key: 'database_mb', title: 'Database memory', format: mb },
    { key: 'temperature_c', title: 'Temperature', format: degrees, chart: {}, warning: v => v >= 80 && 'The Pi slows down to cool off' },
];
const CHARTED = MEASURES.filter(measure => measure.chart);
const RANGES = [[1, '1 hour'], [6, '6 hours'], [24, '24 hours']];

function tile({ key, title, format, hint, warning }, sample) {
    const value = sample[key];
    const problem = warning?.(value);
    return h('div', { className: 'admin-tile' },
        h('span', { className: 'admin-tile__label' }, title),
        h('span', { className: 'admin-tile__value' }, value === null ? '–' : format(value)),
        problem ? h('span', { className: 'admin-tile__warning' }, `⚠ ${problem}`) : hint && h('span', { className: 'admin-tile__hint' }, hint));
}

function capacityMeter(capacity, sample) {
    if (!capacity) {
        return h('p', { className: 'admin-hint' }, 'How many people this server can handle has not been measured yet.');
    }
    const used = 100 * sample.tabs_online / capacity.people;
    return h('div', {},
        h('p', {},
            h('strong', {}, `${tenths(used)}% of tested capacity`),
            ` ${whole(sample.tabs_online)} of ${plural(capacity.people, 'open tab')}. Tested on ${capacity.measured}; the limit was ${capacity.limit}.`),
        h('div', {
            className: `admin-meter${used > 80 ? ' admin-meter--high' : ''}`,
            role: 'meter', 'aria-label': 'Share of tested capacity in use',
            'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.min(100, Math.round(used)),
        }, h('span', { style: `width: ${Math.min(100, used)}%` })));
}

export function levelsTab({ client }) {
    const tiles = h('div', { className: 'admin-tiles' });
    const capacity = h('div', { className: 'admin-capacity' });
    const notice = h('p', { className: 'admin-empty' }, 'Collecting the first measurements…');
    const charts = CHARTED.map(({ key, title, format, chart }) => ({ key, chart: lineChart({ title, format, ...chart }) }));
    const chartGrid = h('div', { className: 'admin-charts' }, charts.map(c => c.chart.element));
    const tableBox = h('div', { hidden: true });
    const popular = h('div');
    let hours = 1;
    let history = null;

    const ranges = RANGES.map(([value, text]) => button(text, () => {
        hours = value;
        showRange();
        loadHistory();
    }, { value }));
    const showRange = () => ranges.forEach(b => b.setAttribute('aria-pressed', String(Number(b.value) === hours)));
    showRange();
    const asTable = button('Show as table', () => {
        tableBox.hidden = !tableBox.hidden;
        chartGrid.hidden = !tableBox.hidden;
        asTable.textContent = tableBox.hidden ? 'Show as table' : 'Show as charts';
        showHistory();
    });

    function showHistory() {
        if (!history) return;
        const { step_ms: step, points } = history;
        const to = points.at(-1)?.at ?? Date.now();
        for (const { key, chart } of charts) {
            const values = points.filter(p => p[key] !== null).map(p => ({ at: p.at, value: p[key] }));
            chart.update({ points: values, from: to - hours * 3_600_000, to, step });
        }
        if (!tableBox.hidden) {
            tableBox.replaceChildren(table(
                ['Time', ...CHARTED.map(m => m.title)],
                points.toReversed().map(p => h('tr', {}, h('td', {}, hours > 1 ? dateTime(p.at) : clock(p.at, true)), CHARTED.map(m => h('td', {}, p[m.key] === null ? '' : m.format(p[m.key]))))),
                'Nothing measured yet.'));
        }
    }

    async function loadNow() {
        const answer = await client.api('/stats').catch(() => null);
        const sample = answer?.now;
        // Keep showing the last values, but say that they are old
        const age = sample ? Date.now() - sample.at : Infinity;
        notice.hidden = Boolean(sample) && age < 60_000;
        if (!answer) notice.textContent = 'The server is not answering. These values are old.';
        if (!sample) return;
        tiles.replaceChildren(...MEASURES.map(measure => tile(measure, sample)));
        capacity.replaceChildren(capacityMeter(answer.capacity, sample));
    }

    async function loadHistory() {
        const wanted = hours;
        chartGrid.classList.add('admin-charts--loading');
        const answer = await client.api(`/stats/history?hours=${wanted}`).catch(() => null);
        if (wanted !== hours) return; // Another range was picked meanwhile
        chartGrid.classList.remove('admin-charts--loading');
        if (answer) {
            history = answer;
            showHistory();
        }
    }

    function update() {
        const rows = client.rows('activity_stats')
            .filter(stats => client.cache.activity.has(stats.id))
            .sort((a, b) => b.completed - a.completed)
            .slice(0, 10)
            .map(stats => ({ name: client.cache.activity.get(stats.id).name, value: stats.completed }));
        popular.replaceChildren(rows.length ? barList(rows, whole) : h('p', { className: 'admin-empty' }, 'No activity has been completed yet.'));
    }

    const isVisible = () => document.visibilityState === 'visible';
    const timers = [
        setInterval(() => isVisible() && loadNow(), 10_000),
        setInterval(() => isVisible() && loadHistory(), 60_000),
    ];
    loadNow();
    loadHistory();
    update();

    return {
        element: h('div', {},
            notice, tiles, capacity,
            h('div', { className: 'admin-filters' }, h('div', { className: 'admin-segments', role: 'group', 'aria-label': 'Time range' }, ranges), asTable),
            chartGrid, tableBox,
            h('h2', { className: 'admin-heading' }, 'Most completed activities'),
            h('p', { className: 'admin-hint' }, 'Counted once per room, since this was added to the game.'),
            popular),
        update,
        close: () => timers.forEach(clearInterval),
    };
}
