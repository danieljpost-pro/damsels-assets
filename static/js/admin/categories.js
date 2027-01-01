/** Categories: add, edit, reorder, mark as adult and delete. */

import { act, askFirst, badge, button, field, h, input, openDialog, plural, table, textarea, toast } from './ui.js';

function editCategory(client, category) {
    const name = input({ value: category?.name ?? '', required: true });
    const description = textarea(category?.description ?? '', 2);
    const adult = h('input', { type: 'checkbox', checked: category?.adult ?? false });
    openDialog({
        title: category ? `Edit ${category.name}` : 'Add a category',
        submit: category ? 'Save' : 'Add category',
        body: h('div', { className: 'admin-fields' },
            field('Name', name),
            field('Description', description),
            h('label', { className: 'admin-check' }, adult, ' Adult (18+)'),
            h('p', { className: 'admin-hint' }, 'Adult categories and their activities are only sent to people on domains with adult mode on.')),
        save: async () => {
            if (category) {
                await client.run('admin_update_category', category.id, name.value, description.value, category.displayOrder, adult.checked);
                toast(`Saved ${name.value.trim()}`);
            } else {
                const last = Math.max(0, ...client.rows('category').map(c => c.displayOrder));
                await client.run('admin_create_category', name.value, description.value, last + 1, adult.checked);
                toast(`Added ${name.value.trim()}`);
            }
        },
    });
}

export function categoriesTab({ client }) {
    const list = h('div');

    function update() {
        const categories = client.rows('category').sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
        const counts = Map.groupBy(client.rows('activity'), activity => activity.categoryId);
        const move = (from, to) => act(() => {
            const ids = categories.map(c => c.id);
            ids.splice(to, 0, ...ids.splice(from, 1));
            return client.run('admin_order_categories', ids);
        });
        list.replaceChildren(table(['Order', 'Name', 'Description', 'Activities', ''], categories.map((category, i) => {
            const count = counts.get(category.id)?.length ?? 0;
            return h('tr', {},
                h('td', { className: 'admin-table__actions' },
                    button('↑', () => move(i, i - 1), { disabled: i === 0, 'aria-label': `Move ${category.name} up` }),
                    button('↓', () => move(i, i + 1), { disabled: i === categories.length - 1, 'aria-label': `Move ${category.name} down` })),
                h('th', { scope: 'row' }, button(category.name, () => editCategory(client, category), { className: 'admin-link' }), category.adult && badge('18+', 'adult')),
                h('td', { className: 'admin-table__text' }, category.description),
                h('td', { className: 'admin-table__number' }, count),
                h('td', { className: 'admin-table__actions' }, button('Delete', () => askFirst(
                    `Delete ${category.name}?`, 'It also disappears from people’s preferences.', 'Delete',
                    async () => {
                        await client.run('admin_delete_category', category.id);
                        toast(`Deleted ${category.name}`);
                    },
                ), { disabled: count > 0, title: count > 0 ? `Move or delete its ${plural(count, 'activity', 'activities')} first` : '' })));
        }), 'There are no categories yet.'));
    }
    update();

    return {
        element: h('div', {},
            h('div', { className: 'admin-filters' },
                h('p', { className: 'admin-hint' }, 'A category can be deleted once it has no activities.'),
                button('Add category', () => editCategory(client), { className: 'admin-button admin-button--primary' })),
            list),
        update,
    };
}
