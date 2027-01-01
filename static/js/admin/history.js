/** History: who changed what. The server sends the latest 200 changes. */

import { dateTime, h, input, table } from './ui.js';

const ACTIONS = {
    'activity.create': 'Added activity',
    'activity.update': 'Changed activity',
    'activity.delete': 'Deleted activity',
    'prerequisite.add': 'Added prerequisite',
    'prerequisite.remove': 'Removed prerequisite',
    'category.create': 'Added category',
    'category.update': 'Changed category',
    'category.order': 'Reordered categories',
    'category.delete': 'Deleted category',
    'equipment.create': 'Added equipment',
    'equipment.update': 'Changed equipment',
    'equipment.delete': 'Deleted equipment',
    'equipment.link': 'Added equipment to activity',
    'equipment.unlink': 'Removed equipment from activity',
    'user.create-admin': 'Created admin',
    'user.reset-password': 'Reset password',
    'user.role': 'Changed role',
    'user.suspend': 'Suspended user',
    'user.unsuspend': 'Lifted suspension',
    'room.close': 'Closed room',
    'site.update': 'Changed domain',
    'site.delete': 'Removed domain',
    'backup.create': 'Made backup',
    'backup.download': 'Downloaded backup',
    'backup.restore': 'Restored backup',
    'backup.delete': 'Deleted backup',
};

export function historyTab({ client }) {
    const search = input({ type: 'search', placeholder: 'Search', 'aria-label': 'Search', oninput: () => update() });
    const list = h('div');

    function update() {
        const text = search.value.trim().toLowerCase();
        const entries = client.rows('history')
            .map(entry => ({ ...entry, what: ACTIONS[entry.action] ?? entry.action }))
            .filter(entry => `${entry.admin} ${entry.what} ${entry.detail}`.toLowerCase().includes(text))
            .sort((a, b) => b.id - a.id);
        list.replaceChildren(table(['When', 'Who', 'What', 'Details'], entries.map(entry => h('tr', {},
            h('td', { className: 'admin-table__time' }, dateTime(entry.at)),
            h('td', {}, entry.admin),
            h('td', {}, entry.what),
            h('td', { className: 'admin-table__text' }, entry.detail))), text ? 'No change matches.' : 'No changes yet.'));
    }
    update();

    return {
        element: h('div', {},
            h('div', { className: 'admin-filters' }, search, h('p', { className: 'admin-hint' }, 'The latest 200 changes. Restoring a backup also takes this list back to that moment.')),
            list),
        update,
    };
}
