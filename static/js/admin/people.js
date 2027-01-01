/** Users and rooms. Loaded on request, because there can be very many. */

import { act, askFirst, badge, button, dateTime, h, input, openDialog, plural, table, toast } from './ui.js';

function showPassword(username, password) {
    const value = input({ value: password, readOnly: true, 'aria-label': 'New password', onfocus: () => value.select() });
    const copy = button('Copy', async () => {
        value.select();
        // The clipboard API is missing on plain http, such as the home network address
        if (navigator.clipboard) await navigator.clipboard.writeText(password);
        else document.execCommand('copy');
        copy.textContent = 'Copied';
    });
    openDialog({
        title: `New password for ${username}`,
        body: h('div', { className: 'admin-fields' },
            h('p', {}, 'This is the only time it is shown. They are signed out everywhere and need it to sign in again.'),
            h('div', { className: 'admin-fields__row' }, value, copy)),
    });
}

export function usersTab({ client }) {
    const list = h('div');
    let wait;
    const search = input({
        type: 'search', placeholder: 'Username starts with…', 'aria-label': 'Start of the username',
        oninput: () => {
            clearTimeout(wait);
            wait = setTimeout(load, 250);
        },
    });

    async function load() {
        const text = search.value.trim();
        let users;
        try {
            users = await client.api(`/users?search=${encodeURIComponent(text)}`);
        } catch (problem) {
            list.replaceChildren(h('p', { className: 'admin-empty' }, problem.message));
            return;
        }
        if (text !== search.value.trim()) return; // An answer to an older search
        list.replaceChildren(
            table(['Username', 'Joined', 'Last seen', ''], users.map(row), 'No username starts with that.'),
            users.length === 50 && h('p', { className: 'admin-hint' }, 'Only 50 users are shown. Type more of the name to narrow it down.') || '');
    }

    function row(user) {
        const change = (action, done) => async () => {
            await action();
            toast(done);
            await load();
        };
        const setSuspended = suspended => client.run('admin_set_suspended', user.id, suspended);
        const setRole = role => client.run('admin_set_role', user.id, { [role]: [] });
        return h('tr', {},
            h('th', { scope: 'row' }, user.username, user.admin && badge('Admin', 'admin'), user.parent && badge('Parent', 'admin'), user.suspended && badge('Suspended', 'suspended')),
            h('td', {}, dateTime(user.created)),
            h('td', {}, dateTime(user.last_seen)),
            h('td', { className: 'admin-table__actions' },
                client.rows('settings').length > 0 && (user.parent
                    ? button('Remove parent', () => act(change(() => client.run('admin_set_parent', user.id, false), `${user.username} is no longer a parent`)))
                    : button('Make parent', () => askFirst(
                        `Make ${user.username} a parent?`, 'Parents can complete activities, which gives children their XP, and set timers.', 'Make parent',
                        change(() => client.run('admin_set_parent', user.id, true), `${user.username} is now a parent`)))),
                button('Reset password', () => askFirst(
                    `Reset the password of ${user.username}?`, 'They get a new random password and are signed out at once.', 'Reset password',
                    async () => showPassword(user.username, (await client.api(`/users/${user.id}/password`, { method: 'POST' })).password),
                )),
                user.suspended
                    ? button('Lift suspension', () => act(change(() => setSuspended(false), `${user.username} can sign in again`)))
                    : button('Suspend', () => askFirst(
                        `Suspend ${user.username}?`, 'They are signed out at once and cannot sign in until you lift the suspension. Nothing is deleted.', 'Suspend',
                        change(() => setSuspended(true), `Suspended ${user.username}`))),
                user.admin
                    ? button('Remove admin', () => askFirst(
                        `Remove ${user.username} as an admin?`, 'They keep their account and can still play.', 'Remove admin',
                        change(() => setRole('Player'), `${user.username} is no longer an admin`)))
                    : button('Make admin', () => askFirst(
                        `Make ${user.username} an admin?`, 'Admins can change everything on these pages, including other admins and backups.', 'Make admin',
                        change(() => setRole('Admin'), `${user.username} is now an admin`)))));
    }
    load();

    return { element: h('div', {}, h('div', { className: 'admin-filters' }, search, h('p', { className: 'admin-hint' }, 'Capitals count.')), list), close: () => clearTimeout(wait) };
}

export function roomsTab({ client }) {
    const list = h('div');

    async function load() {
        let rooms;
        try {
            rooms = await client.api('/rooms');
        } catch (problem) {
            list.replaceChildren(h('p', { className: 'admin-empty' }, problem.message));
            return;
        }
        rooms.sort((a, b) => b.created - a.created);
        list.replaceChildren(
            table(['Code', 'Name', 'People', 'Created', ''], rooms.map(room => h('tr', {},
                h('th', { scope: 'row' }, room.code),
                h('td', {}, room.name),
                h('td', { className: 'admin-table__text' }, room.people.join(', ')),
                h('td', {}, dateTime(room.created)),
                h('td', { className: 'admin-table__actions' }, button('Close room', () => askFirst(
                    `Close room ${room.code}?`, `${plural(room.people.length, 'person', 'people')} will be sent out. Any activity under way ends without XP.`, 'Close room',
                    async () => {
                        await client.run('admin_close_room', room.id);
                        toast(`Closed room ${room.code}`);
                        await load();
                    },
                ))))), 'Nobody is in a room right now.'),
            rooms.length === 100 && h('p', { className: 'admin-hint' }, 'Only 100 rooms are shown.') || '');
    }
    load();
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 10_000);

    return {
        element: h('div', {}, h('p', { className: 'admin-hint' }, 'Rooms with people in them. Updates every 10 seconds.'), list),
        close: () => clearInterval(timer),
    };
}
