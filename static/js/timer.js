/**
 * The room's countdown: everyone sees it, and a parent can set it.
 */

const element = id => document.getElementById(id);

/** 75 seconds as "1:15", and an hour as "1:00:00". */
export function clockText(ms) {
    const seconds = Math.ceil(ms / 1000);
    const parts = [Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, '0'));
    const hours = Math.floor(seconds / 3600);
    return hours ? `${hours}:${parts.join(':')}` : `${Number(parts[0])}:${parts[1]}`;
}

/**
 * `getTimer` returns the countdown or null, and `canSet` whether to offer the
 * controls. `set` takes seconds; it and `stop` return `{ ok, error }`.
 */
export function createRoomTimer({ getTimer, canSet, set, stop }) {
    const box = element('room-timer');
    const form = element('room-timer-form');
    const minutes = element('room-timer-minutes');
    let interval = null;

    function draw() {
        const timer = getTimer();
        box.classList.toggle('hidden', !timer);
        form.classList.toggle('hidden', !canSet());
        element('room-timer-stop').classList.toggle('hidden', !timer);
        if (!timer || timer.left === 0) {
            clearInterval(interval);
            interval = null;
        } else {
            interval ??= setInterval(draw, 250);
        }
        if (!timer) return;
        
        const isDone = timer.left === 0;
        box.classList.toggle('room-timer--done', isDone);
        element('room-timer-clock').textContent = clockText(timer.left);
        element('room-timer-left').style.width = `${Math.min(100, 100 * timer.left / timer.total)}%`;
        // Only written when it changes, as screen readers announce it
        const text = isDone ? "Time's up!" : '';
        if (element('room-timer-done').textContent !== text) element('room-timer-done').textContent = text;
    }

    async function run(action) {
        const result = await action().catch(() => ({ ok: false, error: 'Cannot reach the server. Please try again.' }));
        element('room-timer-error').textContent = result.ok ? '' : result.error;
        return result.ok;
    }

    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (await run(() => set(Math.round(Number(minutes.value) * 60)))) minutes.value = '';
    });
    form.querySelectorAll('[data-minutes]').forEach(button => {
        button.addEventListener('click', () => run(() => set(Number(button.dataset.minutes) * 60)));
    });
    element('room-timer-stop').addEventListener('click', () => run(stop));

    return { draw };
}
