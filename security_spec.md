# Security Specification — Stride Sky

## Data Invariants
1. A `/users/{userId}` document may only be read, created, updated, or deleted by its verified owner (`request.auth.uid == userId`).
2. `uid` and `createdAt` on `/users/{userId}` are immutable after creation, and `createdAt`/`updatedAt` must equal `request.time`.
3. `currentLevel` and `highestLevel` are integers bounded strictly to `[1, 1000]`.
4. `points` is an integer bounded to `[0, 100000000]`.
5. `unlockedOutfits`, `unlockedBoards`, and `unlockedTrails` are bounded lists (`1..12` items) containing only allowlisted catalog IDs.
6. Equipped cosmetic IDs (`equippedOutfit`, `equippedBoard`, `equippedTrail`) must belong to the catalog allowlist AND be present in the corresponding unlocked list.
7. `/users/{userId}` stores zero email, phone, or address fields (PII isolated completely).
8. A `/dailyLeaderboards/{dateKey}/entries/{entryId}` document must have `dateKey` matching `^\d{4}-\d{2}-\d{2}$` and matching the path parameter, with `entryId == request.auth.uid` and `uid == request.auth.uid` for writes.
9. Updates to a Daily Leaderboard entry may only improve `score` (strictly greater, or equal score with strictly lower `timeMs`).
10. Daily Leaderboard queries (`list`) are strictly scoped by `resource.data.dateKey == dateKey` and contain no PII.

## The "Dirty Dozen" Attack Payloads
1. **Owner Spoofing on Profile Create**: `{ "uid": "victim_uid", ... }` posted to `/users/attacker_uid` → `PERMISSION_DENIED`.
2. **Shadow Field Injection on Profile Create**: Valid profile plus `{ "isAdmin": true }` → `PERMISSION_DENIED`.
3. **Cross-User Profile Read**: Authenticated user A calls `get('/users/userB')` → `PERMISSION_DENIED`.
4. **Unverified Email Write**: Auth token with `email_verified: false` attempts profile write → `PERMISSION_DENIED`.
5. **Out-of-Bounds Level**: `{ "currentLevel": 9999 }` → `PERMISSION_DENIED`.
6. **Negative Points Balance**: `{ "points": -500 }` → `PERMISSION_DENIED`.
7. **Arbitrary Cosmetic Injection**: `{ "unlockedOutfits": ["breeze", "<script>xss</script>"] }` → `PERMISSION_DENIED`.
8. **Equip Locked Item**: `{ "unlockedOutfits": ["breeze"], "equippedOutfit": "prism" }` → `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: `{ "updatedAt": "2020-01-01T00:00:00Z" }` → `PERMISSION_DENIED`.
10. **Immutable UID Mutation**: Update `/users/userA` changing `uid` to `userB` → `PERMISSION_DENIED`.
11. **Leaderboard Entry Spoofing**: User A writes to `/dailyLeaderboards/2026-12-28/entries/userB` → `PERMISSION_DENIED`.
12. **Score Downgrade Attack**: User A updates own leaderboard entry from `score: 900` down to `score: 100` → `PERMISSION_DENIED`.
