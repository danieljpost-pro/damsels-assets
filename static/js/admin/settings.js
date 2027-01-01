/** How the game plays. Only shown on sites that have such settings. */

import { act, button, field, h, input, option, toast } from './ui.js';

const HOUR = 3600;

export function settingsTab({ client }) {
    const hours = input({ type: 'number', min: 0, step: 'any', placeholder: 'For ever' });
    let shown;

    /** Fill in the server's value, but not over what someone is typing. */
    function update() {
        const seconds = client.rows('settings')[0]?.xp_ttl_seconds ?? null;
        if (seconds === shown) return;
        shown = seconds;
        hours.value = seconds === null ? '' : Number(seconds) / HOUR;
    }
    update();

    const save = () => act(async () => {
        const seconds = Math.round(Number(hours.value) * HOUR);
        await client.run('admin_set_xp_lifetime', hours.value.trim() === '' ? option(null) : { some: seconds });
    }, 'Saved how long XP lasts');

    return {
        element: h('div', { className: 'admin-fields' },
            field('Hours that XP lasts', hours,
                'When XP expires, the activity that earned it can be done again. XP already earned keeps its old end. Leave empty for XP that lasts for ever; activities can then be done once.'),
            h('div', {}, button('Save', save, { className: 'admin-button admin-button--primary' }))),
        update,
    };
}
