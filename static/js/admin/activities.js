/** Activities: search, add, edit and delete, with their links and video. */

import { createVideoEmbed } from '../video.js';
import { askFirst, badge, button, field, h, input, openDialog, option, plural, select, table, textarea, toast } from './ui.js';

const byName = (a, b) => a.name.localeCompare(b.name);
const byOrder = (a, b) => a.displayOrder - b.displayOrder || byName(a, b);

/**
 * A list of things linked to the activity, and a drop-down to add more.
 * `chosen` maps an ID to its note (or null), and changes as the admin picks.
 */
function picker({ chosen, options, nameOf, prompt, withNotes, markChanged }) {
    const list = h('ul', { className: 'admin-picks' });
    const add = select([], undefined, {
        'aria-label': prompt,
        onchange: () => {
            chosen.set(Number(add.value), null);
            render();
        },
    });
    function render() {
        list.replaceChildren(...[...chosen].map(([id, note]) => h('li', { className: 'admin-pick' },
            h('span', {}, nameOf(id)),
            withNotes && input({ value: note ?? '', placeholder: 'Note (optional)', 'aria-label': `Note for ${nameOf(id)}`, oninput: event => chosen.set(id, event.target.value.trim() || null) }),
            button('Remove', () => { chosen.delete(id); markChanged(); render(); }, { 'aria-label': `Remove ${nameOf(id)}` }))));
        add.replaceChildren(...select([['', prompt], ...options(chosen)], '').children);
        add.value = '';
    }
    render();
    return { element: h('div', { className: 'admin-picker' }, list, add), render };
}

/** Add what was picked and remove what was not, compared with the saved links. */
async function saveLinks({ saved, chosen, add, remove }) {
    for (const [id, link] of saved) {
        if (!chosen.has(id) || chosen.get(id) !== (link.notes ?? null)) await remove(link.id);
    }
    for (const [id, note] of chosen) {
        if (!saved.has(id) || (saved.get(id).notes ?? null) !== note) await add(id, note);
    }
}

function editActivity(client, activity) {
    let id = activity?.id;
    const categories = client.rows('category').sort(byOrder);
    const name = input({ value: activity?.name ?? '', required: true });
    const category = select(categories.map(c => [c.id, c.adult ? `${c.name} (18+)` : c.name]), activity?.categoryId);
    const kind = select([['Activity', 'Activity'], ['Skill', 'Skill']], activity?.kind ?? 'Activity');
    const description = textarea(activity?.description ?? '', 2);
    const instructions = textarea(activity?.instructions ?? '', 6);
    const number = value => input({ type: 'number', min: 0, step: 1, required: true, value });
    const xpRequired = number(activity?.xpRequired ?? 0);
    const xpReward = number(activity?.xpReward ?? 10);

    // Video link, shown below as players will see it
    const video = input({ type: 'url', placeholder: 'https://…', value: activity?.videoUrl ?? '', onchange: () => showVideo() });
    const preview = h('div', { className: 'admin-preview' });
    function showVideo() {
        const embed = video.value.trim() ? createVideoEmbed(video.value.trim()) : null;
        const note = {
            player: null,
            file: null,
            link: 'Players get this as a link to open. Only YouTube, Vimeo and video files (MP4, WebM, OGG, MOV) play on the page.',
        };
        preview.replaceChildren(...(embed
            ? [embed.element, note[embed.kind] && h('p', { className: 'admin-hint' }, note[embed.kind])].filter(Boolean)
            : [video.value.trim() && h('p', { className: 'admin-hint' }, 'Enter a full link that starts with https://')].filter(Boolean)));
    }
    showVideo();

    // Links to other activities and to equipment
    const savedLinks = (rows, key) => new Map(rows.filter(link => link.activity_id === id).map(link => [link[key], link]));
    const savedNeeds = () => savedLinks(client.rows('prerequisite'), 'prerequisite_id');
    const savedItems = () => savedLinks(client.rows('activity_equipment'), 'equipment_id');
    const needs = new Map([...savedNeeds().keys()].map(key => [key, null]));
    const items = new Map([...savedItems()].map(([key, link]) => [key, link.notes ?? null]));
    const markChanged = () => dialog.querySelector('form').dispatchEvent(new Event('input'));
    const needPicker = picker({
        chosen: needs, markChanged, prompt: 'Add one…',
        nameOf: key => client.cache.activity.get(key)?.name ?? `#${key}`,
        options: chosen => categories.map(c => ({
            label: c.name,
            options: client.rows('activity').filter(a => a.categoryId === c.id && a.id !== id && !chosen.has(a.id)).sort(byName).map(a => [a.id, a.name]),
        })).filter(group => group.options.length),
    });
    const itemPicker = picker({
        chosen: items, markChanged, prompt: 'Add equipment…', withNotes: true,
        nameOf: key => client.cache.equipment.get(key)?.name ?? `#${key}`,
        options: chosen => client.rows('equipment').filter(e => !chosen.has(e.id)).sort(byName).map(e => [e.id, e.name]),
    });

    async function save() {
        const values = [
            Number(category.value), { [kind.value]: [] }, name.value, description.value, instructions.value,
            option(video.value.trim()), Number(xpRequired.value), Number(xpReward.value),
        ];
        const isNew = id === undefined;
        if (isNew) {
            const known = new Set(client.cache.activity.keys());
            await client.run('admin_create_activity', ...values);
            // Keep the new ID: if a link fails below, saving again must not add a second activity
            const created = await client.waitFor(() => client.rows('activity').find(a => !known.has(a.id) && a.name === name.value.trim()));
            if (!created) throw new Error('The activity was added, but the page has not received it yet. Close this and open it from the list.');
            id = created.id;
        } else {
            await client.run('admin_update_activity', id, ...values);
        }
        await saveLinks({
            saved: savedNeeds(), chosen: needs,
            add: key => client.run('admin_add_prerequisite', id, key),
            remove: link => client.run('admin_remove_prerequisite', link),
        });
        await saveLinks({
            saved: savedItems(), chosen: items,
            add: (key, note) => client.run('admin_add_activity_equipment', id, key, option(note)),
            remove: link => client.run('admin_remove_activity_equipment', link),
        });
        toast(isNew ? `Added ${name.value.trim()}` : `Saved ${name.value.trim()}`);
    }

    const dialog = openDialog({
        title: activity ? `Edit ${activity.name}` : 'Add an activity',
        submit: activity ? 'Save' : 'Add activity',
        save,
        extra: activity && button('Delete…', () => askFirst(
            `Delete ${activity.name}?`,
            'It disappears for everyone at once. If a room is doing it now, it is cancelled there. Players keep the XP they earned with it.',
            'Delete',
            async () => {
                await client.run('admin_delete_activity', activity.id);
                dialog.close();
                toast(`Deleted ${activity.name}`);
            },
        ), { className: 'admin-button admin-button--left' }),
        body: h('div', { className: 'admin-fields' },
            field('Name', name),
            h('div', { className: 'admin-fields__row' }, field('Category', category), field('Type', kind, 'Skills can be prerequisites for activities.')),
            field('Description', description),
            field('Instructions', instructions),
            field('Video link', video),
            preview,
            h('div', { className: 'admin-fields__row' },
                field('XP needed', xpRequired, 'A player must have this much before it appears.'),
                field('XP reward', xpReward, 'Earned the first time only.')),
            h('fieldset', { className: 'admin-field' }, h('legend', {}, 'Must be done first'), needPicker.element),
            h('fieldset', { className: 'admin-field' }, h('legend', {}, 'Equipment'), itemPicker.element)),
    });
}

