/**
 * The game client with the admin's own data: every category and activity,
 * equipment, domains and the change history. The server sends these rows only
 * to signed-in admins.
 */

import { SpacetimeDBClient } from '../spacetimedb-client.js';

const SOURCES = {
    my_user: 'user',
    admin_category: 'category',
    admin_activity: 'activity',
    admin_prerequisite: 'prerequisite',
    admin_equipment: 'equipment',
    admin_activity_equipment: 'activity_equipment',
    admin_activity_stats: 'activity_stats',
    admin_settings: 'settings',
    admin_site: 'site',
    admin_history: 'history',
};

/** Columns in the order the server sends them, and how to read each one. */
const value = v => v;
const option = v => (Array.isArray(v) ? (v[0] === 0 ? v[1] : null) : v?.some ?? null);
const time = v => Number(Array.isArray(v) ? v[0] : v.__timestamp_micros_since_unix_epoch__) / 1000;
const COLUMNS = {
    prerequisite: { id: value, activity_id: value, prerequisite_id: value },
    equipment: { id: value, name: value, description: option },
    activity_equipment: { id: value, activity_id: value, equipment_id: value, notes: option },
    activity_stats: { activity_id: value, completed: value },
    settings: { id: value, roles: value, xp_ttl_seconds: option },
    site: { domain: value, adult: value },
    history: { id: value, at: time, admin: value, action: value, detail: value },
};
/** Tables whose key is not called `id`. */
const KEYS = { activity_stats: 'activity_id', site: 'domain' };

export const UNREACHABLE = 'Cannot reach the server. Please try again.';

export class AdminClient extends SpacetimeDBClient {
    constructor(config) {
        super({ ...config, sources: SOURCES });
        this.onChange = null; // Called with the names of the changed tables
    }

    notifyChanged(changed) {
        this.onChange?.(changed);
    }

    parseRow(table, row) {
        const columns = COLUMNS[table];
        if (!columns) return super.parseRow(table, row);

        const cells = typeof row === 'string' ? JSON.parse(row) : row;
        const parsed = {};
        Object.entries(columns).forEach(([name, read], index) => {
            parsed[name] = read(Array.isArray(cells) ? cells[index] : cells[name]);
        });
        parsed.id = parsed[KEYS[table] ?? 'id'];
        return parsed;
    }

    rows(table) {
        return [...this.cache[table].values()];
    }

    /** Call a game server function. Throws an Error with the server's message. */
    async run(reducer, ...args) {
        const result = await this.callReducer(reducer, args).catch(() => ({ error: UNREACHABLE }));
        if (!result.ok) throw new Error(result.error);
    }

    /** Ask the admin service. Throws an Error with its message. */
    async api(path, { method = 'GET', body } = {}) {
        const response = await this.request(path, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: body && JSON.stringify(body),
        });
        return response.json();
    }

    async request(path, options = {}) {
        const headers = { ...options.headers, Authorization: `Bearer ${this.token}` };
        const response = await fetch(`${this.httpHost}/admin-api${path}`, { ...options, headers }).catch(() => null);
        if (!response) throw new Error(UNREACHABLE);
        if (!response.ok) {
            const answer = await response.json().catch(() => null);
            throw new Error(answer?.error ?? UNREACHABLE);
        }
        return response;
    }
}
