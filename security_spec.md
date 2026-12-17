# CapKid Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Baseline**: Every path not explicitly matched under `/databases/{database}/documents` is denied for both reads and writes.
2. **Owner-Isolated User Profiles (`/users/{userId}`)**: Only an authenticated, email-verified user (`request.auth.uid == userId && request.auth.token.email_verified == true`) can create, update, or delete their own user profile. Directory listing (`list`) is disabled to prevent user enumeration.
3. **Anti-Hijack Family Workspace Claiming (`/families/{familyId}`)**: Personal family identifiers (`famille-<12 chars>`) may only be claimed by the user whose UID starts with that exact 12-character prefix. Reserved/weak family identifiers (`famille-capkid-demo`, `admin`, `test`, `demo`, `default`, `public`, `root`, `system`) and identifiers shorter than 8 characters are rejected.
4. **Master Gate Membership Sync**: All subcollections (`/families/{familyId}/events`, `/routines`, `/inbox`) enforce `isFamilyAuthorized(familyId)` on `get`, `list`, `create`, `update`, and `delete`, ensuring membership revocation on the parent `/families/{familyId}` document immediately cuts off subcollection reads and queries.
5. **Immutable Ownership & Bounded Arrays**: `ownerUid`, `uid`, `id`, and `familyId` are immutable on updates. `authorizedUids` is strictly bounded to `[1..4]` validated string IDs and only modifiable by `existing().ownerUid`.
6. **Strict Field & MIME Allowlisting**: Every `create` enforces `hasAll` + `hasOnly` (blocking shadow/ghost fields), every `update` enforces `affectedKeys().hasOnly(...)` wrapped by `isValid[Entity]()`, and `inbox.mimeType` only permits safe raster images (`image/png`, `image/jpeg`, `image/webp`, `image/gif`) or `application/pdf`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Admin/User Bypass**: `{ uid: "user1", role: "maman", provider: "google.com", displayName: "Eve", email: "eve@example.com", familyId: "famille-user1xxxx", linkedAt: "2026-12-01T00:00:00Z" }` with `email_verified: false` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on User Profile**: Valid `UserAccount` plus `{ isAdmin: true }` -> `PERMISSION_DENIED`.
3. **Cross-UID User Profile Impersonation**: `PUT /users/victimUid` with `{ uid: "attackerUid", ... }` -> `PERMISSION_DENIED`.
4. **Personal Family ID Pre-Claim Hijack**: `POST /families/famille-victim123456` by `attackerUid` -> `PERMISSION_DENIED`.
5. **Demo / Reserved Family ID Creation**: `POST /families/famille-capkid-demo` or `/families/admin` -> `PERMISSION_DENIED`.
6. **Unbounded Array / Resource Exhaustion on `authorizedUids`**: `authorizedUids: ["u1", "u2", "u3", "u4", "u5"]` -> `PERMISSION_DENIED`.
7. **Co-Parent Ownership Hijack Update**: Co-parent attempts `PATCH /families/{familyId}` changing `ownerUid` or `authorizedUids` -> `PERMISSION_DENIED`.
8. **Orphan / Uninvited Subcollection Write**: User not in parent `/families/{familyId}.authorizedUids` attempts `POST /families/{familyId}/events/{eventId}` -> `PERMISSION_DENIED`.
9. **List Query After Membership Revocation**: Removed parent runs `list` on `/families/{familyId}/events` or `/inbox` where an older document still holds their UID in `resource.data.authorizedUids` -> `PERMISSION_DENIED` (blocked by `isFamilyAuthorized(familyId)`).
10. **Active Content MIME Poisoning in Inbox**: `POST /families/{familyId}/inbox/{itemId}` with `{ ..., mimeType: "image/svg+xml" }` or `"text/html"` -> `PERMISSION_DENIED`.
11. **Oversized ID / String Poisoning**: `{ id: "x".repeat(250), ... }` or path `{eventId}` > 128 chars or containing `../` -> `PERMISSION_DENIED`.
12. **User Directory Enumeration**: `list` on `/users` by an authenticated parent -> `PERMISSION_DENIED`.

## 3. Verification
All 12 payloads and structural invariants are verified in `/firestore.rules.test.ts`.
