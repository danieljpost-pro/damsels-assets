/** Equipment: the list that activities pick from. */

import { askFirst, button, field, h, input, openDialog, option, plural, table, toast } from './ui.js';

function editEquipment(client, item) {
    const name = input({ value: item?.name ?? '', required: true });
    const description = input({ value: item?.description ?? '' });
    openDialog({
        title: item ? `Edit ${item.name}` : 'Add equipment',
        submit: item ? 'Save' : 'Add equipment',
        body: h('div', { className: 'admin-fields' }, field('Name', name), field('Description', description)),
        save: async () => {
            const values = [name.value, option(description.value.trim())];
            if (item) await client.run('admin_update_equipment', item.id, ...values);
            else await client.run('admin_create_equipment', ...values);
            toast(`${item ? 'Saved' : 'Added'} ${name.value.trim()}`);
        },
    });
}

export function equipmentTab({ client }) {
    const search = input({ type: 'search', placeholder: 'Search by name', 'aria-label': 'Search by name', oninput: () => update() });
    const list = h('div');

    function update() {
        const text = search.value.trim().toLowerCase();
        const uses = Map.groupBy(client.rows('activity_equipment'), link => link.equipment_id);
        const items = client.rows('equipment').filter(e => e.name.toLowerCase().includes(text)).sort((a, b) => a.name.localeCompare(b.name));
        list.replaceChildren(table(['Name', 'Description', 'Used by', ''], items.map(item => {
            const count = uses.get(item.id)?.length ?? 0;
            return h('tr', {},
                h('th', { scope: 'row' }, button(item.name, () => editEquipment(client, item), { className: 'admin-link' })),
                h('td', { className: 'admin-table__text' }, item.description ?? ''),
                h('td', {}, count ? plural(count, 'activity', 'activities') : ''),
                h('td', { className: 'admin-table__actions' }, button('Delete', () => askFirst(
                    `Delete ${item.name}?`,
                    count ? `It is removed from ${plural(count, 'activity', 'activities')} too.` : 'No activity uses it.',
                    'Delete',
                    async () => {
                        await client.run('admin_delete_equipment', item.id);
                        toast(`Deleted ${item.name}`);
                    },
                ))));
        }), 'No equipment matches.'));
    }
    update();

    return {
        element: h('div', {},
            h('div', { className: 'admin-filters' }, search,
                button('Add equipment', () => editEquipment(client), { className: 'admin-button admin-button--primary' })),
            list),
        update,
    };
}
