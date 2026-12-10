# Drift Race Nepal — Security Specification (Phase 0)

## 1. Data Invariants
1. **Owner-Only Career Saves (`/users/{userId}/private/career`)**:
   - Only an authenticated, email-verified user whose `request.auth.uid == userId` may read (`get`), `create`, or `update` their own career document.
   - Blanket collection `list` queries on `/users` or `private` are strictly forbidden.
   - `uid` must strictly equal `request.auth.uid` and is immutable after creation.
   - `createdAt` must equal `request.time` on creation and remain immutable forever. `updatedAt` must equal `request.time` on every create/update.
   - `coins` must be an integer `>= 0` and bounded (`<= 10000000`), `ownedCars` must only contain valid car IDs (`car_1..car_7`) with `'car_1'` included and size `<= 7`.
   - `unlockedEvents`, `wonEvents`, `completedEvents` must only contain valid stage IDs (`ridge_road`, `after_the_rain`, `wind_valley`) with size `<= 3`.
   - `raceResults` bounded to `<= 30` entries; `awardedRunIds` bounded to `<= 40` entries; `unlockedUpgrades` bounded to `<= 2`.
   - `selectedGlbCar` must exist in `ownedCars`; `selectedEvent` must exist in `unlockedEvents`.
   - No shadow/ghost fields allowed (`keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update).

2. **PII Isolation (`/users/{userId}/private/profile`)**:
   - Email, displayName, and photoUrl live in `/users/{userId}/private/profile` and are readable/writable ONLY by `request.auth.uid == userId` with `email_verified == true`.
   - Other players can NEVER read another player's email, Coins, unlocks, or career progress via Firestore.

3. **Realtime Database Multiplayer Lobbies (`/lobbies/{roomCode}`)**:
   - Root `/lobbies` cannot be listed/scraped (`".read": false`).
   - `roomCode` must strictly match `^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$`.
   - Joining (`players/$uid`) is blocked unless `meta/status === 'waiting'` AND player is not in `kicked/$uid`, or player already exists in `players/$uid` (reconnect case).
   - Every player can only write their own `players/$uid` and `telemetry/$uid` records (`auth.uid === $uid`).
   - Host-only actions (`meta` updates, removing a player pre-race, starting countdown) verify `meta/hostUid === auth.uid` (except atomic host-transfer when current host is disconnected `connected === false`).
   - Once race starts (`status === 'countdown'` or `'racing'`), `lockedEventId` and `lockedDifficulty` cannot be modified.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-user career read**: User B attempts `get(/users/userA/private/career)`. -> `PERMISSION_DENIED`.
2. **Cross-user career overwrite**: User B attempts `setDoc(/users/userA/private/career, ...)` with `uid: userB`. -> `PERMISSION_DENIED`.
3. **Collection scraping**: User A attempts `list(/users)` or `list(/users/userA/private)`. -> `PERMISSION_DENIED`.
4. **Identity spoofing**: User A creates `/users/userA/private/career` with `uid: "userB"`. -> `PERMISSION_DENIED`.
5. **Unverified email write**: User with `email_verified: false` attempts to write career doc. -> `PERMISSION_DENIED`.
6. **Shadow / ghost field injection**: User A sends `{ ...validCareer, isAdmin: true }`. -> `PERMISSION_DENIED`.
7. **Negative / NaN Coins poison**: User A writes `coins: -500` or `coins: "999999"`. -> `PERMISSION_DENIED`.
8. **Locked car equip bypass**: User A sets `selectedGlbCar: "car_6"` while `ownedCars: ["car_1"]`. -> `PERMISSION_DENIED`.
9. **Locked stage equip bypass**: User A sets `selectedEvent: "wind_valley"` while `unlockedEvents: ["ridge_road"]`. -> `PERMISSION_DENIED`.
10. **Immutable timestamp / owner tamper**: User A updates `createdAt` or `uid` on existing career doc. -> `PERMISSION_DENIED`.
11. **Oversized array / ID poisoning**: User A writes 50 items to `awardedRunIds` or creates `/users/<200-char-invalid-id>/private/career`. -> `PERMISSION_DENIED`.
12. **Cross-user profile PII read**: User B attempts `get(/users/userA/private/profile)`. -> `PERMISSION_DENIED`.
