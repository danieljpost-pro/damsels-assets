/**
 * Damsels - Client Application
 * 
 * Handles connection to SpacetimeDB and UI state management
 * for login, player selection, room creation/joining, and role selection.
 */

import { SpacetimeDBClient } from './spacetimedb-client.js';
import { createDoneCheck } from './done.js';
import { createRoomList } from './rooms.js';
import { createRoomTimer } from './timer.js';
import { createVideoEmbed } from './video.js';

// =============================================================================
// Configuration
// =============================================================================

// Each site's pages name the game they belong to
const { module, defaultTheme } = document.body.dataset;

const CONFIG = {
    // The proxy that serves this page also leads to the game server
    spacetimedb: {
        host: '',
        wsHost: `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`,
        module,
    },
    storage: {
        username: `${module}_username`,
        playerId: `${module}_player_id`,
        // In sessionStorage: who to continue as after a refresh
        signedIn: `${module}_signed_in`,
    },
};

// =============================================================================
// State Management
// =============================================================================

const state = {
    connected: false,
    identity: null,
    // User (authenticated account)
    user: null,
    // Selected Player identity
    player: null,
    // Available players for this user
    players: [],
    // Current room
    currentRoom: null,
    currentRole: null,
    roomMembers: [],
    // UI state
    currentStep: 'login',
    pendingAction: null,
    pendingRoomCode: null,
    pendingRoomName: null,
    invitationToken: null,
    // Set when the connection drops while in a room
    lostConnection: false,
    // Room activity state
    currentRoomActivity: null,
    completedActivityId: null,
    // Room available activities (intersection of all members' unlocked activities)
    roomAvailableActivities: [],
};

// =============================================================================
// DOM Elements
// =============================================================================

const elements = {
    // Steps
    stepLogin: document.getElementById('step-login'),
    stepPlayer: document.getElementById('step-player'),
    stepRoom: document.getElementById('step-room'),
    stepCreateRoom: document.getElementById('step-create-room'),
    stepRole: document.getElementById('step-role'),
    stepLobby: document.getElementById('step-lobby'),
    
    // Login form
    loginForm: document.getElementById('login-form'),
    usernameInput: document.getElementById('username'),
    passwordInput: document.getElementById('password'),
    loginError: document.getElementById('login-error'),
    btnRegister: document.getElementById('btn-register'),
    
    // Player selection
    currentUser: document.getElementById('current-user'),
    btnLogout: document.getElementById('btn-logout'),
    playerList: document.getElementById('player-list'),
    playerForm: document.getElementById('player-form'),
    playerNameInput: document.getElementById('player-name'),
    playerError: document.getElementById('player-error'),
    
    // Room selection
    currentPlayer: document.getElementById('current-player'),
    btnBackPlayer: document.getElementById('btn-back-player'),
    invitationSection: document.getElementById('invitation-section'),
    invitationForm: document.getElementById('invitation-form'),
    invitationTokenInput: document.getElementById('invitation-token'),
    invitationError: document.getElementById('invitation-error'),
    btnCreateRoom: document.getElementById('btn-create-room'),
    joinForm: document.getElementById('join-form'),
    roomCodeInput: document.getElementById('room-code'),
    joinError: document.getElementById('join-error'),
    
    // Room creation
    createRoomForm: document.getElementById('create-room-form'),
    roomNameInput: document.getElementById('room-name'),
    createRoomError: document.getElementById('create-room-error'),
    btnBackRoom: document.getElementById('btn-back-room'),
    
    // Role selection
    currentRoomCode: document.getElementById('current-room-code'),
    roleCards: document.querySelectorAll('.role-card:not(.role-card--dev)'),
    roleError: document.getElementById('role-error'),
    btnBackRole: document.getElementById('btn-back-role'),
    
    // Lobby
    lobbyRoomName: document.getElementById('lobby-room-name'),
    lobbyRoomCode: document.getElementById('lobby-room-code'),
    lobbyPlayers: document.getElementById('lobby-players'),
    lobbyActivities: document.getElementById('lobby-activities'),
    activitiesCount: document.getElementById('activities-count'),
    newActivitiesToast: document.getElementById('new-activities-toast'),
    btnDismissNew: document.getElementById('btn-dismiss-new'),
    btnShareCode: document.getElementById('btn-share-code'),
    btnLeaveRoom: document.getElementById('btn-leave-room'),
    ownerControls: document.getElementById('owner-controls'),
    btnCreateInvite: document.getElementById('btn-create-invite'),
    inviteResult: document.getElementById('invite-result'),
    inviteTokenDisplay: document.getElementById('invite-token-display'),
    btnCopyInvite: document.getElementById('btn-copy-invite'),
    btnCloseRoom: document.getElementById('btn-close-room'),
    
    // Connection status
    connectionStatus: document.getElementById('connection-status'),
    
    // Debug (dev only)
    debugActivitiesList: document.getElementById('debug-activities-list'),
    
    // Hamburger Menu
    menuToggle: document.getElementById('menu-toggle'),
    menuDropdown: document.getElementById('menu-dropdown'),
    menuPreferences: document.getElementById('menu-preferences'),
    menuReloadRoom: document.getElementById('menu-reload-room'),
    menuShareRoom: document.getElementById('menu-share-room'),
    menuLogout: document.getElementById('menu-logout'),
    
    // QR Modal
    qrModal: document.getElementById('qr-modal'),
    qrModalClose: document.getElementById('qr-modal-close'),
    qrCodeContainer: document.getElementById('qr-code-container'),
    qrRoomId: document.getElementById('qr-room-id'),
    qrRoomUrl: document.getElementById('qr-room-url'),
    qrCopyUrl: document.getElementById('qr-copy-url'),
    themeToggle: document.getElementById('theme-toggle-checkbox'),
    
    // Preferences Modal
    preferencesModal: document.getElementById('preferences-modal'),
    preferencesTitle: document.getElementById('preferences-title'),
    preferencesClose: document.getElementById('preferences-close'),
    preferencesCategories: document.getElementById('preferences-categories'),
    preferencesSelectAll: document.getElementById('preferences-select-all'),
    preferencesSelectNone: document.getElementById('preferences-select-none'),
    preferencesDone: document.getElementById('preferences-done'),
    
    // Activity Detail View
    stepActivity: document.getElementById('step-activity'),
    btnChooseForMe: document.getElementById('btn-choose-for-me'),
    activityCategory: document.getElementById('activity-category'),
    activityKind: document.getElementById('activity-kind'),
    activityTitle: document.getElementById('activity-title'),
    activityDescription: document.getElementById('activity-description'),
    activityVideoContainer: document.getElementById('activity-video-container'),
    activityInstructionsContainer: document.getElementById('activity-instructions-container'),
    activityInstructions: document.getElementById('activity-instructions'),
    activityXpReward: document.getElementById('activity-xp-reward'),
    activityActionsViewing: document.getElementById('activity-actions-viewing'),
    activityActionsProgress: document.getElementById('activity-actions-progress'),
    activityParticipants: document.getElementById('activity-participants'),
    activityCompletion: document.getElementById('activity-completion'),
    activityXpEarned: document.getElementById('activity-xp-earned'),
    ratingStars: document.getElementById('rating-stars'),
    btnStartActivity: document.getElementById('btn-start-activity'),
    btnGoBack: document.getElementById('btn-go-back'),
    btnCompleteActivity: document.getElementById('btn-complete-activity'),
    diceSwitch: document.getElementById('dice-switch'),
    diceSwitchBox: document.getElementById('dice-switch-box'),
    activityRating: document.getElementById('activity-rating'),
    btnCancelActivity: document.getElementById('btn-cancel-activity'),
    btnBackToLobby: document.getElementById('btn-back-to-lobby'),
    btnNotWanted: document.getElementById('btn-not-wanted'),
};

// =============================================================================
// SpacetimeDB Client
// =============================================================================

const client = new SpacetimeDBClient(CONFIG.spacetimedb);

// On a site with parents only they can complete activities. They earn nothing
const hasParents = Boolean(document.querySelector('.role-card[data-role="Parent"]'));

function isParent() {
    return state.roomMembers.some(m => m.playerId === state.player?.id && m.role === 'Parent');
}

