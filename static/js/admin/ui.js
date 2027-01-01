/**
 * Small building blocks for the admin page.
 */

/**
 * Build an element. Strings are added as text, never as HTML, because names and
 * descriptions come from other people.
 */
export function h(tag, props = {}, ...children) {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
        if (value === undefined || value === null) continue;
        if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
        else if (name in element) element[name] = value;
        else element.setAttribute(name, value);
    }
    element.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false));
    return element;
}

export const button = (text, onclick, props = {}) => h('button', { type: 'button', className: 'admin-button', onclick, ...props }, text);

/** A labelled form field. `hint` explains it in a sentence. */
let fieldCount = 0;
export function field(label, input, hint) {
    input.id ||= `admin-field-${++fieldCount}`;
    const note = hint && h('small', { className: 'admin-hint', id: `${input.id}-hint` }, hint);
    if (note) input.setAttribute('aria-describedby', note.id);
    return h('div', { className: 'admin-field' }, h('label', { htmlFor: input.id }, label), input, note);
}

export const input = props => h('input', { type: 'text', className: 'admin-input', ...props });
export const textarea = (value, rows) => h('textarea', { className: 'admin-input', value, rows });

/** A drop-down. Options are `[value, text]` pairs, or `{ label, options }` groups. */
export function select(options, value, props = {}) {
    const build = entry => Array.isArray(entry)
        ? h('option', { value: entry[0] }, entry[1])
        : h('optgroup', { label: entry.label }, entry.options.map(build));
    const element = h('select', { className: 'admin-input', ...props }, options.map(build));
    if (value !== undefined) element.value = value;
    return element;
}

export function table(headings, rows, empty) {
    if (rows.length === 0) return h('p', { className: 'admin-empty' }, empty);
    return h('div', { className: 'admin-table-box' },
        h('table', { className: 'admin-table' },
            h('thead', {}, h('tr', {}, headings.map(text => h('th', { scope: 'col' }, text)))),
            h('tbody', {}, rows)));
}

export const badge = (text, kind) => h('span', { className: `admin-badge admin-badge--${kind}` }, text);

export function toast(message) {
    const element = h('p', { className: 'admin-toast' }, message);
    document.getElementById('admin-toasts').append(element);
    setTimeout(() => element.remove(), 5000);
}

/**
 * A form in a dialog. `save` may throw: its message is shown and the dialog
 * stays open. Closing with unsaved changes asks first.
 */
export function openDialog({ title, body, submit, danger = false, save, extra }) {
    const error = h('p', { className: 'admin-error', role: 'alert' });
    const submitButton = submit && h('button', {
        type: 'submit',
        className: `admin-button admin-button--${danger ? 'danger' : 'primary'}`,
    }, submit);
    let isChanged = false;
    let isBusy = false;
    const mayClose = () => !isBusy && (!save || !isChanged || confirm('Close without saving your changes?'));

    const form = h('form', {
        className: 'admin-dialog__form',
        oninput: () => { isChanged = true; },
        onsubmit: async event => {
            event.preventDefault();
            if (isBusy || !save) return;
            isBusy = true;
            submitButton.disabled = true;
            error.textContent = '';
            try {
                await save();
                dialog.close();
            } catch (problem) {
                error.textContent = problem.message;
            } finally {
                isBusy = false;
                submitButton.disabled = false;
            }
        },
    },
        h('h2', { className: 'admin-dialog__title' }, title),
        body,
        error,
        h('div', { className: 'admin-dialog__buttons' },
            extra,
            button(save ? 'Cancel' : 'Close', () => mayClose() && dialog.close()),
            submitButton));

    const dialog = h('dialog', {
        className: 'admin-dialog',
        oncancel: event => { if (!mayClose()) event.preventDefault(); },
        onclose: () => dialog.remove(),
    }, form);
    document.getElementById('admin').append(dialog);
    dialog.showModal();
    return dialog;
}

/** Ask before something that is hard to undo. `save` runs on yes. */
export const askFirst = (title, text, submit, save) =>
    openDialog({ title, body: h('p', {}, text), submit, danger: true, save });

/** Run an action from a button that has no dialog, and report how it went. */
export async function act(action, done) {
    try {
        await action();
        if (done) toast(done);
    } catch (problem) {
        openDialog({ title: 'That did not work', body: h('p', {}, problem.message) });
    }
}

/** A switch that only moves when the server has agreed. */
export function toggle(label, checked, change) {
    return h('button', {
        type: 'button',
        role: 'switch',
        className: 'admin-switch',
        'aria-checked': String(checked),
        'aria-label': label,
        onclick: change,
    }, h('span', { className: 'admin-switch__text' }, checked ? 'On' : 'Off'));
}

export const option = value => (value ? { some: value } : { none: [] });

const pad = number => String(number).padStart(2, '0');
export function clock(ms, withSeconds = false) {
    const date = new Date(ms);
    return `${pad(date.getHours())}:${pad(date.getMinutes())}${withSeconds ? `:${pad(date.getSeconds())}` : ''}`;
}
export function dateTime(ms) {
    const date = new Date(ms);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${clock(ms)}`;
}
export function size(bytes) {
    const units = ['bytes', 'KB', 'MB', 'GB'];
    const step = Math.min(units.length - 1, Math.floor(Math.log10(Math.max(bytes, 1)) / 3));
    return `${(bytes / 1000 ** step).toFixed(step > 1 ? 1 : 0)} ${units[step]}`;
}
export const plural = (count, one, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
