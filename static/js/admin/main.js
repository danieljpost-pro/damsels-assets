/**
 * The admin page: signing in, and switching between the sections.
 *
 * Nothing here protects anything. The server checks every change and every
 * request, and only sends admin data to admins.
 */

import { activitiesTab } from './activities.js';
import { backupsTab } from './backups.js';
import { categoriesTab } from './categories.js';
import { AdminClient } from './client.js';
import { domainsTab } from './domains.js';
import { equipmentTab } from './equipment.js';
import { historyTab } from './history.js';
import { levelsTab } from './levels.js';
import { roomsTab, usersTab } from './people.js';
import { settingsTab } from './settings.js';
import { h } from './ui.js';

const TABS = [
    { id: 'levels', title: 'Activity levels', create: levelsTab },
    { id: 'activities', title: 'Activities', create: activitiesTab },
    { id: 'categories', title: 'Categories', create: categoriesTab },
    { id: 'equipment', title: 'Equipment', create: equipmentTab },
    { id: 'users', title: 'Users', create: usersTab },
    { id: 'rooms', title: 'Rooms', create: roomsTab },
    { id: 'settings', title: 'Settings', create: settingsTab, isShown: () => client.rows('settings').length > 0 },
    { id: 'domains', title: 'Domains', create: domainsTab },
    { id: 'backups', title: 'Backups', create: backupsTab },
    { id: 'history', title: 'History', create: historyTab },
];

const element = id => document.getElementById(id);
const client = new AdminClient({
    host: '',
    wsHost: `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`,
    module: document.body.dataset.module,
});
let open = null; // The open tab

// =============================================================================
// Sections
// =============================================================================

function openTab() {
    const tabs = TABS.filter(t => t.isShown?.() ?? true);
    const tab = tabs.find(t => `#${t.id}` === location.hash) ?? tabs[0];
    if (open?.id === tab.id) return;
    closeTab();
    open = { id: tab.id, ...tab.create({ client }) };
    element('admin-view').replaceChildren(open.element);
    element('admin-tabs').replaceChildren(...tabs.map(t => h('a', {
        href: `#${t.id}`,
        className: 'admin-tab',
        'aria-current': t === tab ? 'page' : null,
    }, t.title)));
}

function closeTab() {
    open?.close?.();
    open = null;
    element('admin-view').replaceChildren();
    document.querySelectorAll('.admin-dialog').forEach(dialog => dialog.close());
}

/** Show the sign-in form or the sections, depending on who is signed in. */
function show() {
    const user = client.getCurrentUser();
    element('admin-app').hidden = !user?.isAdmin;
    element('admin-sign-in').hidden = Boolean(user?.isAdmin);
    element('admin-logout').hidden = !user;
    element('admin-sign-in-note').textContent = user
        ? `${user.username} is not an admin. Sign in with an admin account.`
        : 'Sign in with an admin account.';
    if (client.isConnected()) element('admin-status').textContent = user ? `Signed in as ${user.username}` : '';
    if (user?.isAdmin) openTab();
    else closeTab();
}

client.onChange = changed => {
    if (changed.has('user')) show();
    open?.update?.();
};
client.onDisconnect = () => {
    element('admin-status').textContent = client.intentionalDisconnect ? '' : 'Connection lost. Reconnecting…';
};
window.addEventListener('hashchange', () => client.getCurrentUser()?.isAdmin && openTab());

// =============================================================================
// Signing in and out
// =============================================================================

element('admin-sign-in-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    const submit = form.querySelector('button');
    submit.disabled = true;
    element('admin-sign-in-error').textContent = '';
    const password = form.password.value;
    form.password.value = '';
    const result = await client.loginUser(form.username.value.trim(), password);
    submit.disabled = false;
    if (!result.ok) element('admin-sign-in-error').textContent = result.error;
    show();
});

element('admin-logout').addEventListener('click', async () => {
    await client.logoutUser().catch(() => {});
    show();
});

// =============================================================================
// Light and dark, shared with the game
// =============================================================================

function showTheme() {
    const isLight = localStorage.getItem('theme') === 'light';
    document.body.classList.toggle('light-mode', isLight);
    element('admin-theme').textContent = isLight ? 'Dark mode' : 'Light mode';
}
element('admin-theme').addEventListener('click', () => {
    localStorage.setItem('theme', document.body.classList.contains('light-mode') ? 'dark' : 'light');
    showTheme();
});
showTheme();

element('admin-status').textContent = 'Connecting…';
client.connect().catch(() => {}).then(show);