const isInRoom = () => state.currentRoom && ['lobby', 'activity'].includes(state.currentStep);
const roomTimer = createRoomTimer({
    getTimer: () => (isInRoom() ? client.getRoomTimer(state.currentRoom.id) : null),
    canSet: () => Boolean(isInRoom() && isParent()),
    set: seconds => client.setRoomTimer(state.player.id, state.currentRoom.id, seconds),
    stop: () => client.clearRoomTimer(state.player.id, state.currentRoom.id),
});
const doneCheck = createDoneCheck({
    getActivity: () => {
        const activity = isInRoom() ? client.getRoomActivity(state.currentRoom.id) : null;
        return activity?.status === 'InProgress' ? activity : null;
    },
    getMe: () => state.player?.id,
    isParent,
    claim: activityId => client.claimDone(state.player.id, activityId),
    reject: (activityId, childId) => client.rejectDone(state.player.id, activityId, childId),
});
const roomList = createRoomList({
    getRooms: () => client.getOpenRooms(),
    rejoin: async room => {
        const result = await client.joinRoom(state.player.id, room.code, room.role);
        if (result.ok) await enterRoom(result, room.role);
        return result;
    },
    chooseRole: room => {
        state.pendingAction = 'join';
        state.pendingRoomCode = room.code;
        showStep('role');
    },
});

// =============================================================================
// UI Helpers
// =============================================================================

/** Offer the dice, unless a parent turned them off, and to parents always, with the switch. */
function drawDice() {
    const isOn = !state.currentRoom || client.isDiceOn(state.currentRoom.id);
    elements.btnChooseForMe?.classList.toggle('hidden', !isOn && !isParent());
    elements.diceSwitch?.classList.toggle('hidden', !isParent());
    if (elements.diceSwitchBox) elements.diceSwitchBox.checked = isOn;
}

function drawParentControls() {
    roomTimer.draw();
    doneCheck.draw();
    drawDice();
}

async function handleDiceSwitch() {
    const result = await client.setRoomDice(state.player.id, state.currentRoom.id, elements.diceSwitchBox.checked);
    if (!result.ok) alert('Failed to change this: ' + result.error);
    drawDice();
}

function showStep(stepName) {
    state.currentStep = stepName;
    if (stepName !== 'activity') showActivityVideo(null); // Or it would play on unseen
    
    // Remove hidden class and toggle step--active for each step
    const steps = [
        { el: elements.stepLogin, name: 'login' },
        { el: elements.stepPlayer, name: 'player' },
        { el: elements.stepRoom, name: 'room' },
        { el: elements.stepCreateRoom, name: 'create-room' },
        { el: elements.stepRole, name: 'role' },
        { el: elements.stepLobby, name: 'lobby' },
        { el: elements.stepActivity, name: 'activity' },
    ];
    
    steps.forEach(({ el, name }) => {
        if (el) {
            const isActive = stepName === name;
            el.classList.toggle('step--active', isActive);
            if (isActive) el.classList.remove('hidden');
        }
    });
    // The server turns everyone else away. This only saves them the attempt
    elements.roleCards?.forEach(card => {
        card.classList.toggle('hidden', card.dataset.role === 'Parent' && !client.isParentAccount());
    });
    drawParentControls();
    noteSignIn();
}
window.showStep = showStep;

/**
 * Note who is signed in, for `resumeSignIn`. The note goes when the tab is
 * closed. Then the password is needed again, as others may use this device.
 */
function noteSignIn() {
    const { user, player } = state;
    if (user) {
        sessionStorage.setItem(CONFIG.storage.signedIn, JSON.stringify({ user: user.id, player: player?.id }));
    } else {
        sessionStorage.removeItem(CONFIG.storage.signedIn);
    }
}

/** After a refresh, continue as the same user and player. */
async function resumeSignIn() {
    const note = JSON.parse(sessionStorage.getItem(CONFIG.storage.signedIn));
    if (state.user || !note) return;
    
    const user = client.getCurrentUser();
    if (user?.id === note.user) {
        await continueAs(user.username);
        selectPlayer(note.player);
    }
    elements.loginForm?.classList.remove('hidden');
}

/** Go on as the user that this browser is signed in as. */
async function continueAs(username) {
    state.user = client.getCurrentUser();
    localStorage.setItem(CONFIG.storage.username, username);
    
    if (elements.currentUser) elements.currentUser.textContent = `Welcome, ${username}`;
    updatePreferencesMenuVisibility();
    
    await loadPlayers();
    showStep('player');
}

function showError(element, message) {
    if (!element) return;
    element.textContent = message;
    element.classList.add('login-form__error--visible');
    setTimeout(() => element.classList.remove('login-form__error--visible'), 5000);
}

function clearError(element) {
    if (!element) return;
    element.textContent = '';
    element.classList.remove('login-form__error--visible');
}

function updateConnectionStatus(connected, text = null) {
    const statusEl = elements.connectionStatus;
    if (!statusEl) return;
    statusEl.classList.toggle('connection-status--connected', connected);
    statusEl.classList.toggle('connection-status--disconnected', !connected);
    if (text) statusEl.querySelector('.connection-status__text').textContent = text;
}

/**
 * Shows a toast notification when players join, leave, or change roles
 */
function showPlayerJoinNotification(message, type = 'joined') {
    // Create notification container if it doesn't exist
    let container = document.getElementById('player-notifications');
    if (!container) {
        container = document.createElement('div');
        container.id = 'player-notifications';
        container.className = 'player-notifications';
        document.body.appendChild(container);
    }
    
    // Create notification element
    const notification = document.createElement('div');
    notification.className = `player-notification player-notification--${type}`;
    
    const icon = type === 'joined' ? '👋' : type === 'left' ? '🚪' : '🔄';
    notification.innerHTML = `
        <span class="player-notification__icon">${icon}</span>
        <span class="player-notification__message">${escapeHtml(message)}</span>
    `;
    
    container.appendChild(notification);
    
    // Trigger animation
    requestAnimationFrame(() => {
        notification.classList.add('player-notification--visible');
    });
    
    // Remove after delay
    setTimeout(() => {
        notification.classList.remove('player-notification--visible');
        notification.classList.add('player-notification--exiting');
        setTimeout(() => notification.remove(), 300);
    }, 3000);
}

