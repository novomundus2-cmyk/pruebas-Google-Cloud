# Phase 0: Payload-First Security Specification (`VantageBrief`)

## 1. Data Invariants & Master Source of Truth

1. **Zero-Trust Default Deny**: Every path not explicitly matched (`/briefs/{briefId}`, `/notes/{noteId}`) is unconditionally denied (`allow read, write: if false;`).
2. **Strict Private Ownership & PII Isolation**: Neither `/briefs` nor `/notes` stores user emails or public profiles. Every document in `/briefs/{briefId}` and `/notes/{noteId}` belongs exclusively to a single user (`ownerId == request.auth.uid`). Both `get` and `list` queries enforce `resource.data.ownerId == request.auth.uid`, preventing cross-tenant reads or unauthorized query scraping.
3. **Verified Identity Gate**: Every write (`create`, `update`, `delete`) requires `request.auth != null && request.auth.token.email_verified == true`.
4. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) validates `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars). `list` queries omit `isValidId` on the collection wildcard.
5. **Anti-Update-Gap & Temporal Integrity**:
   - `create` enforces `hasAll` + `hasOnly` keys, `ownerId == request.auth.uid`, `createdAt == request.time`, and `updatedAt == request.time`.
   - `update` wraps all branches in `isValidBrief(incoming())` / `isValidNote(incoming())`, locks immutable fields (`ownerId`, `createdAt`), enforces `updatedAt == request.time`, and restricts mutable keys via named action branches using `incoming().diff(existing()).affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return `PERMISSION_DENIED`)

1. **Payload 1 — Identity Spoofing on Brief Create**: Authenticated user `uid_attacker` creates `/briefs/vb_01` with `"ownerId": "uid_victim"`.
2. **Payload 2 — Unverified Email Write**: Authenticated user with `email_verified: false` creates `/notes/note_01` with their own `ownerId`.
3. **Payload 3 — Shadow / Ghost Field Injection on Create**: Valid `/notes/note_01` payload plus extra `"isAdmin": true` key.
4. **Payload 4 — Shadow / Ghost Field Injection on Update**: Owner updates `/notes/note_01` adding `"isVerified": true`.
5. **Payload 5 — ID Poisoning Attack**: Create `/notes/bad$id!with/slashes_or_spaces` or a 200-char ID exceeding `128` bytes.
6. **Payload 6 — Cross-Tenant Document Get**: User `uid_attacker` executes `get` on `/briefs/vb_victim`.
7. **Payload 7 — Blanket List Scraping Attack**: User `uid_attacker` executes unfiltered `list` across `/briefs` without `where('ownerId', '==', 'uid_attacker')`.
8. **Payload 8 — Immutable `ownerId` Transfer on Update**: Owner updates `/notes/note_01` changing `ownerId` to `"uid_other"`.
9. **Payload 9 — Forged Client Timestamp (`createdAt` / `updatedAt`)**: Client sends backdated `createdAt` or `updatedAt` != `request.time`.
10. **Payload 10 — Denial-of-Wallet Oversized String**: Client sends a 50,000-character `content` string into `/notes/note_01` (exceeds `maxLength: 3000`).
11. **Payload 11 — Value / Enum Poisoning on Update**: Owner updates whitelisted key `tag` on `/notes/note_01` to `"hacked-tag"` or integer `999`.
12. **Payload 12 — Nested Map Key Smuggling in Brief `payload`**: Owner creates `/briefs/vb_02` with unauthorized keys inside `payload` map.
