/**
 * SpacetimeDB Client with WebSocket Subscriptions
 * 
 * Uses WebSocket for real-time subscriptions and HTTP for reducer calls.
 * Supports the new User + Player authentication model.
 */

// What to subscribe to, and the cache each one fills. Apart from the general
// catalogue these are per-user views: the server only sends this user's own
// data and that of people in their rooms. The adult views are empty unless the
// page is on a domain with adult mode on.
const SOURCES = {
    general_category: 'category',
    adult_category: 'category',
    general_activity: 'activity',
    adult_activity: 'activity',
    my_user: 'user',
    my_parent_account: 'parent_account',
    my_user_category_preference: 'user_category_preference',
    my_player_activity: 'player_activity',
    my_unlocked_activity: 'player_unlocked_activity',
    my_room_invitation: 'room_invitation',
    my_open_room: 'open_room',
    visible_player: 'player',
    visible_player_category_preference: 'player_category_preference',
    visible_not_wanted_activity: 'player_not_wanted_activity',
    visible_room: 'room',
    visible_room_member: 'room_member',
    visible_room_activity: 'room_activity',
    visible_room_timer: 'room_timer',
    visible_room_without_dice: 'room_without_dice',
    visible_done_claim: 'done_claim',
    visible_activity_participant: 'activity_participant',
    room_available_activity: 'room_available_activity',
};

/** In the order of the game server's `PlayerRole`. */
const ROLES = ['Top', 'Bottom', 'Observer', 'Photographer', 'Parent', 'Child'];

export class SpacetimeDBClient {
    constructor(config) {
        this.httpHost = config.host.replace('ws://', 'http://').replace('wss://', 'https://');
        this.wsHost = config.wsHost || 'ws://localhost:3000';
        this.module = config.module;
        this.sources = config.sources || SOURCES;
        this.identity = null;
        this.token = null;
        this.ws = null;
        this.reconnectAttempts = 0;
        this.reconnectDelay = 1000;
        this.maxReconnectDelay = 30000;
        this.connectTimeout = 10000;
        this.hasConnected = false;  // Since this page loaded
        this.clockOffset = 0;  // Milliseconds that the server's clock is ahead of ours
        this.isReconnecting = false;
        
        // Client cache - mirrors subscribed tables
        this.cache = Object.fromEntries(Object.values(this.sources).map(name => [name, new Map()]));
        
        // Callbacks
        this.onConnect = null;
        this.onDisconnect = null;
        this.onError = null;
        this.onRoomMembersUpdate = null;
        this.onActivitiesUpdate = null;
        this.onUnlockedActivitiesUpdate = null;
        this.onRoomActivityUpdate = null;
        this.onRoomTimerUpdate = null;
        this.onRoomDiceUpdate = null;
        this.onDoneClaimsUpdate = null;
        this.onOpenRoomsUpdate = null;
        this.onRoomAvailableActivitiesUpdate = null;  // Called when room-compatible activities change
        this.onPreferencesUpdate = null;
        this.onCategoriesLoaded = null;
        this.onSignedOut = null;  // Called when the server signs this browser out
        
        // Categories loading state - prioritized for early availability
        this.categoriesLoaded = false;
        
        // Local storage keys
        this.storageKeys = {
            identity: 'stdb_identity',
            token: 'stdb_token',
        };
    }
    
    get baseUrl() {
        return `${this.httpHost}/v1/database/${this.module}`;
    }
    
    get wsUrl() {
        return `${this.wsHost}/v1/database/${this.module}/subscribe`;
    }
    
    // =========================================================================
    // Connection Management
    // =========================================================================
    
    /**
     * Connect, start a session and load the initial data.
     *
     * Resolves once the server has sent this user's data, so reducers called
     * afterwards run with the right identity and a live session.
     */
    connect() {
        // A login and a scheduled reconnect may both ask; share one attempt
        this.connecting ??= this.openWithFallback().finally(() => {
            this.connecting = null;
        });
        return this.connecting;
    }
    
    async openWithFallback() {
        console.log('[STDB] Connecting to:', this.wsUrl);
        
        this.intentionalDisconnect = false;
        clearTimeout(this.reconnectTimeoutId);
        this.isReconnecting = false;
        
        const savedToken = localStorage.getItem(this.storageKeys.token);
        try {
            this.site = await this.fetchSite();
            try {
                await this.openSocket(savedToken);
            } catch (error) {
                // On page load the saved token may belong to a database that no
                // longer exists, so try without it. It stays saved until the
                // server issues a new one, in case the server is only down.
                if (!savedToken || this.hasConnected || this.intentionalDisconnect) throw error;
                console.log('[STDB] Saved login not accepted, connecting without it');
                await this.openSocket(null);
            }
        } catch (error) {
            if (!this.intentionalDisconnect) this.handleConnectionLost();
            throw error;
        }
    }
    