function updateDebugActivities() {
    const container = elements.debugActivitiesList;
    if (!container) return; // Not in dev mode
    
    const playerId = state.player?.id;
    const playerXp = state.player?.xp || 0;
    
    if (!playerId) {
        container.innerHTML = '<p class="debug-activities__empty">Select a player to see activities</p>';
        return;
    }
    
    const activities = client.getAvailableActivities(playerId, playerXp);
    
    if (activities.length === 0) {
        container.innerHTML = '<p class="debug-activities__empty">No available activities (check if activities are seeded)</p>';
        return;
    }
    
    container.innerHTML = activities.map(activity => {
        const kindClass = activity.kind === 'Skill' ? 'skill' : 'activity';
        return `
            <div class="debug-activities__item">
                <div>
                    <span class="debug-activities__name">${escapeHtml(activity.name)}</span>
                    <span class="debug-activities__category">${escapeHtml(activity.category)}</span>
                </div>
                <div>
                    <span class="debug-activities__kind debug-activities__kind--${kindClass}">${activity.kind}</span>
                    <span class="debug-activities__xp">+${activity.xpReward} XP</span>
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Tell the player about their own new activities. The lobby list is separate:
 * it only shows what the whole room can do.
 */
function updateNewActivitiesToast(newActivities) {
    const own = newActivities.filter(a => a.playerId === state.player?.id);
    if (own.length > 0 && elements.newActivitiesToast) {
        elements.newActivitiesToast.classList.remove('hidden');
        elements.newActivitiesToast.querySelector('.new-activities-toast__text').textContent = unlockedText(own);
    }
}

/** "1 new chore and 2 new rewards unlocked!", in the words of this site. */
function unlockedText(unlocked) {
    const { one, many, rewardOne, rewardMany } = elements.newActivitiesToast.dataset;
    const counts = new Map();
    for (const { xpRequired } of unlocked) {
        const names = xpRequired ? [rewardOne, rewardMany] : [one, many];
        const [name] = names;
        counts.set(name, { names, count: (counts.get(name)?.count ?? 0) + 1 });
    }
    const parts = [...counts.values()].map(({ names, count }) => `${count} new ${names[count === 1 ? 0 : 1]}`);
    return `${parts.join(' and ')} unlocked!`;
}

/**
 * Render activities available to ALL room members.
 * Shows the intersection of unlocked activities filtered by preferences.
 */
function renderRoomAvailableActivities() {
    const container = elements.lobbyActivities;
    if (!container) return;
    
    const activities = state.roomAvailableActivities;
    
    // Update count
    if (elements.activitiesCount) {
        elements.activitiesCount.textContent = activities.length;
    }
    
    if (activities.length === 0) {
        const memberCount = takingPart().length;
        if (memberCount === 0 && state.roomMembers.length > 0) {
            container.innerHTML = '<p class="lobby__empty">Waiting for a child to join.</p>';
            return;
        }
        container.innerHTML = `
            <p class="lobby__empty">
                No activities available for all ${memberCount} room members yet.<br>
                <small>Activities must be unlocked by all members and match everyone's category preferences.</small>
            </p>
        `;
        return;
    }
    
    // Group by category
    const byCategory = {};
    for (const activity of activities) {
        const cat = activity.category || 'Unknown';
        if (!byCategory[cat]) byCategory[cat] = [];
        byCategory[cat].push(activity);
    }
    
    container.innerHTML = `
        <div class="room-activities-header">
            <span class="room-activities-badge">${activities.length} activities for all ${takingPart().length} members</span>
        </div>
    ` + Object.entries(byCategory).map(([category, catActivities]) => `
        <div class="activity-category">
            <h4 class="activity-category__name">${escapeHtml(category)}</h4>
            <div class="activity-category__list">
                ${catActivities.map(activity => {
                    const kindClass = activity.kind === 'Skill' ? 'activity-card--skill' : '';
                    return `
                        <div class="activity-card ${kindClass}" data-activity-id="${activity.id}">
                            <div class="activity-card__header">
                                <span class="activity-card__name">${escapeHtml(activity.name)}</span>
                                <span class="activity-card__kind">${activity.kind}</span>
                            </div>
                            <p class="activity-card__desc">${escapeHtml(activity.description)}</p>
                            <div class="activity-card__footer">
                                <span class="activity-card__xp">${xpOffer(activity)}</span>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    `).join('');
    
    // Add click handlers to activity cards
    container.querySelectorAll('.activity-card').forEach(card => {
        card.addEventListener('click', () => {
            const activityId = parseInt(card.dataset.activityId);
            if (activityId) {
                handleSelectActivity(activityId);
            }
        });
    });
}

async function dismissNewActivities() {
    if (!state.player?.id) return;
    
    await client.acknowledgeNewActivities(state.player.id);
    
    if (elements.newActivitiesToast) {
        elements.newActivitiesToast.classList.add('hidden');
    }
}

// =============================================================================
// Activity Detail Functions
// =============================================================================

/** The room members whose XP counts. */
function takingPart() {
    return state.roomMembers.filter(m => m.role !== 'Parent');
}

/**
 * What the current player would earn. Repeats earn nothing.
 */
function xpOffer(activity) {
    if (hasParents && !activity.xpReward) return '🎁 Reward';
    return client.hasCompletedActivity(state.player?.id, activity.id)
        ? 'Already done, no XP'
        : `+${activity.xpReward || 0} XP`;
}

/**
 * Show a video, or none. A video that is already showing is left alone, so that
 * it keeps playing when something else in the room changes.
 */
function showActivityVideo(videoUrl) {
    const container = elements.activityVideoContainer;
    if (!container || container.dataset.url === (videoUrl ?? '')) return;
    
    const embed = createVideoEmbed(videoUrl);
    container.dataset.url = videoUrl ?? '';
    container.replaceChildren(...(embed ? [embed.element] : []));
    container.classList.toggle('hidden', !embed);
}

function showActivityDetail(activity, roomActivity) {
    if (!activity) return;
    
    state.currentRoomActivity = roomActivity;
    
    // Populate activity details - categoryName comes from roomActivity, not activity
    if (elements.activityCategory) {
        elements.activityCategory.textContent = roomActivity?.categoryName || activity.category || 'Unknown';
    }
    if (elements.activityKind) {
        elements.activityKind.textContent = activity.kind || 'Activity';
        elements.activityKind.className = `activity-detail__kind activity-detail__kind--${(activity.kind || 'activity').toLowerCase()}`;
    }
    if (elements.activityTitle) {
        elements.activityTitle.textContent = activity.name || 'Unnamed Activity';
    }
    if (elements.activityDescription) {
        elements.activityDescription.textContent = activity.description || 'No description available.';
    }
    
    showActivityVideo(activity.videoUrl);
    
    // Instructions
    if (elements.activityInstructionsContainer && elements.activityInstructions) {
        if (activity.instructions) {
            elements.activityInstructions.textContent = activity.instructions;
            elements.activityInstructionsContainer.classList.remove('hidden');
        } else {
            elements.activityInstructionsContainer.classList.add('hidden');
        }
    }
    
    // XP reward
    if (elements.activityXpReward) {
        // Once completed, the completion screen says what was earned
        const isCompleted = roomActivity?.status === 'Completed';
        elements.activityXpReward.classList.toggle('hidden', isCompleted);
        elements.activityXpReward.querySelector('.xp-value').textContent = xpOffer(activity);
    }
    
    // Show appropriate action buttons based on status
    updateActivityActionButtons(roomActivity?.status || 'Viewing');
    
    showStep('activity');
}

function updateActivityActionButtons(status) {
    // Hide all action groups
    elements.activityActionsViewing?.classList.add('hidden');
    elements.activityActionsProgress?.classList.add('hidden');
    elements.activityCompletion?.classList.add('hidden');
    
    if (status === 'Viewing') {
        elements.activityActionsViewing?.classList.remove('hidden');
    } else if (status === 'InProgress') {
        elements.activityActionsProgress?.classList.remove('hidden');
        const canComplete = !hasParents || isParent();
        elements.btnCompleteActivity?.classList.toggle('hidden', !canComplete);
        updateParticipantsList();
    } else if (status === 'Completed') {
        elements.activityCompletion?.classList.remove('hidden');
        if (elements.btnBackToLobby) {
            elements.btnBackToLobby.textContent = `← Back to ${state.currentRoom?.name || 'the Room'}`;
        }
        if (elements.activityXpEarned) {
            const own = state.currentRoomActivity?.participants?.find(p => p.playerId === state.player?.id);
            elements.activityXpEarned.querySelector('.xp-earned-value').textContent = 
                own?.xpEarned ? `+${own.xpEarned} XP earned!`
                    : own?.role === 'Parent' ? 'Checked. Thank you!'
                    : hasParents && state.currentRoomActivity?.activity?.xpReward === 0 ? 'Enjoy your reward!'
                    : 'No XP this time';
            elements.activityRating?.classList.toggle('hidden', own?.role === 'Parent');
        }
    }
}

function updateParticipantsList() {
    if (!elements.activityParticipants || !state.currentRoomActivity?.participants) return;
    
    const participants = state.currentRoomActivity.participants;
    if (participants.length === 0) {
        elements.activityParticipants.innerHTML = '<span class="participants-empty">Waiting for participants...</span>';
        return;
    }
    
    elements.activityParticipants.innerHTML = participants.map(p => `
        <span class="participant-chip">
            <span class="participant-role">${getRoleIcon(p.role)}</span>
            <span class="participant-name">${escapeHtml(p.username)}</span>
        </span>
    `).join('');
}

async function handleSelectActivity(activityId) {
    if (!state.player?.id || !state.currentRoom?.id) return;
    
    const result = await client.selectRoomActivity(state.player.id, state.currentRoom.id, activityId);
    if (!result.ok) {
        alert('Failed to select activity: ' + result.error);
        return;
    }
    
    // The room activity update callback will handle showing the detail view
}

async function handleChooseForMe() {
    if (!state.player?.id || !state.currentRoom?.id) return;
    
    // Add rolling animation to button
    elements.btnChooseForMe?.classList.add('btn-dice-roll--rolling');
    
    const result = await client.randomRoomActivity(state.player.id, state.currentRoom.id);
    
    elements.btnChooseForMe?.classList.remove('btn-dice-roll--rolling');
    
    if (!result.ok) {
        alert('Failed to select random activity: ' + result.error);
        return;
    }
    
    // The room activity update callback will handle showing the detail view
}

async function handleStartActivity() {
    if (!state.player?.id || !state.currentRoom?.id) return;
    
    setButtonLoading(elements.btnStartActivity, true);
    
    const result = await client.startRoomActivity(state.player.id, state.currentRoom.id);
    
    setButtonLoading(elements.btnStartActivity, false);
    
    if (!result.ok) {
        alert('Failed to start activity: ' + result.error);
        return;
    }
    
    // The room activity update callback will handle updating the UI
}

async function handleCompleteActivity() {
    if (!state.player?.id || !state.currentRoom?.id) return;
    
    setButtonLoading(elements.btnCompleteActivity, true);
    
    const result = await client.completeRoomActivity(state.player.id, state.currentRoom.id);
    
    setButtonLoading(elements.btnCompleteActivity, false);
    
    if (!result.ok) {
        alert('Failed to complete activity: ' + result.error);
        return;
    }
    
    // The room activity update shows the completion view to everyone who took part
}

/**
 * Show a finished activity, with XP earned and rating stars.
 */
function showCompletedActivity(roomActivity) {
    state.completedActivityId = roomActivity.activityId;
    resetRatingStars();
    showActivityDetail(roomActivity.activity, roomActivity);
}

async function handleCancelActivity() {
    if (!state.player?.id || !state.currentRoom?.id) return;
    
    if (!confirm('Cancel this activity? No progress will be saved.')) return;
    
    setButtonLoading(elements.btnCancelActivity, true);
    
    const result = await client.cancelRoomActivity(state.player.id, state.currentRoom.id);
    
    setButtonLoading(elements.btnCancelActivity, false);
    
    if (!result.ok) {
        alert('Failed to cancel activity: ' + result.error);
        return;
    }
    
    // Return to lobby
    state.currentRoomActivity = null;
    showStep('lobby');
}

function handleGoBack() {
    // Cancel any viewing activity and return to lobby
    if (state.currentRoomActivity && state.currentRoomActivity.status === 'Viewing') {
        // Cancel the viewing activity
        client.cancelRoomActivity(state.player.id, state.currentRoom.id);
    }
    
    state.currentRoomActivity = null;
    showStep('lobby');
}

async function handleRateActivity(rating) {
    if (!state.player?.id || !state.completedActivityId) return;
    
    const result = await client.rateActivity(state.player.id, state.completedActivityId, rating);
    if (!result.ok) {
        alert('Failed to rate activity: ' + result.error);
        return;
    }
    
    // Update star display
    highlightRatingStars(rating);
}

function highlightRatingStars(rating) {
    if (!elements.ratingStars) return;
    
    const stars = elements.ratingStars.querySelectorAll('.rating-star');
    stars.forEach((star, index) => {
        star.classList.toggle('rating-star--active', index < rating);
        star.classList.toggle('rating-star--selected', index < rating);
    });
}

function resetRatingStars() {
    if (!elements.ratingStars) return;
    
    const stars = elements.ratingStars.querySelectorAll('.rating-star');
    stars.forEach(star => {
        star.classList.remove('rating-star--active', 'rating-star--selected');
    });
}

async function handleBackToLobby() {
    showLobbyAfterActivity();
    
    // Everyone else in the room follows
    if (!state.player?.id || !state.currentRoom?.id) return;
    try {
        const result = await client.returnToLobby(state.player.id, state.currentRoom.id);
        if (!result.ok) throw new Error(result.error);
    } catch (error) {
        console.error('Failed to return the room to the lobby:', error);
    }
}

function showLobbyAfterActivity() {
    state.currentRoomActivity = null;
    state.completedActivityId = null;
    showStep('lobby');
    
    // Refresh activities list
    refreshRoomActivities();
}

async function handleNotWanted() {
    if (!state.player?.id || !state.currentRoomActivity?.activityId) return;
    
    const activityName = state.currentRoomActivity?.activity?.name || 'this activity';
    if (!confirm(`Mark "${activityName}" as not wanted?\n\nThis activity won't appear in any room you're in. You can undo this later from your profile.`)) {
        return;
    }
    
    setButtonLoading(elements.btnNotWanted, true);
    
    const result = await client.markActivityNotWanted(state.player.id, state.currentRoomActivity.activityId);
    
    setButtonLoading(elements.btnNotWanted, false);
    
    if (!result.ok) {
        alert('Failed to mark activity: ' + result.error);
        return;
    }
    
    // Cancel the current viewing activity and return to lobby
    await client.cancelRoomActivity(state.player.id, state.currentRoom.id);
    
    state.currentRoomActivity = null;
    showStep('lobby');
    
    // Refresh activities list (the marked activity should no longer appear)
    refreshRoomActivities();
}

function setButtonLoading(button, loading) {
    if (!button) return;
    button.classList.toggle('btn--loading', loading);
    button.disabled = loading;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatRoomCode(input) {
    let value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    input.value = value.slice(0, 5);
}

// =============================================================================
// Player Selection Functions
// =============================================================================

function renderPlayerList() {
    const container = elements.playerList;
    if (!container) return;
    
    if (state.players.length === 0) {
        container.innerHTML = '<div class="player-list__empty">No player identities yet. Create one below!</div>';
        return;
    }
    
    container.innerHTML = state.players.map(player => `
        <button class="player-card player-card--selectable" data-player-id="${player.id}">
            <div class="player-card__avatar">🎭</div>
            <div class="player-card__info">
                <span class="player-card__name">${escapeHtml(player.username)}</span>
                <span class="player-card__xp">${player.xp} XP</span>
            </div>
        </button>
    `).join('');
    
    // Add click handlers
    container.querySelectorAll('.player-card--selectable').forEach(card => {
        card.addEventListener('click', () => selectPlayer(parseInt(card.dataset.playerId)));
    });
}

async function loadPlayers() {
    try {
        const players = await client.getPlayersForUser();
        state.players = players;
        renderPlayerList();
    } catch (error) {
        console.error('Failed to load players:', error);
    }
}

function renderCurrentPlayer() {
    if (!elements.currentPlayer || !state.player) return;
    elements.currentPlayer.innerHTML = `Playing as: <strong>${escapeHtml(state.player.username)}</strong> <span class="player-xp">(${state.player.xp} XP)</span>`;
}

/**
 * Pick up changes to our own players, such as XP earned.
 */
function refreshOwnPlayers() {
    if (!state.user) return;
    state.players = client.getPlayersFromCache();
    const player = state.players.find(p => p.id === state.player?.id);
    if (player) {
        state.player = player;
        renderCurrentPlayer();
    }
}

async function selectPlayer(playerId) {
    const player = state.players.find(p => p.id === playerId);
    if (!player) return;
    
    state.player = player;
    localStorage.setItem(CONFIG.storage.playerId, playerId);
    
    renderCurrentPlayer();
    
    // Update UI
    updatePreferencesMenuVisibility();
    updateDebugActivities();
    
    // Arrived through a shared link: go straight to choosing a role
    const sharedJoin = state.pendingAction === 'join' && state.pendingRoomCode;
    showStep(sharedJoin ? 'role' : 'room');
}

// =============================================================================
// Lobby Functions
// =============================================================================

function getRoleIcon(role) {
    const card = Array.from(elements.roleCards).find(c => c.dataset.role === role);
    return card?.querySelector('.role-card__icon').textContent || '👤';
}

function renderRoomMembers() {
    const container = elements.lobbyPlayers;
    if (!container) return;
    
    if (state.roomMembers.length === 0) {
        container.innerHTML = '<div class="lobby__empty">No players yet</div>';
        return;
    }
    
    container.innerHTML = state.roomMembers.map(member => {
        const isYou = member.playerId === state.player?.id;
        return `
            <div class="player-card ${isYou ? 'player-card--you' : ''}">
                <div class="player-card__avatar">${getRoleIcon(member.role)}</div>
                <div class="player-card__info">
                    <span class="player-card__name">${escapeHtml(member.username)}</span>
                    <span class="player-card__meta">
                        <span class="player-card__role">${member.role}</span>
                        ${member.role === 'Parent' ? '' : `<span class="player-card__xp">${member.xp || 0} XP</span>`}
                    </span>
                </div>
            </div>
        `;
    }).join('');
}

async function showLobby() {
    if (elements.lobbyRoomName) elements.lobbyRoomName.textContent = state.currentRoom?.name || 'Room';
    if (elements.lobbyRoomCode) elements.lobbyRoomCode.textContent = state.currentRoom?.code || '?????';
    
    const isOwner = state.currentRoom?.ownerId === state.player?.id;
    elements.ownerControls?.classList.toggle('hidden', !isOwner);
    
    renderRoomMembers();
    updateShareRoomMenuVisibility();
    showStep('lobby');
    
    refreshRoomActivities();
    
    // Joined, or rejoined, while the room is in the middle of something
    const underway = client.getRoomActivity(state.currentRoom?.id);
    if (underway) showActivityDetail(underway.activity, underway);
}

/**
 * Redraw the lobby list: activities available to everyone in the room.
 */
function refreshRoomActivities() {
    if (!state.currentRoom?.id) return;
    state.roomAvailableActivities = client.getRoomAvailableActivities(state.currentRoom.id);
    renderRoomAvailableActivities();
}

// =============================================================================
// Event Handlers
// =============================================================================

async function handleLogin(e) {
    e.preventDefault();
    const username = elements.usernameInput?.value.trim();
    const password = elements.passwordInput?.value;
    
    if (!username || !password) {
        showError(elements.loginError, 'Please enter username and password');
        return;
    }
    
    setButtonLoading(e.target.querySelector('[data-action="login"]'), true);
    clearError(elements.loginError);
    
    const result = await client.loginUser(username, password);
    setButtonLoading(e.target.querySelector('[data-action="login"]'), false);
    
    if (!result.ok) {
        showError(elements.loginError, result.error || 'Login failed');
        return;
    }
    
    await continueAs(username);
}

async function handleRegister() {
    const username = elements.usernameInput?.value.trim();
    const password = elements.passwordInput?.value;
    
    if (!username || !password) {
        showError(elements.loginError, 'Please enter username and password');
        return;
    }
    
    if (password.length < 4) {
        showError(elements.loginError, 'Password must be at least 4 characters');
        return;
    }
    
    setButtonLoading(elements.btnRegister, true);
    clearError(elements.loginError);
    
    const result = await client.registerUser(username, password);
    setButtonLoading(elements.btnRegister, false);
    
    if (!result.ok) {
        showError(elements.loginError, result.error || 'Registration failed');
        return;
    }
    
    await continueAs(username);
}

async function handleLogout() {
    console.log('[App] Logging out...');
    
    // Call backend to update last_seen and clear session
    // This also disconnects the WebSocket and stops all reconnection attempts
    await client.logoutUser();
    
    // Clear all local state
    state.user = null;
    state.player = null;
    state.players = [];
    state.currentRoom = null;
    state.currentRole = null;
    state.roomMembers = [];
    state.connected = false;
    state.currentRoomActivity = null;
    state.completedActivityId = null;
    
    localStorage.removeItem(CONFIG.storage.username);
    localStorage.removeItem(CONFIG.storage.playerId);
    
    // Clear inputs
    if (elements.usernameInput) elements.usernameInput.value = '';
    if (elements.passwordInput) elements.passwordInput.value = '';
    
    // Update UI
    updatePreferencesMenuVisibility();
    updateShareRoomMenuVisibility();
    updateConnectionStatus(false, 'Logged out');
    
    console.log('[App] Logout complete - WebSocket disconnected');
    showStep('login');
}

async function handleCreatePlayer(e) {
    e.preventDefault();
    const playerName = elements.playerNameInput?.value.trim();
    
    if (!playerName) {
        showError(elements.playerError, 'Please enter a player name');
        return;
    }
    
    clearError(elements.playerError);
    
    const result = await client.createPlayer(playerName);
    if (!result.ok) {
        showError(elements.playerError, result.error || 'Failed to create player');
        return;
    }
    
    elements.playerNameInput.value = '';
    await loadPlayers();
}

function handleCreateRoomClick() {
    state.pendingAction = 'create';
    showStep('create-room');
}

async function handleCreateRoom(e) {
    e.preventDefault();
    const roomName = elements.roomNameInput?.value.trim() || `${state.player.username}'s Room`;
    
    clearError(elements.createRoomError);
    setButtonLoading(e.target.querySelector('.login-form__submit'), true);
    
    state.pendingRoomName = roomName;
    showStep('role');
    setButtonLoading(e.target.querySelector('.login-form__submit'), false);
}

async function handleJoinRoom(e) {
    e.preventDefault();
    const roomCode = elements.roomCodeInput?.value.trim().toUpperCase();
    
    if (!roomCode || roomCode.length !== 5) {
        showError(elements.joinError, 'Please enter a 5-character room code');
        return;
    }
    
    clearError(elements.joinError);
    state.pendingAction = 'join';
    state.pendingRoomCode = roomCode;
    showStep('role');
}

async function handleAcceptInvitation(e) {
    e.preventDefault();
    const token = elements.invitationTokenInput?.value.trim();
    
    if (!token) {
        showError(elements.invitationError, 'Please enter an invitation token');
        return;
    }
    
    clearError(elements.invitationError);
    state.pendingAction = 'invitation';
    state.invitationToken = token;
    showStep('role');
}

async function handleRoleSelect(e) {
    const card = e.target.closest('.role-card');
    if (!card) return;
    
    const role = card.dataset.role;
    if (!role) return;
    
    clearError(elements.roleError);
    setButtonLoading(card, true);
    
    let result;
    if (state.pendingAction === 'create') {
        result = await client.createRoom(state.player.id, state.pendingRoomName, role);
    } else if (state.pendingAction === 'join') {
        result = await client.joinRoom(state.player.id, state.pendingRoomCode, role);
    } else if (state.pendingAction === 'invitation') {
        result = await client.acceptInvitation(state.player.id, state.invitationToken, role);
    }
    
    setButtonLoading(card, false);
    
    if (!result?.ok) {
        showError(elements.roleError, result?.error || 'Failed to proceed');
        return;
    }
    
    await enterRoom(result, role);
}

/** Show the room in which this player just got a seat. */
async function enterRoom({ room, members }, role) {
    state.pendingAction = null;
    state.pendingRoomCode = null;
    state.lostConnection = false;
    state.currentRoom = room;
    state.currentRole = role;
    state.roomMembers = members || [];
    forgetLink();
    
    // Initialize unlocked activities for this player
    if (state.player?.id) {
        await client.initializeUnlockedActivities(state.player.id);
    }
    
    showLobby();
}

/** Forget the room or invitation in the page's address, or a refresh would lead back to it. */
function forgetLink() {
    state.invitationToken = null;
    if (elements.invitationTokenInput) elements.invitationTokenInput.value = '';
    history.replaceState(null, '', window.location.pathname);
}

function handleBackFromRole() {
    state.pendingAction = null;
    state.pendingRoomCode = null;
    forgetLink();
    clearError(elements.roleError);
    showStep('room');
}

async function handleLeaveRoom() {
    if (!state.currentRoom || !state.player) return;
    
    // Clear the room first, so our own departure isn't reported as a removal
    const room = state.currentRoom;
    state.currentRoom = null;
    const result = await client.leaveRoom(state.player.id, room.id);
    if (!result.ok) {
        console.error('Failed to leave room:', result.error);
        state.currentRoom = room;
        return;
    }
    
    state.currentRole = null;
    state.roomMembers = [];
    updateShareRoomMenuVisibility();
    showStep('room');
}

async function handleReloadRoom() {
    if (!state.currentRoom) {
        console.log('[App] No room to reload');
        showPlayerJoinNotification('No room to reload', 'left');
        return;
    }
    
    console.log('[App] Reloading room members for room:', state.currentRoom.id);
    
    try {
        const members = await client.queryRoomMembers(state.currentRoom.id);
        console.log('[App] Reloaded room members:', members.length);
        
        state.roomMembers = members;
        renderRoomMembers();
        
        showPlayerJoinNotification('Room reloaded', 'role');
    } catch (error) {
        console.error('[App] Failed to reload room:', error);
        showPlayerJoinNotification('Failed to reload room', 'left');
    }
}

async function handleCreateInvitation() {
    if (!state.currentRoom || !state.player) return;
    
    const result = await client.createRoomInvitation(state.player.id, state.currentRoom.id);
    if (!result.ok) {
        alert('Failed to create invitation: ' + result.error);
        return;
    }
    
    if (elements.inviteResult) {
        elements.inviteResult.classList.remove('hidden');
        if (elements.inviteTokenDisplay) {
            elements.inviteTokenDisplay.value = result.token;
        }
    }
}

async function handleCloseRoom() {
    if (!state.currentRoom || !state.player) return;
    if (!confirm('Close this room? All players will be removed.')) return;
    
    // Clear the room first, so our own departure isn't reported as a removal
    const room = state.currentRoom;
    state.currentRoom = null;
    const result = await client.closeRoom(state.player.id, room.id);
    if (!result.ok) {
        alert('Failed to close room: ' + result.error);
        state.currentRoom = room;
        return;
    }
    
    state.currentRole = null;
    state.roomMembers = [];
    showStep('room');
}

async function copyRoomCode() {
    const code = state.currentRoom?.code;
    if (!code) return;
    try {
        await navigator.clipboard.writeText(code);
        elements.btnShareCode.textContent = '✓';
        setTimeout(() => elements.btnShareCode.textContent = '📋', 1500);
    } catch (err) {
        console.error('Failed to copy:', err);
    }
}

async function copyInvitation() {
    const token = elements.inviteTokenDisplay?.value;
    if (!token) return;
    try {
        await navigator.clipboard.writeText(token);
        elements.btnCopyInvite.textContent = 'Copied!';
        setTimeout(() => elements.btnCopyInvite.textContent = 'Copy', 1500);
    } catch (err) {
        console.error('Failed to copy:', err);
    }
}

// =============================================================================
// Initialization
// =============================================================================

async function init() {
    // Before connecting: until these are attached, the browser would submit the
    // login form itself
    setupEventListeners();
    
    updateConnectionStatus(false, 'Connecting...');
    
    // After a refresh, show the form only if it turns out to be needed
    elements.loginForm?.classList.toggle('hidden', sessionStorage.getItem(CONFIG.storage.signedIn) !== null);
    
    // Check for invitation in URL
    const urlParams = new URLSearchParams(window.location.search);
    const invitationToken = urlParams.get('invitation') || urlParams.get('invite') || urlParams.get('token');
    if (invitationToken) {
        state.invitationToken = invitationToken;
        if (elements.invitationTokenInput) elements.invitationTokenInput.value = invitationToken;
    }
    elements.invitationSection?.classList.remove('hidden');
    
    // Check for a room code in URL (from the share link or QR code)
    const joinCode = urlParams.get('join')?.trim().toUpperCase();
    if (joinCode && /^[A-Z0-9]{5}$/.test(joinCode)) {
        state.pendingAction = 'join';
        state.pendingRoomCode = joinCode;
        if (elements.roomCodeInput) elements.roomCodeInput.value = joinCode;
    }
    
    try {
        // Connect to SpacetimeDB
        client.onConnect = () => {
            state.connected = true;
            state.identity = client.identity;
            updateConnectionStatus(true, 'Connected');
            resumeSignIn();
        };
        
        client.onDisconnect = () => {
            state.connected = false;
            state.lostConnection = Boolean(state.currentRoom);
            updateConnectionStatus(false, 'Disconnected');
        };
        
        client.onError = (error) => {
            console.error('SpacetimeDB error:', error);
            updateConnectionStatus(false, 'Error');
        };
        
        client.onActivitiesUpdate = () => {
            updateDebugActivities();
        };
        
        // This account signed in on another browser
        client.onSignedOut = () => {
            state.user = null;
            state.player = null;
            state.players = [];
            state.currentRoom = null;
            state.currentRole = null;
            state.currentRoomActivity = null;
            state.roomMembers = [];
            updatePreferencesMenuVisibility();
            updateShareRoomMenuVisibility();
            showStep('login');
            showError(elements.loginError, 'You have been signed out of this browser');
        };
        
        client.onRoomMembersUpdate = (allMembers) => {
            refreshOwnPlayers();
            
            // Filter to current room only
            if (state.currentRoom?.id) {
                const roomMembers = allMembers.filter(m => m.roomId === state.currentRoom.id);
                
                // Check if membership changed
                const currentIds = new Set(state.roomMembers.map(m => m.playerId));
                const newIds = new Set(roomMembers.map(m => m.playerId));
                
                // Find who joined and who left
                const joined = roomMembers.filter(m => !currentIds.has(m.playerId));
                const left = state.roomMembers.filter(m => !newIds.has(m.playerId));
                
                // Check if current player was removed from the room
                if (state.player?.id && currentIds.has(state.player.id) && !newIds.has(state.player.id)) {
                    const { code } = state.currentRoom;
                    state.currentRoom = null;
                    state.currentRole = null;
                    state.currentRoomActivity = null;
                    state.roomMembers = [];
                    updateShareRoomMenuVisibility();
                    showStep('room');
                    if (state.lostConnection) {
                        // Dropping out gives up the seat, so offer the way back in
                        if (elements.roomCodeInput) elements.roomCodeInput.value = code;
                        showPlayerJoinNotification('Connection lost. Tap your room to go back in', 'left');
                    } else {
                        showPlayerJoinNotification('You are no longer in the room', 'left');
                    }
                    state.lostConnection = false;
                    return;
                }
                
                // Ownership passes on when the owner leaves
                state.currentRoom = client.cache.room.get(state.currentRoom.id) || state.currentRoom;
                elements.ownerControls?.classList.toggle('hidden', state.currentRoom.ownerId !== state.player?.id);
                
                if (joined.length > 0 || left.length > 0) {
                    state.roomMembers = roomMembers;
                    renderRoomMembers();
                    
                    if (state.currentStep === 'lobby') {
                        // Show notifications for joins/leaves
                        for (const member of joined) {
                            if (member.playerId !== state.player?.id) {
                                showPlayerJoinNotification(`${member.username} joined as ${member.role}`, 'joined');
                            }
                        }
                        for (const member of left) {
                            showPlayerJoinNotification(`${member.username} left the room`, 'left');
                        }
                    }
                } else {
                    // Check for role changes
                    const rolesChanged = roomMembers.some(newMember => {
                        const oldMember = state.roomMembers.find(m => m.playerId === newMember.playerId);
                        return oldMember && oldMember.role !== newMember.role;
                    });
                    
                    if (rolesChanged) {
                        const changedMembers = roomMembers.filter(newMember => {
                            const oldMember = state.roomMembers.find(m => m.playerId === newMember.playerId);
                            return oldMember && oldMember.role !== newMember.role;
                        });
                        
                        state.roomMembers = roomMembers;
                        if (state.currentStep === 'lobby') {
                            renderRoomMembers();
                            
                            // Notify about role changes
                            for (const member of changedMembers) {
                                showPlayerJoinNotification(`${member.username} changed role to ${member.role}`, 'role');
                            }
                        }
                    } else {
                        // XP may have changed
                        state.roomMembers = roomMembers;
                        renderRoomMembers();
                    }
                }
                drawParentControls();
            }
        };
        
        client.onOpenRoomsUpdate = () => roomList.draw();
        client.onRoomTimerUpdate = () => roomTimer.draw();
        client.onRoomDiceUpdate = drawDice;
        client.onDoneClaimsUpdate = () => doneCheck.draw();
        
        client.onUnlockedActivitiesUpdate = ({ new: newActivities }) => {
            updateNewActivitiesToast(newActivities);
        };
        
        client.onRoomActivityUpdate = (activeActivities) => {
            // Find activity for current room
            if (state.currentRoom?.id) {
                const inRoom = activeActivities.filter(ra => ra.roomId === state.currentRoom.id);
                const roomActivity = inRoom.find(ra => ra.status !== 'Completed');
                const finished = inRoom.find(ra => ra.status === 'Completed' && ra.id === state.currentRoomActivity?.id);
                
                if (roomActivity) {
                    // Store the current room activity
                    state.currentRoomActivity = roomActivity;
                    
                    // If we're in the lobby or already viewing activity, show/update detail
                    if (state.currentStep === 'lobby' || state.currentStep === 'activity') {
                        showActivityDetail(roomActivity.activity, roomActivity);
                    }
                } else if (finished) {
                    // Keep showing it, so participants can rate it
                    if (state.currentStep === 'activity' && state.currentRoomActivity.status !== 'Completed') {
                        showCompletedActivity(finished);
                    }
                } else if (state.currentStep === 'activity' && state.currentRoomActivity) {
                    // Another player cancelled it or returned the room to the lobby
                    showLobbyAfterActivity();
                }
            }
        };
        
        // Room available activities callback - called when room membership or preferences change
        client.onRoomAvailableActivitiesUpdate = (roomId, activities) => {
            // Only update if this is for our current room
            if (state.currentRoom?.id === roomId) {
                state.roomAvailableActivities = activities;
                
                // Update the UI if we're in the lobby
                if (state.currentStep === 'lobby') {
                    renderRoomAvailableActivities();
                }
            }
        };
        
        // Categories loaded callback - enables preferences UI early
        client.onCategoriesLoaded = (categories) => {
            console.log(`[App] Categories ready: ${categories.length} categories available`);
            // Categories are now available for the preferences modal
            // The preferences menu visibility is handled by updatePreferencesMenuVisibility()
        };
        
        // Give up the room seat as soon as the page is left. Browsers can keep an
        // old page and its socket alive for a while in case of a Back click; if
        // that happens, the client reconnects as after any lost connection.
        window.addEventListener('pagehide', () => client.ws?.close());
        
        await client.connect();
        
        // Pre-fill username if stored
        const storedUsername = localStorage.getItem(CONFIG.storage.username);
        if (storedUsername && elements.usernameInput) {
            elements.usernameInput.value = storedUsername;
        }
        
        
    } catch (error) {
        console.error('Failed to connect:', error);
        updateConnectionStatus(false, 'Connection failed');
        elements.loginForm?.classList.remove('hidden');
    }
}

function setupEventListeners() {
    // Login
    elements.loginForm?.addEventListener('submit', handleLogin);
    elements.btnRegister?.addEventListener('click', handleRegister);
    
    // Player selection
    elements.btnLogout?.addEventListener('click', handleLogout);
    elements.playerForm?.addEventListener('submit', handleCreatePlayer);
    
    // Room selection
    elements.btnBackPlayer?.addEventListener('click', () => {
        state.player = null;
        updatePreferencesMenuVisibility();
        showStep('player');
    });
    elements.btnCreateRoom?.addEventListener('click', handleCreateRoomClick);
    elements.joinForm?.addEventListener('submit', handleJoinRoom);
    elements.invitationForm?.addEventListener('submit', handleAcceptInvitation);
    elements.roomCodeInput?.addEventListener('input', (e) => formatRoomCode(e.target));
    
    // Room creation
    elements.createRoomForm?.addEventListener('submit', handleCreateRoom);
    elements.btnBackRoom?.addEventListener('click', () => showStep('room'));
    
    // Role selection
    elements.roleCards?.forEach(card => {
        card.addEventListener('click', handleRoleSelect);
    });
    elements.btnBackRole?.addEventListener('click', handleBackFromRole);
    
    // Lobby
    elements.btnShareCode?.addEventListener('click', copyRoomCode);
    elements.btnLeaveRoom?.addEventListener('click', handleLeaveRoom);
    elements.btnCreateInvite?.addEventListener('click', handleCreateInvitation);
    elements.btnCopyInvite?.addEventListener('click', copyInvitation);
    elements.btnCloseRoom?.addEventListener('click', handleCloseRoom);
    elements.btnDismissNew?.addEventListener('click', dismissNewActivities);
    elements.btnChooseForMe?.addEventListener('click', handleChooseForMe);
    elements.diceSwitchBox?.addEventListener('change', handleDiceSwitch);
    
    // Activity Detail
    elements.btnStartActivity?.addEventListener('click', handleStartActivity);
    elements.btnGoBack?.addEventListener('click', handleGoBack);
    elements.btnCompleteActivity?.addEventListener('click', handleCompleteActivity);
    elements.btnCancelActivity?.addEventListener('click', handleCancelActivity);
    elements.btnBackToLobby?.addEventListener('click', handleBackToLobby);
    elements.btnNotWanted?.addEventListener('click', handleNotWanted);
    
    // Rating stars
    elements.ratingStars?.querySelectorAll('.rating-star').forEach(star => {
        star.addEventListener('click', () => {
            const rating = parseInt(star.dataset.rating);
            if (rating >= 1 && rating <= 5) {
                handleRateActivity(rating);
            }
        });
        
        // Hover effect
        star.addEventListener('mouseenter', () => {
            const rating = parseInt(star.dataset.rating);
            const stars = elements.ratingStars.querySelectorAll('.rating-star');
            stars.forEach((s, index) => {
                s.classList.toggle('rating-star--hover', index < rating);
            });
        });
        
        star.addEventListener('mouseleave', () => {
            const stars = elements.ratingStars.querySelectorAll('.rating-star');
            stars.forEach(s => s.classList.remove('rating-star--hover'));
        });
    });
    
    // Hamburger Menu
    elements.menuToggle?.addEventListener('click', toggleMenu);
    elements.menuPreferences?.addEventListener('click', () => {
        closeMenu();
        openPreferencesModal();
    });
    elements.menuReloadRoom?.addEventListener('click', () => {
        closeMenu();
        handleReloadRoom();
    });
    elements.menuShareRoom?.addEventListener('click', () => {
        closeMenu();
        openQrModal();
    });
    elements.menuLogout?.addEventListener('click', () => {
        closeMenu();
        handleLogout();
    });
    elements.themeToggle?.addEventListener('change', toggleTheme);
    
    // QR Modal
    elements.qrModalClose?.addEventListener('click', closeQrModal);
    elements.qrCopyUrl?.addEventListener('click', copyRoomUrl);
    elements.qrModal?.addEventListener('click', (e) => {
        // Close when clicking the overlay background (not the modal content)
        if (e.target === elements.qrModal) {
            closeQrModal();
        }
    });
    
    // Preferences Modal
    elements.preferencesClose?.addEventListener('click', closePreferencesModal);
    elements.preferencesDone?.addEventListener('click', closePreferencesModal);
    elements.preferencesSelectAll?.addEventListener('click', selectAllCategories);
    elements.preferencesSelectNone?.addEventListener('click', selectNoCategories);
    elements.preferencesModal?.addEventListener('click', (e) => {
        // Close when clicking outside the modal
        if (e.target === elements.preferencesModal) {
            closePreferencesModal();
        }
    });
    
    // Close menu when clicking outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.hamburger-menu')) {
            closeMenu();
        }
    });
    
    // Initialize theme from localStorage
    initTheme();
}

// =============================================================================
// Hamburger Menu & Theme
// =============================================================================

function toggleMenu() {
    elements.menuDropdown?.classList.toggle('hidden');
}

function closeMenu() {
    elements.menuDropdown?.classList.add('hidden');
}

function toggleTheme() {
    const isDark = !elements.themeToggle?.checked;
    document.body.classList.toggle('light-mode', !isDark);
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
}

function initTheme() {
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const isLight = (savedTheme || defaultTheme || (prefersDark ? 'dark' : 'light')) === 'light';
    
    document.body.classList.toggle('light-mode', isLight);
    if (elements.themeToggle) {
        elements.themeToggle.checked = !isLight; // Checkbox checked = dark mode
    }
}

// =============================================================================
// Preferences Modal
// =============================================================================

// Track if we're editing user or player preferences
let preferencesMode = 'user'; // 'user' or 'player'

/**
 * Update the visibility of the preferences menu item based on login state.
 */
function updatePreferencesMenuVisibility() {
    if (!elements.menuPreferences) return;
    
    // Show preferences menu if user is logged in
    if (state.user) {
        elements.menuPreferences.classList.remove('hidden');
        
        // Update the label based on whether we have an active player
        if (state.player) {
            elements.menuPreferences.textContent = `⚙️ Preferences for ${state.player.username}`;
        } else {
            elements.menuPreferences.textContent = '⚙️ Activity Preferences';
        }
    } else {
        elements.menuPreferences.classList.add('hidden');
    }
}

/**
 * Update the visibility of the share room menu item based on room state.
 */
function updateShareRoomMenuVisibility() {
    if (!elements.menuShareRoom) return;
    
    // Show share room button only if player is in a room
    if (state.currentRoom && state.player) {
        elements.menuShareRoom.classList.remove('hidden');
    } else {
        elements.menuShareRoom.classList.add('hidden');
    }
}

// =============================================================================
// QR CODE MODAL
// =============================================================================

/**
 * Generate QR code URL for room sharing.
 */
function getRoomShareUrl() {
    if (!state.currentRoom) return null;
    const baseUrl = window.location.origin;
    // Use room code for sharing (more user-friendly than ID)
    return `${baseUrl}/?join=${state.currentRoom.code || state.currentRoom.id}`;
}

/**
 * Open the QR code modal for room sharing.
 */
function openQrModal() {
    if (!elements.qrModal || !state.currentRoom) return;
    
    const shareUrl = getRoomShareUrl();
    if (!shareUrl) return;
    
    // Display room info
    if (elements.qrRoomId) {
        elements.qrRoomId.textContent = `Room: ${state.currentRoom.name || state.currentRoom.code || state.currentRoom.id}`;
    }
    if (elements.qrRoomUrl) {
        elements.qrRoomUrl.value = shareUrl;
    }
    
    // Generate QR code using qrcodejs library
    if (elements.qrCodeContainer && window.QRCode) {
        elements.qrCodeContainer.innerHTML = '';
        try {
            new window.QRCode(elements.qrCodeContainer, {
                text: shareUrl,
                width: 200,
                height: 200,
                colorDark: '#000000',
                colorLight: '#ffffff',
                correctLevel: window.QRCode.CorrectLevel.M
            });
        } catch (err) {
            console.error('[QR] Error generating QR code:', err);
            elements.qrCodeContainer.innerHTML = '<p class="error">Failed to generate QR code</p>';
        }
    }
    
    elements.qrModal.classList.remove('hidden');
}

/**
 * Close the QR code modal.
 */
function closeQrModal() {
    if (elements.qrModal) {
        elements.qrModal.classList.add('hidden');
    }
}

/**
 * Copy room URL to clipboard.
 */
async function copyRoomUrl() {
    const url = elements.qrRoomUrl?.value;
    if (!url) return;
    
    try {
        await navigator.clipboard.writeText(url);
        if (elements.qrCopyUrl) {
            const originalText = elements.qrCopyUrl.textContent;
            elements.qrCopyUrl.textContent = '✅ Copied!';
            setTimeout(() => {
                elements.qrCopyUrl.textContent = originalText;
            }, 2000);
        }
    } catch (err) {
        console.error('[QR] Failed to copy URL:', err);
    }
}

// =============================================================================
// PREFERENCES MODAL
// =============================================================================

/**
 * Open the preferences modal.
 */
async function openPreferencesModal() {
    if (!elements.preferencesModal) return;
    
    // Determine mode: player preferences if player is active, otherwise user
    preferencesMode = state.player ? 'player' : 'user';
    
    // Update title
    if (elements.preferencesTitle) {
        if (preferencesMode === 'player') {
            elements.preferencesTitle.textContent = `Activity Preferences for ${state.player.username}`;
        } else {
            elements.preferencesTitle.textContent = 'Activity Preferences';
        }
    }
    
    // If user mode and no preferences exist, initialize with defaults
    if (preferencesMode === 'user') {
        const userPrefs = client.getUserCategoryPreferences(state.user?.id || 0);
        if (userPrefs.length === 0) {
            console.log('[Preferences] Initializing user preferences with defaults...');
            try {
                await client.initUserPreferences();
                // Small delay for subscription to update
                await new Promise(resolve => setTimeout(resolve, 300));
            } catch (error) {
                console.error('[Preferences] Failed to initialize:', error);
            }
        }
    }
    
    // Populate the categories
    await renderPreferencesCategories();
    
    // Show the modal
    elements.preferencesModal.classList.remove('hidden');
}

/**
 * Close the preferences modal.
 */
function closePreferencesModal() {
    if (!elements.preferencesModal) return;
    elements.preferencesModal.classList.add('hidden');
}

/**
 * Render the category checkboxes in the preferences modal.
 */
async function renderPreferencesCategories() {
    if (!elements.preferencesCategories) return;
    
    const categories = await client.getAllCategories();
    const selectedIds = getSelectedCategoryIds();
    const defaultIds = client.getDefaultCategoryIds();
    
    // If no selections exist, use defaults for display
    const effectiveSelection = selectedIds.length > 0 ? selectedIds : defaultIds;
    
    elements.preferencesCategories.innerHTML = categories.map(cat => {
        const isSelected = effectiveSelection.includes(cat.id);
        
        return `
            <label class="category-checkbox ${cat.adult ? 'category-checkbox--adult' : ''} ${isSelected ? 'category-checkbox--selected' : ''}"
                   data-category-id="${cat.id}">
                <input type="checkbox" ${isSelected ? 'checked' : ''}>
                <span class="category-checkbox__label">${escapeHtml(cat.name)}</span>
                ${cat.adult ? '<span class="category-checkbox__id">18+</span>' : ''}
            </label>
        `;
    }).join('');
    
    // Add event listeners to checkboxes
    elements.preferencesCategories.querySelectorAll('input[type="checkbox"]').forEach(checkbox => {
        checkbox.addEventListener('change', handleCategoryToggle);
    });
}

/**
 * Get the currently selected category IDs based on mode.
 */
function getSelectedCategoryIds() {
    if (preferencesMode === 'player' && state.player) {
        return client.getPlayerCategoryPreferences(state.player.id);
    } else if (state.user) {
        return client.getUserCategoryPreferences(state.user.id);
    }
    return [];
}

/**
 * Handle toggling a category checkbox.
 */
async function handleCategoryToggle(e) {
    const checkbox = e.target;
    const label = checkbox.closest('.category-checkbox');
    const categoryId = parseInt(label.dataset.categoryId);
    const isChecked = checkbox.checked;
    
    // Update visual state immediately
    label.classList.toggle('category-checkbox--selected', isChecked);
    
    try {
        if (preferencesMode === 'player' && state.player) {
            if (isChecked) {
                await client.addPlayerCategoryPreference(state.player.id, categoryId);
            } else {
                await client.removePlayerCategoryPreference(state.player.id, categoryId);
            }
        } else {
            if (isChecked) {
                await client.addUserCategoryPreference(categoryId);
            } else {
                await client.removeUserCategoryPreference(categoryId);
            }
        }
        console.log(`[Preferences] ${isChecked ? 'Added' : 'Removed'} category ${categoryId}`);
    } catch (error) {
        console.error('[Preferences] Failed to update:', error);
        // Revert visual state on error
        checkbox.checked = !isChecked;
        label.classList.toggle('category-checkbox--selected', !isChecked);
    }
}

/**
 * Select all categories.
 */
async function selectAllCategories() {
    const categories = await client.getAllCategories();
    const categoryIds = categories.map(c => c.id);
    
    try {
        if (preferencesMode === 'player' && state.player) {
            await client.setPlayerCategoryPreferences(state.player.id, categoryIds);
        } else {
            await client.setUserCategoryPreferences(categoryIds);
        }
        // Delay then refresh
        await new Promise(resolve => setTimeout(resolve, 200));
        await renderPreferencesCategories();
    } catch (error) {
        console.error('[Preferences] Failed to select all:', error);
    }
}

/**
 * Select no categories (clear all).
 */
async function selectNoCategories() {
    try {
        if (preferencesMode === 'player' && state.player) {
            await client.setPlayerCategoryPreferences(state.player.id, []);
        } else {
            await client.setUserCategoryPreferences([]);
        }
        // Delay then refresh
        await new Promise(resolve => setTimeout(resolve, 200));
        await renderPreferencesCategories();
    } catch (error) {
        console.error('[Preferences] Failed to clear:', error);
    }
}

// Start the app
document.addEventListener('DOMContentLoaded', init);
