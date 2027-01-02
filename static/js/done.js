/**
 * "I'm done!": a child asks for a check, and the parents in the room are told.
 */

const element = id => document.getElementById(id);

/** Two short notes. Browsers only allow it once the page has been clicked. */
function chime() {
    if (!navigator.userActivation?.hasBeenActive) return;
    const audio = new AudioContext();
    [660, 880].forEach((frequency, i) => {
        const start = audio.currentTime + i * 0.18;
        const note = audio.createOscillator();
        const volume = audio.createGain();
        note.frequency.value = frequency;
        volume.gain.setValueAtTime(0.2, start);
        volume.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
        note.connect(volume).connect(audio.destination);
        note.start(start);
        note.stop(start + 0.4);
        if (i === 1) note.onended = () => audio.close();
    });
}

/**
 * `getActivity` returns the activity in progress or null, with a `done` flag for
 * each participant. `getMe` returns the player's id, and `isParent` whether they
 * are one. `claim` and `reject` return `{ ok, error }`.
 */
export function createDoneCheck({ getActivity, getMe, isParent, claim, reject }) {
    const list = element('done-claims');
    const box = element('im-done');
    const button = element('btn-im-done');
    const pageTitle = document.title;
    let told = new Set(); // Claims a parent has been told about
    let asked = null; // The participation this child has asked a check for
    let current = null; // The activity on screen

    async function run(action, pressed) {
        pressed.disabled = true;
        const result = await action().catch(() => ({ ok: false, error: 'Cannot reach the server. Please try again.' }));
        pressed.disabled = false;
        if (!result.ok) alert(result.error);
    }

    function row(activity, child) {
        const text = document.createElement('span');
        text.textContent = `🙌 ${child.username} is done with ${activity.activity?.name ?? 'an activity'}`;
        const notYet = document.createElement('button');
        notYet.className = 'btn btn--secondary';
        notYet.textContent = 'Not yet';
        notYet.addEventListener('click', () => run(() => reject(activity.id, child.playerId), notYet));
        const item = document.createElement('div');
        item.className = 'done-claims__item';
        item.append(text, notYet);
        return item;
    }

    function drawParent(activity) {
        const waiting = isParent() && activity ? activity.participants.filter(p => p.done) : [];
        list.classList.toggle('hidden', waiting.length === 0);
        document.title = waiting.length ? `(${waiting.length}) ${pageTitle}` : pageTitle;
        
        const claims = new Set(waiting.map(p => p.id));
        const isSame = claims.size === told.size && [...claims].every(id => told.has(id));
        if (isSame) return; // Redrawing would take a button away while it is pressed
        if ([...claims].some(id => !told.has(id))) chime();
        told = claims;
        list.replaceChildren(...waiting.map(child => row(activity, child)));
    }

    function drawChild(activity) {
        const own = activity?.participants.find(p => p.playerId === getMe() && p.role === 'Child');
        box.classList.toggle('hidden', !own || isParent());
        if (!own) return;
        
        const wasSentBack = !own.done && asked === own.id;
        if (own.done) asked = own.id;
        button.classList.toggle('hidden', own.done);
        const text = own.done ? '🦉 Waiting for a parent to check.'
            : wasSentBack ? 'Not quite yet. Have another look!'
            : '';
        if (element('im-done-text').textContent !== text) element('im-done-text').textContent = text;
    }

    button.addEventListener('click', () => current && run(() => claim(current.id), button));

    return {
        draw() {
            current = getActivity();
            drawParent(current);
            drawChild(current);
        },
    };
}
