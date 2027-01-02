/**
 * "Your Rooms": open rooms this user has been in, with one tap to go back.
 */

/** The list is above everything else on the room screen, so keep it short. */
const MOST = 5;

const element = id => document.getElementById(id);

/** "14:05" if that was today, or else "2026-12-31". Takes microseconds since 1970. */
function when(micros) {
    const pad = number => String(number).padStart(2, '0');
    const day = date => [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
    const then = new Date(micros / 1000);
    return day(then) === day(new Date()) ? `${pad(then.getHours())}:${pad(then.getMinutes())}` : day(then);
}

function whoIsThere({ people, role, visitedAt }) {
    // Without a last role there was no visit that is known of
    if (people === 0) return role ? `Nobody there now, last visit ${when(visitedAt)}` : 'Nobody there now';
    return people === 1 ? '1 person there now' : `${people} people there now`;
}

function make(tag, className, text = '') {
    const made = document.createElement(tag);
    made.className = className;
    made.textContent = text;
    return made;
}

/**
 * `getRooms` returns the rooms, first the one to show first. `rejoin` goes in
 * with the last role and returns `{ ok, error }`. `chooseRole` lets the user
 * pick another one.
 */
export function createRoomList({ getRooms, rejoin, chooseRole }) {
    const list = element('your-rooms-list');
    const error = element('your-rooms-error');
    let drawn = '';

    function item(room) {
        const about = make('div', 'your-rooms__about');
        about.append(
            make('span', 'your-rooms__name', room.name),
            make('span', 'your-rooms__code', room.code),
            make('span', 'your-rooms__people', whoIsThere(room)),
        );
        
        // Without a last role there is nothing to offer but the choice
        const back = make('button', 'btn btn--primary', room.role ? `Rejoin as ${room.role}` : 'Rejoin');
        back.addEventListener('click', async () => {
            if (!room.role) return chooseRole(room);
            error.textContent = '';
            back.disabled = true;
            const result = await rejoin(room).catch(() => ({ ok: false, error: 'Cannot reach the server. Please try again.' }));
            back.disabled = false;
            if (!result.ok) error.textContent = result.error;
        });
        
        const row = make('li', `your-rooms__room${room.people ? ' your-rooms__room--busy' : ''}`);
        row.append(about, back);
        if (room.role) {
            const other = make('button', 'btn btn--secondary', 'Other role');
            other.addEventListener('click', () => chooseRole(room));
            row.append(other);
        }
        return row;
    }

    return {
        draw() {
            const rooms = getRooms().slice(0, MOST);
            element('your-rooms').classList.toggle('hidden', rooms.length === 0);
            
            const content = JSON.stringify(rooms);
            if (content === drawn) return; // Redrawing would take a button away while it is pressed
            drawn = content;
            error.textContent = '';
            list.replaceChildren(...rooms.map(item));
        },
    };
}
