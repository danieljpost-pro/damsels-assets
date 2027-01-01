/** Domains: adult mode for each address the game is served on. */

import { askFirst, button, field, h, input, openDialog, table, toast, toggle } from './ui.js';

export function domainsTab({ client }) {
    const here = h('div');
    const list = h('div');

    function addDomain(domain = '') {
        const name = input({ value: domain, required: true, placeholder: 'play.example.com' });
        const adult = h('input', { type: 'checkbox' });
        openDialog({
            title: 'Add a domain',
            submit: 'Add domain',
            body: h('div', { className: 'admin-fields' },
                field('Domain', name, 'Without https:// or a port. An address like 10.0.0.89 works too.'),
                h('label', { className: 'admin-check' }, adult, ' Adult mode')),
            save: async () => {
                await client.run('admin_set_site', name.value, adult.checked);
                toast(`Added ${name.value.trim().toLowerCase()}`);
            },
        });
    }

    function change(site) {
        const text = site.adult
            ? 'Adult categories and activities disappear at once for everyone on this domain and for the rooms they are in. Adult activities under way there are cancelled.'
            : 'Everyone on this domain gets the adult categories and activities at once.';
        askFirst(`Turn adult mode ${site.adult ? 'off' : 'on'} for ${site.domain}?`, text, `Turn ${site.adult ? 'off' : 'on'}`, async () => {
            await client.run('admin_set_site', site.domain, !site.adult);
            toast(`Adult mode is ${site.adult ? 'off' : 'on'} for ${site.domain}`);
        });
    }

    function update() {
        const current = client.site?.[0];
        const sites = client.rows('site').sort((a, b) => a.domain.localeCompare(b.domain));
        here.replaceChildren(current && !sites.some(site => site.domain === current)
            ? h('p', {}, `You are on ${current}, which is not listed. `, button('Add it', () => addDomain(current)))
            : '');
        list.replaceChildren(table(['Domain', 'Adult mode', ''], sites.map(site => h('tr', {},
            h('th', { scope: 'row' }, site.domain, site.domain === current && h('span', { className: 'admin-hint' }, ' (you are here)')),
            h('td', {}, toggle(`Adult mode for ${site.domain}`, site.adult, () => change(site))),
            h('td', { className: 'admin-table__actions' }, button('Remove', () => askFirst(
                `Remove ${site.domain}?`, 'The game keeps working there, with adult mode off.', 'Remove',
                async () => {
                    await client.run('admin_delete_site', site.domain);
                    toast(`Removed ${site.domain}`);
                },
            ))))), 'No domains yet, so adult mode is off everywhere.'));
    }
    update();

    return {
        element: h('div', {},
            h('div', { className: 'admin-filters' },
                h('p', { className: 'admin-hint' }, 'Adult mode is off on every domain that is not listed. In a shared room, one person on a domain without it hides adult activities for all.'),
                button('Add domain', () => addDomain(), { className: 'admin-button admin-button--primary' })),
            here, list),
        update,
    };
}
