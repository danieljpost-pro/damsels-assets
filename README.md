# Damsels - Frontend Assets

A single-page web application serving the **Damsels** real-time multiplayer game UI, built with [Zola](https://www.getzola.org/) (Rust-based static site generator) and vanilla JavaScript.

## Two Sites

These files make two sites: Damsels and Chores. What differs is in their Zola
configuration: the title, the words on the page, the roles, the database and the
stylesheet.

| | Damsels | Chores |
|---|---|---|
| Configuration | `config.toml` | `config.chores.toml` |
| Stylesheet | `sass/main.scss` | `sass/chores.scss`, which began as a copy and is changed on its own |
| Development | `zola serve` | `zola --config config.chores.toml serve --port 1112` |
| Build | `zola build` | `zola --config config.chores.toml build` |

What only parents and children see (the timer, the dice switch, "I'm done!") is in the
shared template and stays hidden in rooms without a parent.

## UI Flow Overview

The application guides users through a multi-step authentication and room-joining flow:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              USER JOURNEY                                   │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌───────────┐ │
│  │   Step 1    │────▶│   Step 2    │────▶│   Step 3    │────▶│  Step 4   │ │
│  │   LOGIN     │     │   PLAYER    │     │    ROOM     │     │   ROLE    │ │
│  │             │     │  SELECTION  │     │  SELECTION  │     │ SELECTION │ │
│  └─────────────┘     └─────────────┘     └─────────────┘     └─────────────┘
│        │                   │                   │                    │       │
│        ▼                   ▼                   ▼                    ▼       │
│  • Login/Register    • View players      • Create Room       • Choose role │
│  • Password auth     • Create new        • Join by Code      • Top/Bottom  │
│                      • Select player     • Accept Invite     • Observer    │
│                                                               • Photographer│
│                                                                             │
│                              ┌─────────────────────────────────┐           │
│                              │           Step 5                │           │
│                              │        ROOM LOBBY               │           │
│                              │                                 │           │
│                              │  • See room members             │           │
│                              │  • View available activities    │           │
│                              │  • "Choose For Me" (dice roll)  │           │
│                              │  • Owner controls (invitations) │           │
│                              │  • Leave room / Logout          │           │
│                              └────────────────┬────────────────┘           │
│                                               │                             │
│                                               ▼                             │
│                              ┌─────────────────────────────────┐           │
│                              │           Step 6                │           │
│                              │     ACTIVITY DETAIL VIEW        │           │
│                              │                                 │           │
│                              │  • Full activity description    │           │
│                              │  • Video embed (YouTube/Vimeo)  │           │
│                              │  • Instructions panel           │           │
│                              │  • "Do This Activity" / "Back"  │           │
│                              │  • Participant list (in progress)│          │
│                              │  • Completion & rating UI       │           │
│                              └─────────────────────────────────┘           │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                      HAMBURGER MENU                                  │   │
│  │  ⚙️ Activity Preferences  (opens modal)                             │   │
│  │  🔄 Reload Room                                                      │   │
│  │  🚪 Log Out                                                          │   │
│  │  🌙 Dark Mode Toggle                                                 │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                    PREFERENCES MODAL                                 │   │
│  │  ─────────────────────────────────────────────────────────────────  │   │
│  │  Displays all activity categories with checkboxes                   │   │
│  │  • Categories with ID ≥ 100 highlighted (adult content)            │   │
│  │  • Auto-saves on checkbox change                                    │   │
│  │  • "Select All" / "Select None" buttons                            │   │
│  │  • User preferences when logged in as user                          │   │
│  │  • Player preferences when logged in as player                      │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Step-by-Step UI Flow

#### Step 1: Login/Register (`#step-login`)
- User enters username and password
- **Login**: Authenticates existing user account
- **Register**: Creates new user account with password
- Identity token stored in localStorage for session persistence
- A refresh keeps people signed in and continues as the same player. In a new tab
  the password is needed again, as others may use the same device

#### Step 2: Player Selection (`#step-player`)
- Displays all player identities belonging to the authenticated user
- A single user can have multiple player personas
- Each player has their own XP and activity progress
- Users can create new player identities

#### Step 3: Room Selection (`#step-room`)
- **Your Rooms**: Up to five open rooms this user has been in, with the number of
  people there now. Rooms with people come first, then the latest visited. One tap
  goes back in with the last role, or "Other role" leads to the choice
- **Create Room**: Opens room creation form with optional name
- **Join Room**: Enter a 5-character room code (e.g., `ABCD1`)
- **Accept Invitation**: Use an invitation token from a room owner

#### Step 4: Role Selection (`#step-role`)
- Choose a role for the session:
  - **👑 Top** - Lead the encounter
  - **🌹 Bottom** - Surrender control
  - **👁 Observer** - Watch in silence
  - **📸 Photographer** - Document the moment
  - **⚙️ Admin** (DEV only) - Manage activities

#### Step 5: Room Lobby (`#step-lobby`)
- Displays room name and shareable code
- Shows all current room members with their roles
- **Room Available Activities**: Shows the **intersection** of activities available to ALL room members
  - Only activities unlocked by ALL members are shown
  - Only categories in ALL members' preferences are included
  - Activities marked "not wanted" by ANY member are excluded
  - Updates automatically when members join/leave or change preferences
- **"Choose For Me" Button**: Random weighted activity selection (dice roll animation)
- **Owner Controls**: Create invitations, close room
- **Leaving**: Closing or reloading the page, or losing the connection, gives up your
  seat. "Your Rooms" leads back in
- **New Activities Toast**: Notifies when new activities are unlocked

#### Hamburger Menu
Available in the top-right corner on all screens:
- **Activity Preferences**: Opens modal to select which activity categories to show
  - When logged in as User: "Activity Preferences" (edits User preferences)
  - When logged in as Player: "Preferences for {Player Name}" (edits Player preferences)
- **Reload Room**: Refresh room member list
- **Log Out**: Clear session and return to login
- **Dark Mode Toggle**: Switch between dark and light themes

#### Preferences Modal
- Displays all activity categories as checkboxes
- Categories with ID ≥ 100 are highlighted (adult-oriented content)
- Changes auto-save immediately when clicking checkboxes
- **Select All / Select None** buttons for quick selection
- User preferences act as templates for new Players
- Player preferences filter which activities are available in rooms

#### Step 6: Activity Detail View (`#step-activity`)
- **Full Activity Display**: Title, category, kind (Skill/Activity), description
- **Video Embedding**: Supports YouTube, Vimeo, and direct video URLs
- **Instructions Panel**: Step-by-step activity instructions
- **XP Reward Display**: Shows potential XP earned
- **Viewing State Actions**:
  - ✨ **Do This Activity**: Start the activity for all room members
  - ← **Go Back**: Return to lobby (cancels the viewing state)
  - 🚫 **Don't show me this activity again**: Mark as not wanted (hides from all rooms)
- **In Progress State**:
  - Shows all participants with their roles
  - ✅ **Completed This Activity**: Awards XP to participants still in the room
  - ✕ **Cancel**: Cancels without saving any record
- **Completion State**:
  - Celebration animation and XP earned display
  - ⭐ **Rating Stars**: 1-5 star rating (influences future "Choose For Me" selections)
  - ← **Back to {room name}**: Returns to activity list

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Browser                                  │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────────┐    ┌──────────────────────────────────────┐  │
│  │   index.html │    │              app.js                  │  │
│  │  (Tera/Zola) │    │   • State management                 │  │
│  │              │───▶│   • UI step transitions              │  │
│  │  Steps 1-5   │    │   • Event handlers                   │  │
│  │  forms/cards │    │   • SpacetimeDBClient wrapper        │  │
│  └──────────────┘    └──────────────────────────────────────┘  │
│                                    │                            │
│                                    ▼                            │
│                      ┌──────────────────────────────────────┐  │
│                      │      spacetimedb-client.js           │  │
│                      │                                      │  │
│                      │  • WebSocket connection (real-time)  │  │
│                      │  • HTTP reducer calls                │  │
│                      │  • Client-side cache (Map objects)   │  │
│                      │  • View subscriptions                │  │
│                      └──────────────────────────────────────┘  │
│                                    │                            │
│                          ┌─────────┴─────────┐                 │
│                          │                   │                  │
│                     WebSocket           HTTP REST              │
│                    (subscribe)        (call reducers)          │
│                          │                   │                  │
└──────────────────────────┼───────────────────┼──────────────────┘
                           │                   │
                           ▼                   ▼
                    ┌─────────────────────────────────┐
                    │       Pingora Proxy (:8088)     │
                    │   /v1/* → SpacetimeDB           │
                    │   /*    → Zola (static)         │
                    └─────────────────────────────────┘
```

## File Structure

```
damsels-assets/
├── config.toml              # Damsels: words, roles, stylesheet
├── config.chores.toml       # Chores: the same
├── content/
│   ├── _index.md            # Homepage
│   └── admin.md             # Admin page
├── templates/
│   ├── base.html            # Base layout (fonts, CSS)
│   ├── index.html           # Main SPA template with all steps
│   └── admin.html           # Admin page
├── sass/
│   ├── _variables.scss      # Shared colours, fonts and sizes
│   ├── main.scss            # The game (dark/light themes)
│   ├── _chores-variables.scss # Colours, fonts and sizes of Chores
│   ├── chores.scss          # The Chores site
│   └── admin.scss           # The admin page
├── static/
│   ├── favicon.ico
│   └── js/
│       ├── app.js               # Main application logic
│       ├── spacetimedb-client.js # SpacetimeDB WebSocket/HTTP client
│       ├── done.js              # "I'm done!" and the parent's notice
│       ├── rooms.js             # "Your Rooms", the way back into a room
│       ├── timer.js             # The room's countdown
│       ├── video.js             # Turns a video link into a player
│       └── admin/               # Admin page, one file per section
└── build/                   # Generated output (gitignored)
```

## Key Components

### `app.js` - Main Application

Manages the entire UI flow with:
- **State Object**: Tracks current user, player, room, role, and UI step
- **DOM Element References**: Cached for performance
- **Step Navigation**: `showStep(stepName)` transitions between UI states
- **Event Handlers**: Form submissions, button clicks, role selection
- **Real-time Updates**: Callbacks for room member changes, activity unlocks

### `spacetimedb-client.js` - SpacetimeDB Client

Handles all backend communication:
- **WebSocket Connection**: Starts a session, then subscribes to per-user views for real-time updates
- **HTTP Reducer Calls**: Invokes backend functions (login, create_room, etc.)
- **Client Cache**: Maps for `user`, `player`, `room`, `room_member`, `activity`, `room_activity`, `activity_participant`, etc.
- **Identity Management**: Stores/retrieves identity token from localStorage

#### Room Activity Methods
```javascript
// Select a specific activity to view
await client.selectRoomActivity(playerId, roomId, activityId);

// Random weighted selection (based on ratings)
await client.randomRoomActivity(playerId, roomId);

// Start the currently viewed activity
await client.startRoomActivity(playerId, roomId);

// Complete and award XP to all participants
await client.completeRoomActivity(playerId, roomId);

// Cancel without saving any record
await client.cancelRoomActivity(playerId, roomId);

// Rate a completed activity (1-5 stars)
await client.rateActivity(playerId, activityId, rating);

// Mark activity as "not wanted"
await client.markActivityNotWanted(playerId, activityId);

// Remove from not-wanted list
await client.unmarkActivityNotWanted(playerId, activityId);

// Get all not-wanted activities for a player
const notWanted = client.getNotWantedActivities(playerId);

// Get activities available to ALL room members (intersection)
const roomActivities = client.getRoomAvailableActivities(roomId);
```

#### Room Available Activities Callback
```javascript
// Called when room membership, preferences, or unlocked activities change
client.onRoomAvailableActivitiesUpdate = (roomId, activities) => {
    console.log(`Room ${roomId} has ${activities.length} available activities`);
    // activities = intersection of all members' unlocked activities
    // filtered by category preferences and "not wanted" lists
};
```

#### Category Preference Methods
```javascript
// Initialize user preferences with defaults (categories ID < 100)
await client.initUserPreferences();

// Add/remove user category preference
await client.addUserCategoryPreference(categoryId);
await client.removeUserCategoryPreference(categoryId);

// Bulk set all user preferences
await client.setUserCategoryPreferences([1, 2, 5, 11, 12]);

// Add/remove player category preference
await client.addPlayerCategoryPreference(playerId, categoryId);
await client.removePlayerCategoryPreference(playerId, categoryId);

// Bulk set all player preferences
await client.setPlayerCategoryPreferences(playerId, [1, 2, 5]);

// Get all categories sorted by display order
const categories = client.getAllCategories();

// Get user/player selected category IDs
const userPrefs = client.getUserCategoryPreferences(userId);
const playerPrefs = client.getPlayerCategoryPreferences(playerId);

// Get default category IDs (ID < 100)
const defaults = client.getDefaultCategoryIds();
```

### Theming

- **Dark Mode** (default): Deep blacks with golden accents
- **Light Mode**: Toggle via hamburger menu
- **Color Palette**:
  - Background: `#0a0a0f`
  - Surface: `#12121a`
  - Accent (gold): `#c9a227`
  - Error: `#b35252`
  - Success: `#4a9e6a`

## Prerequisites

- [Zola](https://www.getzola.org/documentation/getting-started/installation/) (0.18+)

## Development

```bash
cd damsels-assets
zola serve
```

Open it through the proxy at `http://localhost:8088`. The pages need the proxy to
reach the game, so they do not work on Zola's own port. See
[damsels-pingora](../damsels-pingora/README.md#setting-up) for the other programs.

A script that other scripts import belongs in the list in `templates/base.html`,
which gives it a version in its address. Otherwise browsers and Cloudflare may
keep using an old copy for hours.

## Build

```bash
# Build to /build directory
zola build
```

## Dev Mode Features

When `dev_mode = true` in `config.toml`:
- **Debug Activities Panel**: Shows available activities in lobby

## Admin Page

`/admin/` is for users with the Admin role. Create the first one with
`damsels-admin create-admin`. Players' browsers never load its scripts or styles.

| Section | What it does |
|---------|--------------|
| Activity levels | How busy the game is and how the server copes, over the last 1 to 24 hours |
| Activities, Categories, Equipment | The catalogue, including video links (YouTube, Vimeo, or a video file) |
| Users, Rooms | Reset a password, suspend, make admin, make parent; close a room |
| Settings | How long XP lasts. Only on sites where XP expires |
| Domains | Adult mode for each domain |
| Backups | Make, download, restore, delete |
| History | Who changed what |

The page only shows and sends things. The server checks every request, and sends
admin data to admins only.

## Connection Flow

1. On page load, `init()` establishes WebSocket connection to SpacetimeDB
2. Client asks the proxy for its signed domain (`/site`), starts a session with it and subscribes to its views: its own data and that of people in its rooms
3. Identity token is retrieved from localStorage or generated fresh
4. UI updates reactively as subscription data arrives
5. User actions trigger HTTP reducer calls, which update the database
6. WebSocket pushes changes back to the clients allowed to see them

## Future Features

- [ ] Display of activities the Player marked as Not Wanted, with ability to remove items from the list
- [ ] Activity ratings display on activity cards
- [ ] Aggregate activity ratings visible to help Players choose

## Related Layers

- **[damsels-spacetimedb](../damsels-spacetimedb/)** — Rust backend (SpacetimeDB module)
- **[damsels-pingora](../damsels-pingora/)** — Reverse proxy (routes API and static assets)
