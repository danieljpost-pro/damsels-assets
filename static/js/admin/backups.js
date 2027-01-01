/** Backups: make, download, restore and delete. */

import { act, askFirst, button, dateTime, field, h, input, openDialog, size, table, toast } from './ui.js';

export function backupsTab({ client }) {
    const list = h('div');

    async function load() {
        let backups;
        try {
            backups = await client.api('/backups');
        } catch (problem) {
            list.replaceChildren(h('p', { className: 'admin-empty' }, problem.message));
            return;
        }
        list.replaceChildren(table(['Backup', 'Made', 'Size', ''], backups.map(backup => h('tr', {},
            h('th', { scope: 'row' }, backup.name),
            h('td', {}, dateTime(backup.created)),
            h('td', {}, size(backup.bytes)),
            h('td', { className: 'admin-table__actions' },
                button('Download', event => busy(event.target, () => download(backup.name))),
                button('Restore…', () => restore(backup)),
                button('Delete', () => askFirst(`Delete ${backup.name}?`, 'It cannot be restored afterwards.', 'Delete', async () => {
                    await client.api(`/backups/${backup.name}`, { method: 'DELETE' });
                    toast(`Deleted ${backup.name}`);
                    await load();
                }))))), 'No backups yet.'));
    }

    async function busy(target, action, done) {
        target.disabled = true;
        await act(action, done);
        target.disabled = false;
    }

    async function download(name) {
        const response = await client.request(`/backups/${name}/file`);
        const link = h('a', { href: URL.createObjectURL(await response.blob()), download: name });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    }

    function restore(backup) {
        const first = h('input', { type: 'checkbox', checked: true });
        const name = input({ required: true, autocomplete: 'off', spellcheck: false });
        openDialog({
            title: `Restore the backup of ${dateTime(backup.created)}?`,
            submit: 'Restore',
            danger: true,
            body: h('div', { className: 'admin-fields' },
                h('p', {}, 'The whole game goes back to that moment: accounts, passwords, XP, activities, domains and history. Everyone is disconnected for a few seconds and loses their seat in a room.'),
                h('label', { className: 'admin-check' }, first, ' Back up first, so that you can undo this'),
                field('Type the backup’s name to confirm', name, backup.name)),
            save: async () => {
                const answer = await client.api(`/backups/${backup.name}/restore`, {
                    method: 'POST',
                    body: { confirm: name.value.trim(), back_up_first: first.checked },
                });
                toast(answer.previous ? `Restored. To undo it, restore ${answer.previous}` : 'Restored');
                await load().catch(() => {});
            },
        });
    }
    load();

    return {
        element: h('div', {},
            h('div', { className: 'admin-filters' },
                h('p', { className: 'admin-hint' }, 'The game keeps running while you back up. Backups hold all accounts and scrambled passwords, so keep downloads private. They are stored on the same drive as the game: download one now and then in case the drive fails.'),
                button('Back up now', event => busy(event.target, async () => {
                    await client.api('/backups', { method: 'POST' });
                    await load();
                }, 'Backup made'), { className: 'admin-button admin-button--primary' })),
            list),
    };
}