    /**
     * Ask the proxy which domain this page is on. The answer is signed, so the
     * game server trusts it when deciding whether to send adult content.
     */
    async fetchSite() {
        const response = await fetch(`${this.httpHost}/site`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(this.connectTimeout),
        });
        if (!response.ok) throw new Error('Cannot reach the server');
        const answer = await response.json();
        if (answer.now) this.clockOffset = answer.now - Date.now();
        return answer.args;
    }
    
    /**
     * Open one WebSocket. Resolves when the initial data has arrived, and
     * rejects if that fails or takes too long.
     */
    openSocket(token) {
        this.token = token;
        this.identity = null;
        this.ready = false;
        
        return new Promise((resolve, reject) => {
            const query = token ? '?token=' + encodeURIComponent(token) : '';
            const ws = new WebSocket(this.wsUrl + query, 'v1.json.spacetimedb');
            ws.binaryType = 'arraybuffer';
            this.ws = ws;
            
            // A proxy can leave a refused connection hanging without an answer
            const timeout = setTimeout(() => {
                if (ws === this.ws) this.ws = null;
                ws.close();
                reject(new Error('Connection timed out'));
            }, this.connectTimeout);
            
            this.onReady = () => {
                clearTimeout(timeout);
                resolve();
            };
            ws.onmessage = (event) => {
                if (ws === this.ws) this.handleMessage(event.data);
            };
            ws.onerror = (error) => {
                console.error('[STDB] WebSocket error');
                if (ws === this.ws && this.onError) this.onError(error);
            };
            ws.onclose = (event) => {
                console.log('[STDB] WebSocket closed:', event.code);
                clearTimeout(timeout);
                reject(new Error('Connection closed')); // No effect once ready
                if (ws === this.ws && this.ready) this.handleConnectionLost();
            };
        });
    }
    
    handleConnectionLost() {
        this.ws = null;
        this.ready = false;
        if (this.onDisconnect) this.onDisconnect();
        this.attemptReconnect();
    }
    
    attemptReconnect() {
        if (this.isReconnecting) {
            return; // Already attempting reconnection
        }
        
        // Don't reconnect if intentionally disconnected
        if (this.intentionalDisconnect) {
            console.log('[STDB] Skipping reconnect - intentional disconnect');
            return;
        }
        
        this.isReconnecting = true;
        this.reconnectAttempts++;
        const delay = Math.min(
            this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1),
            this.maxReconnectDelay
        );
        console.log(`[STDB] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
        
        this.reconnectTimeoutId = setTimeout(() => {
            this.isReconnecting = false; // Allow next attempt after timeout
            
            // Check again in case disconnect was called during timeout
            if (this.intentionalDisconnect) {
                console.log('[STDB] Reconnect cancelled - intentional disconnect');
                return;
            }
            
            // A failed attempt closes its socket, which schedules the next one
            this.connect().catch(() => {});
        }, delay);
    }
    
    /**
     * Disconnect the WebSocket and stop all reconnection attempts.
     * Call this when the user logs out.
     */
    disconnect() {
        console.log('[STDB] Disconnecting WebSocket...');
        
        // Mark as intentional disconnect to prevent auto-reconnect
        this.intentionalDisconnect = true;
        this.isReconnecting = false;
        
        // Clear any pending reconnection timeout
        if (this.reconnectTimeoutId) {
            clearTimeout(this.reconnectTimeoutId);
            this.reconnectTimeoutId = null;
        }
        
        // Close WebSocket
        if (this.ws) {
            const ws = this.ws;
            this.ws = null;
            this.ready = false;
            ws.close();
        }
        
        // Reset reconnection state
        this.reconnectAttempts = 0;
        
        console.log('[STDB] Disconnected successfully');
        if (this.onDisconnect) this.onDisconnect();
    }
    
    /**
     * Check if WebSocket is connected and the initial data has arrived.
     */
    isConnected() {
        return this.ready && this.ws?.readyState === WebSocket.OPEN;
    }
    
    /**
     * Connect if necessary. Returns false if the server cannot be reached.
     */
    async ensureConnected() {
        if (!this.isConnected()) {
            await this.connect().catch(() => {});
        }
        return this.isConnected();
    }
    
    /**
     * Wait for WebSocket connection to be ready.
     */
    async waitForConnection(timeoutMs = 5000) {
        if (this.isConnected()) return true;
        
        const startTime = Date.now();
        while (Date.now() - startTime < timeoutMs) {
            if (this.isConnected()) return true;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        return false;
    }
    
    // =========================================================================
    // WebSocket Subscription
    // =========================================================================
    
    send(type, body) {
        this.requestCounter = (this.requestCounter || 0) + 1;
        this.ws.send(JSON.stringify({ [type]: { ...body, request_id: this.requestCounter } }));
    }
    
    /**
     * Announce this socket as a live session, then subscribe.
     *
     * The session call must use the WebSocket: the server frees this user's
     * room seats when this connection closes. All queries go in one message
     * because each Subscribe replaces the one before it.
     */
    startSession() {
        this.send('CallReducer', { reducer: 'start_session', args: JSON.stringify(this.site), flags: 0 });
        this.send('Subscribe', {
            query_strings: Object.keys(this.sources).map(name => `SELECT * FROM ${name}`),
        });
    }
    
    handleMessage(data) {
        let message;
        if (typeof data === 'string') {
            message = JSON.parse(data);
        } else {
            const decoder = new TextDecoder('utf-8');
            message = JSON.parse(decoder.decode(data));
        }
        
        if (message.IdentityToken) {
            this.handleIdentityToken(message.IdentityToken);
        } else if (message.InitialSubscription) {
            this.handleInitialSubscription(message.InitialSubscription);
        } else if (message.TransactionUpdate) {
            this.handleTransactionUpdate(message.TransactionUpdate);
        } else if (message.TransactionUpdateLight) {
            this.handleTransactionUpdateLight(message.TransactionUpdateLight);
        } else if (message.SubscriptionUpdate) {
            this.handleSubscriptionUpdate(message.SubscriptionUpdate);
        } else {
            console.log('[STDB] Unhandled message type:', Object.keys(message));
        }
    }
    
    handleIdentityToken(data) {
        // Identity may come as hex string, byte array, or object
        let identity = data.identity;
        if (typeof identity === 'object' && identity !== null) {
            // Handle SpacetimeDB identity object format: {"__identity__":"0x..."}
            if (identity.__identity__) {
                identity = identity.__identity__;
            } else if (identity.__identity_bytes) {
                identity = Array.from(identity.__identity_bytes).map(b => b.toString(16).padStart(2, '0')).join('');
            } else if (Array.isArray(identity) || identity instanceof Uint8Array) {
                identity = Array.from(identity).map(b => b.toString(16).padStart(2, '0')).join('');
            } else {
                identity = JSON.stringify(identity);
            }
        }
        
        this.identity = identity;
        this.token = data.token;
        localStorage.setItem(this.storageKeys.identity, this.identity);
        localStorage.setItem(this.storageKeys.token, this.token);
        
        console.log('[STDB] Identity:', this.identity.slice(0, 20) + '...');
        this.startSession();
    }
    
    handleInitialSubscription(data) {
        // Drop rows from an earlier connection: people may have left since
        for (const cache of Object.values(this.cache)) {
            cache.clear();
        }
        for (const tableUpdate of data.database_update?.tables || []) {
            this.applyTableUpdate(tableUpdate);
        }
        
        this.reconnectAttempts = 0;
        this.ready = true;
        this.hasConnected = true;
        if (this.onConnect) this.onConnect();
        this.notifyChanged(new Set(Object.keys(this.cache)));
        this.onReady?.();
    }
    
    handleTransactionUpdate(data) {
        if (data.status?.Committed) {
            this.applyUpdates(data.status.Committed.tables);
        } else if (data.status?.Failed) {
            console.error('[STDB] Reducer failed:', data.reducer_call?.reducer_name, data.status.Failed);
        }
    }
    
    // SpacetimeDB 2.x modules send this instead of TransactionUpdate.
    handleTransactionUpdateLight(data) {
        this.applyUpdates(data.update?.tables);
    }
    
    handleSubscriptionUpdate(data) {
        this.applyUpdates(data.table_updates);
    }
    
    /**
     * Apply every table in a message, then notify once.
     * Notifying part-way through would show half-applied changes.
     */
    applyUpdates(tables = []) {
        const wasSignedIn = this.cache.user.size > 0;
        const changed = new Set();
        // All deletes first: a row can move from one source to another that
        // fills the same cache, such as when a category becomes adult
        for (const pass of ['deletes', 'inserts']) {
            for (const tableUpdate of tables) {
                const name = this.applyTableUpdate(tableUpdate, pass);
                if (name) changed.add(name);
            }
        }
        if (changed.size === 0) return;
        
        this.notifyChanged(changed);
        if (wasSignedIn && this.cache.user.size === 0 && !this.signingOut && this.onSignedOut) {
            this.onSignedOut();
        }
    }
    
    applyTableUpdate(tableUpdate, pass = 'inserts') {
        const tableName = this.sources[tableUpdate.table_name];
        const cache = this.cache[tableName];
        if (!cache) return null;
        
        // Handle both old format (inserts/deletes at top level) and new format (nested in updates array)
        let inserts = tableUpdate.inserts || [];
        let deletes = tableUpdate.deletes || [];
        
        // New SpacetimeDB format: data is nested in updates[].inserts/deletes
        if (tableUpdate.updates && Array.isArray(tableUpdate.updates)) {
            for (const update of tableUpdate.updates) {
                if (update.inserts) inserts = inserts.concat(update.inserts);
                if (update.deletes) deletes = deletes.concat(update.deletes);
            }
        }
        
        if (pass === 'deletes') {
            for (const row of deletes) {
                const parsed = this.parseRow(tableName, row);
                if (parsed?.id !== undefined) cache.delete(parsed.id);
            }
            return tableName;
        }
        
        for (const row of inserts) {
            const parsed = this.parseRow(tableName, row);
            if (parsed?.id !== undefined) {
                cache.set(parsed.id, parsed);
            } else {
                console.log('[STDB] Failed to parse row for', tableName);
            }
        }
        
        return tableName;
    }
    
    /**
     * Run the callbacks that depend on any of the changed caches.
     */
    notifyChanged(changed) {
        const any = (...names) => names.some(name => changed.has(name));
        
        if (any('category') && !this.categoriesLoaded && this.cache.category.size > 0) {
            this.categoriesLoaded = true;
            if (this.onCategoriesLoaded) {
                this.onCategoriesLoaded(Array.from(this.cache.category.values()));
            }
        }
        if (any('user', 'room', 'room_member', 'player')) {
            this.notifyRoomMembersUpdate();
        }
        if (any('room_available_activity', 'room_member', 'activity', 'category')) {
            this.notifyRoomAvailableActivitiesUpdate();
        }
        if (any('player_unlocked_activity')) {
            this.notifyUnlockedActivitiesUpdate();
        }
        if (any('room_activity', 'activity_participant')) {
            this.notifyRoomActivityUpdate();
        }
        if (any('room_without_dice') && this.onRoomDiceUpdate) {
            this.onRoomDiceUpdate();
        }
        if (any('done_claim', 'room_activity', 'activity_participant') && this.onDoneClaimsUpdate) {
            this.onDoneClaimsUpdate();
        }
        if (any('open_room') && this.onOpenRoomsUpdate) {
            this.onOpenRoomsUpdate();
        }
        if (any('room_timer') && this.onRoomTimerUpdate) {
            this.onRoomTimerUpdate();
        }
        if (any('user_category_preference', 'player_category_preference')) {
            this.notifyPreferencesUpdate();
        }
        if (this.onActivitiesUpdate && any('activity', 'category', 'player', 'player_activity')) {
            this.onActivitiesUpdate();
        }
    }
    
    /**
     * Notify all rooms about their available activities.
     */
    notifyRoomAvailableActivitiesUpdate() {
        if (!this.onRoomAvailableActivitiesUpdate) return;
        
        const roomIds = new Set();
        for (const member of this.cache.room_member.values()) {
            roomIds.add(member.roomId);
        }
        for (const roomId of roomIds) {
            const activities = this.getRoomAvailableActivities(roomId);
            this.onRoomAvailableActivitiesUpdate(roomId, activities);
        }
    }
    
    notifyPreferencesUpdate() {
        // Get current user's preferences
        const user = this.getCurrentUser();
        const userPrefs = user ? this.getUserCategoryPreferences(user.id) : [];
        
        if (this.onPreferencesUpdate) {
            this.onPreferencesUpdate({
                userPreferences: userPrefs,
                // Player preferences will be looked up by the app as needed
            });
        }
    }
    
    notifyRoomActivityUpdate() {
        if (!this.onRoomActivityUpdate) return;
        
        // Current activities, and finished ones this user took part in
        const activeActivities = [];
        for (const ra of this.cache.room_activity.values()) {
            if (ra.status !== 'Cancelled') {
                // Get activity details
                const activity = this.cache.activity.get(ra.activityId);
                const category = activity ? this.cache.category.get(activity.categoryId) : null;
                
                // Get participants
                const participants = [];
                for (const ap of this.cache.activity_participant.values()) {
                    if (ap.roomActivityId === ra.id) {
                        const player = this.cache.player.get(ap.playerId);
                        participants.push({
                            ...ap,
                            done: this.cache.done_claim.has(ap.id),
                            username: player?.username || 'Unknown',
                        });
                    }
                }
                
                activeActivities.push({
                    ...ra,
                    activity,
                    categoryName: category?.name || 'Unknown',
                    participants,
                });
            }
        }
        
        this.onRoomActivityUpdate(activeActivities);
    }
    
    notifyUnlockedActivitiesUpdate() {
        if (!this.onUnlockedActivitiesUpdate) return;
        
        const unlockedActivities = [];
        const newActivities = [];
        
        for (const ua of this.cache.player_unlocked_activity.values()) {
            unlockedActivities.push(ua);
            if (ua.isNew) {
                newActivities.push(ua);
            }
        }
        
        this.onUnlockedActivitiesUpdate({
            all: unlockedActivities,
            new: newActivities,
        });
    }
    
    parseRow(tableName, row) {
        // First, parse JSON string if needed (SpacetimeDB sends stringified data)
        if (typeof row === 'string') {
            try {
                row = JSON.parse(row);
            } catch (e) {
                console.log('[STDB] Failed to parse row string:', e);
                return null;
            }
        }
        
        // Helper to unwrap nested arrays and special SpacetimeDB types
        const unwrap = (val) => {
            if (val === null || val === undefined) return val;
            // Unwrap SpacetimeDB Option format: [0, value] = Some(value), [1, {}] = None
            if (Array.isArray(val) && val.length === 2 && typeof val[0] === 'number') {
                if (val[0] === 0) return val[1];  // Some(value)
                if (val[0] === 1) return null;     // None
            }
            // Unwrap single-element arrays (e.g., timestamps, identities in array format)
            if (Array.isArray(val) && val.length === 1) return val[0];
            // Unwrap SpacetimeDB identity objects
            if (val && typeof val === 'object' && val.__identity__) return val.__identity__;
            // Unwrap SpacetimeDB timestamp objects
            if (val && typeof val === 'object' && val.__timestamp_micros_since_unix_epoch__ !== undefined) {
                return val.__timestamp_micros_since_unix_epoch__;
            }
            return val;
        };
        
        // Handle object format (from InitialSubscription) - convert snake_case to camelCase
        if (row && typeof row === 'object' && !Array.isArray(row)) {
            switch (tableName) {
                case 'user':
                    return { id: row.id, username: row.username, isAdmin: this.parseVariant(row.role, ['Player', 'Admin']) === 'Admin' };
                case 'player':
                    return { id: row.id, username: row.username, xp: row.xp, createdAt: unwrap(row.created_at), isMine: row.is_mine };
                case 'parent_account':
                    return { id: row.user_id };
                case 'room_without_dice':
                    return { id: row.room_id };
                case 'done_claim':
                    return { id: row.participant_id };
                case 'room_timer':
                    return { id: row.room_id, startedAt: unwrap(row.started_at), endsAt: unwrap(row.ends_at) };
                case 'room_available_activity':
                    return { id: `${row.room_id}:${row.activity_id}`, roomId: row.room_id, activityId: row.activity_id };
                case 'room':
                    return { id: row.id, code: row.code, name: row.name, ownerId: row.owner_id, isOpen: row.is_open, createdAt: unwrap(row.created_at) };
                case 'open_room':
                    return { id: row.id, code: row.code, name: row.name, people: row.people, role: row.role?.some ? this.parseRole(row.role.some) : null, visitedAt: unwrap(row.visited_at) };
                case 'room_member':
                    return { id: row.id, roomId: row.room_id, playerId: row.player_id, role: this.parseRole(row.role), joinedAt: unwrap(row.joined_at) };
                case 'room_invitation':
                    return { id: row.id, roomId: row.room_id, token: row.token, createdBy: row.created_by, forUsername: row.for_username, status: row.status, createdAt: unwrap(row.created_at), acceptedBy: row.accepted_by };
                case 'category':
                    return { id: row.id, name: row.name, description: row.description, displayOrder: row.display_order, adult: row.adult };
                case 'activity':
                    return { id: row.id, categoryId: row.category_id, kind: this.parseKind(row.kind), name: row.name, description: row.description, instructions: row.instructions, videoUrl: unwrap(row.video_url), xpRequired: row.xp_required, xpReward: row.xp_reward };
                case 'player_activity':
                    return { id: row.id, playerId: row.player_id, activityId: row.activity_id, status: this.parseActivityStatus(row.status), completedAt: unwrap(row.completed_at), completedBy: row.completed_by, vouched: row.vouched, rating: row.rating };
                case 'player_unlocked_activity':
                    return { id: row.id, playerId: row.player_id, activityId: row.activity_id, activityName: row.activity_name, activityDescription: row.activity_description, categoryId: row.category_id, categoryName: row.category_name, kind: this.parseKind(row.kind), xpRequired: row.xp_required, xpReward: row.xp_reward, unlockedAt: unwrap(row.unlocked_at), isNew: row.is_new };
                case 'room_activity':
                    return { id: row.id, roomId: row.room_id, activityId: row.activity_id, status: this.parseRoomActivityStatus(row.status), startedBy: row.started_by, createdAt: unwrap(row.created_at), startedAt: unwrap(row.started_at), completedAt: unwrap(row.completed_at) };
                case 'activity_participant':
                    return { id: row.id, roomActivityId: row.room_activity_id, playerId: row.player_id, role: this.parseRole(row.role), xpEarned: row.xp_earned, completed: row.completed };
                case 'player_not_wanted_activity':
                    return { id: row.id, playerId: row.player_id, activityId: row.activity_id, createdAt: unwrap(row.created_at) };
                case 'user_category_preference':
                    return { id: row.id, userId: row.user_id, categoryId: row.category_id };
                case 'player_category_preference':
                    return { id: row.id, playerId: row.player_id, categoryId: row.category_id };
                default:
                    return row;
            }
        }
        
        // Handle array format (from TransactionUpdate) - convert array-like objects to real arrays
        if (!Array.isArray(row)) {
            if (row && typeof row === 'object' && row.length !== undefined) {
                row = Array.from(row);
            } else {
                return row;
            }
        }
        
        switch (tableName) {
            case 'user':
                return { id: unwrap(row[0]), username: unwrap(row[1]), isAdmin: this.parseVariant(row[2], ['Player', 'Admin']) === 'Admin' };
            case 'player':
                return { id: unwrap(row[0]), username: unwrap(row[1]), xp: unwrap(row[2]), createdAt: unwrap(row[3]), isMine: unwrap(row[4]) };
            case 'parent_account':
            case 'room_without_dice':
            case 'done_claim':
                return { id: unwrap(row[0]) };
            case 'room_timer':
                return { id: unwrap(row[0]), startedAt: unwrap(row[1]), endsAt: unwrap(row[2]) };
            case 'room_available_activity':
                return { id: `${row[0]}:${row[1]}`, roomId: unwrap(row[0]), activityId: unwrap(row[1]) };
            case 'room':
                return { id: unwrap(row[0]), code: unwrap(row[1]), name: unwrap(row[2]), ownerId: unwrap(row[3]), isOpen: unwrap(row[4]), createdAt: unwrap(row[5]) };
            case 'open_room': {
                const role = unwrap(row[4]);
                return { id: unwrap(row[0]), code: unwrap(row[1]), name: unwrap(row[2]), people: unwrap(row[3]), role: role && this.parseRole(role), visitedAt: unwrap(row[5]) };
            }
            case 'room_member':
                return { id: unwrap(row[0]), roomId: unwrap(row[1]), playerId: unwrap(row[2]), role: this.parseRole(row[3]), joinedAt: unwrap(row[4]) };
            case 'room_invitation':
                return { id: unwrap(row[0]), roomId: unwrap(row[1]), token: unwrap(row[2]), createdBy: unwrap(row[3]), forUsername: unwrap(row[4]), status: row[5], createdAt: unwrap(row[6]), acceptedBy: unwrap(row[7]) };
            case 'category':
                return { id: unwrap(row[0]), name: unwrap(row[1]), description: unwrap(row[2]), displayOrder: unwrap(row[3]), adult: unwrap(row[4]) };
            case 'activity':
                return { id: unwrap(row[0]), categoryId: unwrap(row[1]), kind: this.parseKind(row[2]), name: unwrap(row[3]), description: unwrap(row[4]), instructions: unwrap(row[5]), videoUrl: unwrap(row[6]), xpRequired: unwrap(row[7]), xpReward: unwrap(row[8]) };
            case 'player_activity':
                return { id: unwrap(row[0]), playerId: unwrap(row[1]), activityId: unwrap(row[2]), status: this.parseActivityStatus(row[3]), completedAt: unwrap(row[4]), completedBy: unwrap(row[5]), vouched: unwrap(row[6]), rating: unwrap(row[7]) };
            case 'player_unlocked_activity':
                return { 
                    id: unwrap(row[0]), 
                    playerId: unwrap(row[1]), 
                    activityId: unwrap(row[2]), 
                    activityName: unwrap(row[3]), 
                    activityDescription: unwrap(row[4]), 
                    categoryId: unwrap(row[5]), 
                    categoryName: unwrap(row[6]), 
                    kind: this.parseKind(row[7]), 
                    xpRequired: unwrap(row[8]), 
                    xpReward: unwrap(row[9]), 
                    unlockedAt: unwrap(row[10]), 
                    isNew: unwrap(row[11]) 
                };
            case 'room_activity':
                return {
                    id: unwrap(row[0]),
                    roomId: unwrap(row[1]),
                    activityId: unwrap(row[2]),
                    status: this.parseRoomActivityStatus(row[3]),
                    startedBy: unwrap(row[4]),
                    createdAt: unwrap(row[5]),
                    startedAt: unwrap(row[6]),
                    completedAt: unwrap(row[7]),
                };
            case 'activity_participant':
                return {
                    id: unwrap(row[0]),
                    roomActivityId: unwrap(row[1]),
                    playerId: unwrap(row[2]),
                    role: this.parseRole(row[3]),
                    xpEarned: unwrap(row[4]),
                    completed: unwrap(row[5]),
                };
            case 'player_not_wanted_activity':
                return {
                    id: unwrap(row[0]),
                    playerId: unwrap(row[1]),
                    activityId: unwrap(row[2]),
                    createdAt: unwrap(row[3]),
                };
            case 'user_category_preference':
                return {
                    id: unwrap(row[0]),
                    userId: unwrap(row[1]),
                    categoryId: unwrap(row[2]),
                };
            case 'player_category_preference':
                return {
                    id: unwrap(row[0]),
                    playerId: unwrap(row[1]),
                    categoryId: unwrap(row[2]),
                };
            default:
                return row;
        }
    }
    
    parseKind(kindValue) {
        // Handle array format [enum_index, {}] from SpacetimeDB
        if (Array.isArray(kindValue)) {
            const index = kindValue[0];
            if (typeof index === 'number') {
                return ['Skill', 'Activity'][index] || 'Activity';
            }
            return 'Activity';
        }
        if (typeof kindValue === 'object' && kindValue !== null) return Object.keys(kindValue)[0] || 'Activity';
        return kindValue || 'Activity';
    }
    
    parseActivityStatus(statusValue) {
        // Handle array format [enum_index, {}] from SpacetimeDB
        if (Array.isArray(statusValue)) {
            const index = statusValue[0];
            if (typeof index === 'number') {
                return ['Locked', 'Available', 'Completed'][index] || 'Available';
            }
            return 'Available';
        }
        if (typeof statusValue === 'object' && statusValue !== null) return Object.keys(statusValue)[0] || 'Available';
        return statusValue || 'Available';
    }
    
    parseRoomActivityStatus(statusValue) {
        // Handle array format [enum_index, {}] from SpacetimeDB
        if (Array.isArray(statusValue)) {
            const index = statusValue[0];
            if (typeof index === 'number') {
                return ['Viewing', 'InProgress', 'Completed', 'Cancelled'][index] || 'Viewing';
            }
            return 'Viewing';
        }
        if (typeof statusValue === 'object' && statusValue !== null) return Object.keys(statusValue)[0] || 'Viewing';
        return statusValue || 'Viewing';
    }
    
    /** An enum value: `[index, value]` in an array row, `{ Name: value }` in an object row. */
    parseVariant(value, names) {
        if (Array.isArray(value)) return names[value[0]];
        return typeof value === 'object' && value !== null ? Object.keys(value)[0] : value;
    }
    
    parseRole(roleValue) {
        // Handle array format [enum_index, {}] from SpacetimeDB
        if (Array.isArray(roleValue)) {
            const index = roleValue[0];
            if (typeof index === 'number') {
                return ROLES[index] || 'Observer';
            }
            return 'Observer';
        }
        if (typeof roleValue === 'object' && roleValue !== null) return Object.keys(roleValue)[0] || 'Observer';
        if (typeof roleValue === 'number') return ROLES[roleValue] || 'Observer';
        return roleValue || 'Observer';
    }
    
    notifyRoomMembersUpdate() {
        const members = [];
        
        for (const member of this.cache.room_member.values()) {
            const player = this.cache.player.get(member.playerId);
            if (player) {
                members.push({
                    playerId: member.playerId,
                    username: player.username,
                    xp: player.xp,
                    role: member.role,
                    roomId: member.roomId,
                });
            }
        }
        
        if (this.onRoomMembersUpdate) {
            this.onRoomMembersUpdate(members);
        }
    }
    
    /**
     * Get available activities for a player based on their XP and completed prerequisites.
     * For debugging: shows all activities that the player can currently do.
     */
    getAvailableActivities(playerId, playerXp = 0) {
        const activities = [];
        
        for (const activity of this.cache.activity.values()) {
            // Check XP requirement
            if (activity.xpRequired > playerXp) continue;
            
            // Check player_activity status (if exists)
            const playerActivity = Array.from(this.cache.player_activity.values())
                .find(pa => pa.playerId === playerId && pa.activityId === activity.id);
            
            // If already completed, skip
            if (playerActivity?.status === 'Completed') continue;
            
            // Get category name
            const category = this.cache.category.get(activity.categoryId);
            
            activities.push({
                id: activity.id,
                name: activity.name,
                description: activity.description,
                kind: activity.kind,
                category: category?.name || 'Unknown',
                xpRequired: activity.xpRequired,
                xpReward: activity.xpReward,
                status: playerActivity?.status || 'Available',
            });
        }
        
        return activities;
    }
    
    /**
     * Get all activities (for debugging).
     */
    getAllActivities() {
        const activities = [];
        for (const activity of this.cache.activity.values()) {
            const category = this.cache.category.get(activity.categoryId);
            activities.push({
                id: activity.id,
                name: activity.name,
                description: activity.description,
                kind: activity.kind,
                category: category?.name || 'Unknown',
                xpRequired: activity.xpRequired,
                xpReward: activity.xpReward,
            });
        }
        return activities;
    }
    
    /**
     * Whether one of the user's own players has already done an activity.
     */
    hasCompletedActivity(playerId, activityId) {
        for (const pa of this.cache.player_activity.values()) {
            if (pa.playerId === playerId && pa.activityId === activityId) {
                return pa.status === 'Completed';
            }
        }
        return false;
    }
    
    /**
     * Get activities available to ALL players in a room.
     *
     * The server works this out, and "Choose for me" picks from the same list.
     */
    getRoomAvailableActivities(roomId) {
        const activities = [];
        for (const available of this.cache.room_available_activity.values()) {
            if (available.roomId !== roomId) continue;
            const activity = this.cache.activity.get(available.activityId);
            if (!activity) continue;
            activities.push({
                ...activity,
                category: this.cache.category.get(activity.categoryId)?.name || 'Unknown',
            });
        }
        return activities.sort((a, b) => a.id - b.id);
    }
    
    // =========================================================================
    // Unlocked Activities (Push-based)
    // =========================================================================
    
    /**
     * Get all unlocked activities for a player from the cache.
     * These are pushed by the server when XP changes or prerequisites are met.
     */
    getUnlockedActivities(playerId) {
        const activities = [];
        for (const ua of this.cache.player_unlocked_activity.values()) {
            if (ua.playerId === playerId) {
                activities.push(ua);
            }
        }
        return activities;
    }
    
    /**
     * Get newly unlocked activities (is_new = true) for a player.
     */
    getNewUnlockedActivities(playerId) {
        return this.getUnlockedActivities(playerId).filter(ua => ua.isNew);
    }
    
    /**
     * Initialize unlocked activities for a player.
     * Call this after creating a player or logging in to populate their available activities.
     */
    async initializeUnlockedActivities(playerId) {
        const result = await this.callReducer('initialize_unlocked_activities', [playerId]);
        if (!result.ok) {
            console.error('[STDB] Failed to initialize unlocked activities:', result.error);
        }
        return result;
    }
    
    /**
     * Acknowledge new activities (marks them as seen by the user).
     */
    async acknowledgeNewActivities(playerId) {
        const result = await this.callReducer('acknowledge_new_activities', [playerId]);
        if (!result.ok) {
            console.error('[STDB] Failed to acknowledge new activities:', result.error);
        }
        return result;
    }
    
    /**
     * Get unlocked activities for a player from the subscription cache.
     * The cache is populated via WebSocket subscriptions.
     */
    getUnlockedActivitiesFromCache(playerId) {
        const unlocked = [];
        for (const activity of this.cache.player_unlocked_activity.values()) {
            if (activity.playerId === playerId) {
                unlocked.push(activity);
            }
        }
        return unlocked;
    }
    
    /**
     * Wait until `check` returns something truthy, and return it.
     * Returns null on timeout.
     */
    async waitFor(check, timeoutMs = 3000, intervalMs = 25) {
        const deadline = Date.now() + timeoutMs;
        for (;;) {
            const result = check();
            if (result) return result;
            if (Date.now() >= deadline) return null;
            await new Promise(resolve => setTimeout(resolve, intervalMs));
        }
    }
    
    // =========================================================================
    // HTTP API
    // =========================================================================
    
    async callReducer(reducerName, args = []) {
        const url = `${this.baseUrl}/call/${reducerName}`;
        // Ensure args is an array (SpacetimeDB HTTP API expects array format)
        const argsArray = Array.isArray(args) ? args : Object.values(args);
        console.log('[STDB] Calling reducer:', reducerName); // Arguments may hold a password
        
        const headers = { 'Content-Type': 'application/json' };
        if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
        
        const response = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(argsArray),
        });
        
        const text = await response.text();
        if (!response.ok) {
            const errorMsg = text || `Reducer ${reducerName} failed`;
            console.error('[STDB] Reducer error:', reducerName, errorMsg);
            return { ok: false, error: errorMsg };
        }
        
        return { ok: true, data: text ? JSON.parse(text) : null };
    }
    
    // =========================================================================
    // Cache Lookup Helpers
    // =========================================================================
    
    /**
     * Get the signed-in user's own players from cache.
     */
    getPlayersFromCache() {
        return Array.from(this.cache.player.values()).filter(player => player.isMine);
    }
    
    /**
     * Get room from cache by code.
     */
    getRoomFromCacheByCode(roomCode) {
        for (const room of this.cache.room.values()) {
            if (room.code === roomCode) {
                return room;
            }
        }
        return null;
    }
    
    /**
     * Get the newest room a player is in, ignoring `knownRoomIds`.
     */
    getNewestRoom(playerId, knownRoomIds = new Set()) {
        const [seat] = Array.from(this.cache.room_member.values())
            .filter(m => m.playerId === playerId && !knownRoomIds.has(m.roomId))
            .sort((a, b) => b.roomId - a.roomId);
        return seat ? this.cache.room.get(seat.roomId) : null;
    }
    
    /**
     * Get room members from cache.
     */
    getRoomMembersFromCache(roomId) {
        const members = [];
        for (const member of this.cache.room_member.values()) {
            if (member.roomId === roomId) {
                // Get player info
                const player = this.cache.player.get(member.playerId);
                members.push({
                    playerId: member.playerId,
                    username: player?.username || 'Unknown',
                    xp: player?.xp || 0,
                    role: member.role,
                    roomId: member.roomId,
                });
            }
        }
        return members;
    }
    
    // =========================================================================
    // Authentication Methods (New User + Player model)
    // =========================================================================
    
    async registerUser(username, password) {
        if (!await this.ensureConnected()) {
            return { ok: false, error: 'Cannot reach the server. Please try again.' };
        }
        
        const result = await this.signIn('register', 'register_user', username, password);
        if (!result.ok) return result;
        await this.waitFor(() => this.getCurrentUser()?.username === username);
        console.log('[STDB] User registered');
        return result;
    }
    
    /**
     * The admin service checks the password and answers with a signed pass for
     * this browser, which the game server accepts. The password itself never
     * reaches the game server, because that logs every call.
     */
    async signIn(action, reducer, username, password) {
        try {
            const response = await fetch(`${this.httpHost}/auth/${action}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password, identity: this.identity }),
            });
            const answer = await response.json();
            if (!response.ok) return { ok: false, error: answer.error };
            return await this.callReducer(reducer, answer.args);
        } catch (error) {
            return { ok: false, error: 'Cannot reach the server. Please try again.' };
        }
    }
    
    async loginUser(username, password) {
        if (!await this.ensureConnected()) {
            return { ok: false, error: 'Cannot reach the server. Please try again.' };
        }
        
        const result = await this.signIn('login', 'login_user', username, password);
        if (!result.ok) return result;
        await this.waitFor(() => this.getCurrentUser()?.username === username);
        console.log('[STDB] User logged in');
        return result;
    }
    
    async logoutUser() {
        this.signingOut = true;
        const result = await this.callReducer('logout_user', []);
        if (!result.ok) {
            console.warn('[STDB] Logout failed (user may not be logged in):', result.error);
        } else {
            console.log('[STDB] User logged out');
        }
        
        // Clear local storage regardless of server response
        localStorage.removeItem(this.storageKeys.identity);
        localStorage.removeItem(this.storageKeys.token);
        this.identity = null;
        this.token = null;
        
        // Clear cache
        for (const cache of Object.values(this.cache)) {
            cache.clear();
        }
        
        // Disconnect WebSocket and stop all polling/reconnection
        this.disconnect();
        this.signingOut = false;
        
        return result;
    }
    
    async createPlayer(playerName) {
        const result = await this.callReducer('create_player', [playerName]);
        if (!result.ok) return result;
        await this.waitFor(() => this.getPlayersFromCache().some(p => p.username === playerName));
        return result;
    }
    
    async getPlayersForUser() {
        await this.waitFor(() => this.getCurrentUser());
        return this.getPlayersFromCache();
    }
    
    // =========================================================================
    // Room Methods (Now require player_id)
    // =========================================================================
    
    async createRoom(playerId, roomName, role) {
        const known = new Set(this.cache.room.keys());
        const result = await this.callReducer('create_room', [playerId, roomName || '', { [role]: {} }]);
        if (!result.ok) return result;
        
        return this.enteredRoom(await this.waitFor(() => this.getNewestRoom(playerId, known)));
    }
    
    async joinRoom(playerId, roomCode, role) {
        const result = await this.callReducer('join_room', [playerId, roomCode, { [role]: {} }]);
        if (!result.ok) return result;
        
        return this.enteredRoom(await this.waitFor(() => {
            const room = this.getRoomFromCacheByCode(roomCode);
            const seated = room && this.getRoomMembersFromCache(room.id).some(m => m.playerId === playerId);
            return seated ? room : null;
        }));
    }
    
    async acceptInvitation(playerId, invitationToken, role) {
        const known = new Set(this.cache.room.keys());
        const result = await this.callReducer('accept_invitation', [playerId, invitationToken, { [role]: {} }]);
        if (!result.ok) return result;
        
        const room = await this.waitFor(() => this.getNewestRoom(playerId, known));
        // Nothing new: the invitation was for a room they were already in
        return this.enteredRoom(room || this.getNewestRoom(playerId));
    }
    
    enteredRoom(room) {
        if (!room) {
            return { ok: false, error: 'Joined, but the room did not load. Please try again.' };
        }
        return { ok: true, room, members: this.getRoomMembersFromCache(room.id) };
    }
    
    /** The open rooms this user has been in: those with people first, then the latest visited. */
    getOpenRooms() {
        return [...this.cache.open_room.values()]
            .sort((a, b) => (b.people > 0) - (a.people > 0) || b.visitedAt - a.visitedAt);
    }
    
    /**
     * Get room members from cache.
     * @deprecated Use getRoomMembersFromCache() directly
     */
    queryRoomMembers(roomId) {
        return this.getRoomMembersFromCache(roomId);
    }
    
    /**
     * Get a room by its code along with its members from cache.
     * Useful for reloading a room the player is already in.
     */
    getRoomByCode(roomCode) {
        const room = this.getRoomFromCacheByCode(roomCode);
        
        if (!room) {
            return { room: null, members: [] };
        }
        
        const members = this.getRoomMembersFromCache(room.id);
        return { room, members };
    }
    
    async leaveRoom(playerId, roomId) {
        return await this.callReducer('leave_room', [playerId, roomId]);
    }
    
    async changeRole(playerId, roomId, role) {
        return await this.callReducer('change_role', [playerId, roomId, { [role]: {} }]);
    }
    
    async createRoomInvitation(playerId, roomId, forUsername = null) {
        const known = new Set(this.cache.room_invitation.keys());
        const option = forUsername === null ? { none: [] } : { some: forUsername };
        const result = await this.callReducer('create_room_invitation', [playerId, roomId, option]);
        if (!result.ok) return result;
        
        const invitation = await this.waitFor(() =>
            Array.from(this.cache.room_invitation.values())
                .find(inv => inv.roomId === roomId && !known.has(inv.id)));
        if (!invitation) {
            return { ok: false, error: 'The invitation did not load. Please try again.' };
        }
        return { ok: true, token: invitation.token };
    }
    
    async closeRoom(playerId, roomId) {
        return await this.callReducer('close_room', [playerId, roomId]);
    }
    
    async getRoomMembers(roomId) {
        // Use API query instead of cache
        return this.queryRoomMembers(roomId);
    }
    
    // =========================================================================
    // Room Activity Methods
    // =========================================================================
    
    /**
     * Select an activity to view in detail.
     */
    async selectRoomActivity(playerId, roomId, activityId) {
        return await this.callReducer('select_room_activity', [playerId, roomId, activityId]);
    }
    
    /**
     * Randomly select an activity (weighted by ratings).
     */
    async randomRoomActivity(playerId, roomId) {
        return await this.callReducer('random_room_activity', [playerId, roomId]);
    }
    
    /**
     * Start the currently viewed activity.
     */
    async startRoomActivity(playerId, roomId) {
        return await this.callReducer('start_room_activity', [playerId, roomId]);
    }
    
    /**
     * Complete the current room activity (awards XP to all participants).
     */
    async completeRoomActivity(playerId, roomId) {
        return await this.callReducer('complete_room_activity', [playerId, roomId]);
    }
    
    /** Whether the signed-in user may take the Parent role. */
    isParentAccount() {
        return this.cache.parent_account.size > 0;
    }
    
    /**
     * The room's countdown in milliseconds: how long it is and how much is
     * left by the server's clock. Null if no timer is set.
     */
    getRoomTimer(roomId) {
        const timer = this.cache.room_timer.get(roomId);
        if (!timer) return null;
        const [startedAt, endsAt] = [timer.startedAt, timer.endsAt].map(micros => Number(micros) / 1000);
        const total = endsAt - startedAt;
        // The clocks are compared to within one answer's travel time, so just
        // after the start there can seem to be slightly more left than there was
        const left = Math.min(total, Math.max(0, endsAt - Date.now() - this.clockOffset));
        return { total, left };
    }
    
    /** Whether children can use "Choose For Me" in this room. */
    isDiceOn(roomId) {
        return !this.cache.room_without_dice.has(roomId);
    }
    
    async setRoomDice(playerId, roomId, enabled) {
        return await this.callReducer('set_room_dice', [playerId, roomId, enabled]);
    }
    
    /** Tell the parents in the room that this player is done. */
    async claimDone(playerId, roomActivityId) {
        return await this.callReducer('claim_done', [playerId, roomActivityId]);
    }
    
    /** As a parent, send a child back to finish the activity. */
    async rejectDone(playerId, roomActivityId, childId) {
        return await this.callReducer('reject_done', [playerId, roomActivityId, childId]);
    }
    
    async setRoomTimer(playerId, roomId, seconds) {
        return await this.callReducer('set_room_timer', [playerId, roomId, seconds]);
    }
    
    async clearRoomTimer(playerId, roomId) {
        return await this.callReducer('clear_room_timer', [playerId, roomId]);
    }
    
    /**
     * Cancel the current room activity (deletes all records).
     */
    async cancelRoomActivity(playerId, roomId) {
        return await this.callReducer('cancel_room_activity', [playerId, roomId]);
    }
    
    /**
     * Take the whole room from the completion screen back to the lobby.
     */
    async returnToLobby(playerId, roomId) {
        return await this.callReducer('return_to_lobby', [playerId, roomId]);
    }
    
    /**
     * Rate a completed activity (1-5 stars).
     */
    async rateActivity(playerId, activityId, rating) {
        return await this.callReducer('rate_activity', [playerId, activityId, rating]);
    }
    
    /**
     * Get the current room activity for a specific room from cache.
     */
    getRoomActivity(roomId) {
        for (const ra of this.cache.room_activity.values()) {
            if (ra.roomId === roomId && (ra.status === 'Viewing' || ra.status === 'InProgress')) {
                const activity = this.cache.activity.get(ra.activityId);
                const category = activity ? this.cache.category.get(activity.categoryId) : null;
                
                const participants = [];
                for (const ap of this.cache.activity_participant.values()) {
                    if (ap.roomActivityId === ra.id) {
                        const player = this.cache.player.get(ap.playerId);
                        participants.push({
                            ...ap,
                            done: this.cache.done_claim.has(ap.id),
                            username: player?.username || 'Unknown',
                        });
                    }
                }
                
                return {
                    ...ra,
                    activity,
                    categoryName: category?.name || 'Unknown',
                    participants,
                };
            }
        }
        return null;
    }
    
    /**
     * Get activity details by ID from cache.
     */
    getActivity(activityId) {
        const activity = this.cache.activity.get(activityId);
        if (!activity) return null;
        
        const category = this.cache.category.get(activity.categoryId);
        return {
            ...activity,
            categoryName: category?.name || 'Unknown',
        };
    }
    
    // =========================================================================
    // Not Wanted Activity Methods
    // =========================================================================
    
    /**
     * Mark an activity as "not wanted" by the player.
     * Activities marked by any room member won't appear in that room.
     */
    async markActivityNotWanted(playerId, activityId) {
        return await this.callReducer('mark_activity_not_wanted', [playerId, activityId]);
    }
    
    /**
     * Remove an activity from the player's "not wanted" list.
     */
    async unmarkActivityNotWanted(playerId, activityId) {
        return await this.callReducer('unmark_activity_not_wanted', [playerId, activityId]);
    }
    
    /**
     * Get all activities marked as "not wanted" by a player from cache.
     */
    getNotWantedActivities(playerId) {
        const notWanted = [];
        for (const nw of this.cache.player_not_wanted_activity.values()) {
            if (nw.playerId === playerId) {
                const activity = this.cache.activity.get(nw.activityId);
                const category = activity ? this.cache.category.get(activity.categoryId) : null;
                notWanted.push({
                    ...nw,
                    activity,
                    categoryName: category?.name || 'Unknown',
                });
            }
        }
        return notWanted;
    }
    
    /**
     * Check if a specific activity is in the player's not-wanted list.
     */
    isActivityNotWanted(playerId, activityId) {
        for (const nw of this.cache.player_not_wanted_activity.values()) {
            if (nw.playerId === playerId && nw.activityId === activityId) {
                return true;
            }
        }
        return false;
    }
    
    // =========================================================================
    // Category Preferences
    // =========================================================================
    
    /**
     * Initialize user preferences with the non-adult categories.
     * Called automatically when opening preferences dialog.
     */
    async initUserPreferences() {
        return await this.callReducer('init_user_preferences', []);
    }
    
    /**
     * Add a category to user preferences.
     */
    async addUserCategoryPreference(categoryId) {
        return await this.callReducer('add_user_category_preference', [categoryId]);
    }
    
    /**
     * Remove a category from user preferences.
     */
    async removeUserCategoryPreference(categoryId) {
        return await this.callReducer('remove_user_category_preference', [categoryId]);
    }
    
    /**
     * Set all user category preferences at once.
     */
    async setUserCategoryPreferences(categoryIds) {
        return await this.callReducer('set_user_category_preferences', [categoryIds]);
    }
    
    /**
     * Add a category to player preferences.
     */
    async addPlayerCategoryPreference(playerId, categoryId) {
        return await this.callReducer('add_player_category_preference', [playerId, categoryId]);
    }
    
    /**
     * Remove a category from player preferences.
     */
    async removePlayerCategoryPreference(playerId, categoryId) {
        return await this.callReducer('remove_player_category_preference', [playerId, categoryId]);
    }
    
    /**
     * Set all player category preferences at once.
     */
    async setPlayerCategoryPreferences(playerId, categoryIds) {
        return await this.callReducer('set_player_category_preferences', [playerId, categoryIds]);
    }
    
    /**
     * Get all categories from cache.
     * 
     * Categories are loaded via WebSocket subscription immediately on connect
     * (before other tables). If categories aren't loaded yet, waits for them.
     * 
     * Use `onCategoriesLoaded` callback for proactive notification.
     */
    async getAllCategories() {
        // If categories are already loaded, return immediately
        if (this.categoriesLoaded && this.cache.category.size > 0) {
            return Array.from(this.cache.category.values())
                .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
        }
        
        // First, ensure we're connected
        if (!this.isConnected()) {
            console.log('[STDB] Not connected, waiting for connection...');
            const connected = await this.waitForConnection(5000);
            if (!connected) {
                console.error('[STDB] Failed to connect - cannot load categories');
                return [];
            }
        }
        
        // Wait for categories to load (max 5 seconds)
        console.log('[STDB] Waiting for categories to load from subscription...');
        const maxWait = 5000;
        const checkInterval = 100;
        let waited = 0;
        
        while (waited < maxWait && this.cache.category.size === 0) {
            await new Promise(resolve => setTimeout(resolve, checkInterval));
            waited += checkInterval;
        }
        
        if (this.cache.category.size === 0) {
            console.error('[STDB] Categories not loaded after waiting - subscription may have failed');
            console.log('[STDB] Connection state:', this.ws?.readyState, 'Cache size:', this.cache.category.size);
        } else {
            this.categoriesLoaded = true;
            console.log(`[STDB] Categories ready: ${this.cache.category.size}`);
        }
        
        return Array.from(this.cache.category.values())
            .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    }
    
    /**
     * Check if categories are already loaded.
     */
    areCategoriesLoaded() {
        return this.categoriesLoaded && this.cache.category.size > 0;
    }
    
    /**
     * Get user's selected category IDs from cache.
     * Returns IDs of categories the user has selected.
     */
    getUserCategoryPreferences(userId) {
        const prefs = [];
        for (const pref of this.cache.user_category_preference.values()) {
            if (pref.userId === userId) {
                prefs.push(pref.categoryId);
            }
        }
        return prefs;
    }
    
    /**
     * Get player's selected category IDs from cache.
     * Returns IDs of categories the player has selected.
     */
    getPlayerCategoryPreferences(playerId) {
        const prefs = [];
        for (const pref of this.cache.player_category_preference.values()) {
            if (pref.playerId === playerId) {
                prefs.push(pref.categoryId);
            }
        }
        return prefs;
    }
    
    /**
     * Get the current user from cache.
     */
    getCurrentUser() {
        // The server only ever sends this user's own row
        return this.cache.user.values().next().value ?? null;
    }
    
    /**
     * Check if a category is selected for a user.
     */
    isUserCategorySelected(userId, categoryId) {
        for (const pref of this.cache.user_category_preference.values()) {
            if (pref.userId === userId && pref.categoryId === categoryId) {
                return true;
            }
        }
        return false;
    }
    
    /**
     * Check if a category is selected for a player.
     */
    isPlayerCategorySelected(playerId, categoryId) {
        for (const pref of this.cache.player_category_preference.values()) {
            if (pref.playerId === playerId && pref.categoryId === categoryId) {
                return true;
            }
        }
        return false;
    }
    
    /**
     * Get default category IDs (the non-adult ones).
     */
    getDefaultCategoryIds() {
        const defaults = [];
        for (const cat of this.cache.category.values()) {
            if (!cat.adult) {
                defaults.push(cat.id);
            }
        }
        return defaults;
    }
}