export function activitiesTab({ client }) {
    const search = input({ type: 'search', placeholder: 'Search by name', 'aria-label': 'Search by name', oninput: () => update() });
    const category = select([['', 'All categories']], '', { 'aria-label': 'Category', onchange: () => update() });
    const only = select([['', 'All'], ['video', 'With a video'], ['none', 'Without a video']], '', { 'aria-label': 'Video', onchange: () => update() });
    const count = h('span', { className: 'admin-hint', role: 'status' });
    const list = h('div');

    function update() {
        const categories = client.rows('category').sort(byOrder);
        const picked = category.value;
        category.replaceChildren(...select([['', 'All categories'], ...categories.map(c => [c.id, c.name])]).children);
        category.value = categories.some(c => String(c.id) === picked) ? picked : '';

        const text = search.value.trim().toLowerCase();
        const position = new Map(categories.map((c, i) => [c.id, i]));
        const found = client.rows('activity')
            .filter(a => a.name.toLowerCase().includes(text))
            .filter(a => !category.value || a.categoryId === Number(category.value))
            .filter(a => !only.value || Boolean(a.videoUrl) === (only.value === 'video'))
            .sort((a, b) => position.get(a.categoryId) - position.get(b.categoryId) || byName(a, b));
        count.textContent = plural(found.length, 'activity', 'activities');
        list.replaceChildren(table(['Name', 'Category', 'Type', 'XP needed', 'XP reward', 'Video'], found.map(activity => {
            const group = client.cache.category.get(activity.categoryId);
            return h('tr', {},
                h('th', { scope: 'row' }, button(activity.name, () => editActivity(client, activity), { className: 'admin-link' })),
                h('td', {}, group?.name ?? '', group?.adult && badge('18+', 'adult')),
                h('td', {}, activity.kind),
                h('td', { className: 'admin-table__number' }, activity.xpRequired),
                h('td', { className: 'admin-table__number' }, activity.xpReward),
                h('td', {}, activity.videoUrl ? 'Yes' : ''));
        }), 'No activity matches.'));
    }
    update();

    return {
        element: h('div', {},
            h('div', { className: 'admin-filters' }, search, category, only, count,
                button('Add activity', () => editActivity(client), { className: 'admin-button admin-button--primary' })),
            list),
        update,
    };
}
