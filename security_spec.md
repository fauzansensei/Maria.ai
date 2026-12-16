# Security Specification for Maria AI Firestore Database

## 1. Data Invariants
- Users can only read and write their own profile at `/users/{userId}` where `userId == request.auth.uid`; collection-wide `list` queries on `/users` and `/users/{userId}/sync` are explicitly denied (`allow list: if false`).
- User profiles cannot self-assign administrative roles or modify immutable identity fields (`userId`, `email`, `createdAt`).
- Conversations at `/conversations/{conversationId}` belong strictly to the owner (`resource.data.userId == request.auth.uid`).
- A user can only create a conversation if `request.resource.data.userId == request.auth.uid`, valid document IDs (`isValidId`) are used, and server timestamps (`request.time`) match.
- Messages at `/conversations/{conversationId}/messages/{messageId}` enforce a strict Master Gate: the parent conversation document MUST exist and belong to `request.auth.uid` for `get`, `list`, and `update`, and MUST exist or be atomically created by `request.auth.uid` in the same `writeBatch` (`existsAfter`/`getAfter`) for `create`, preventing orphaned or hijacked subcollection access on nonexistent/foreign conversation IDs.
- Updates to conversations only allow modifying `title`, `mode`, `model`, `archived`, `archivedAt`, and `updatedAt` (`== request.time`). `userId`, `id`, and `createdAt` are immutable.
- Updates to messages only allow the owner to update `content`, `imageUri`, `videoUri`, `audioUri`, `attachments`, `groundingLinks`, `thinkingProcess`, and `editedAt` (`== request.time`) while preserving `userId`, `conversationId`, `id`, `createdAt`, and `createdAtIso`.
- Library items and archived chat snapshots at `/users/{userId}/library/{itemId}` are strictly isolated to `request.auth.uid == userId`, validated by `isValidLibraryItem`, and decoupled from `/conversations/{conversationId}`.
- Long-term user memories at `/users/{userId}/memories/{memoryId}` are strictly isolated to `request.auth.uid == userId`, validated by `isValidUserMemory` (bounding `text` <= 1,000 chars, `tags` <= 8 strings, `importance` 1..5, `reinforcementCount` 1..1000), enforce immutable `id`/`userId`/`createdAt`, and require `request.time` server timestamps.
- Cross-platform synced settings (`/users/{userId}/sync/settings`) and bounded deletion tombstones (`/users/{userId}/sync/tombstones`) are strictly restricted to `request.auth.uid == userId`, enforce strict key allowlists, immutable `id`/`userId`/`createdAt`, and server `request.time` timestamps.
- Denial of Wallet & Injection guards: String and array lengths are strictly constrained (`content` <= 50,000 chars, `imageUri` <= 5,000 chars, `videoUri` <= 5,000 chars, `previewUrl` <= 220,000 chars, `title` <= 200 chars, IDs <= 128 chars matching `^[a-zA-Z0-9_-]+$`, `attachments` <= 10, `groundingLinks` <= 20).

## 2. Dirty Dozen Security Payloads
1. **Unauthenticated Read User Profile**: Attempting `GET /users/victim123` with `request.auth == null` -> PERMISSION_DENIED
2. **Foreign Profile Read**: User `attacker` attempting `GET /users/victim123` -> PERMISSION_DENIED
3. **Foreign Profile Write**: User `attacker` attempting `SET /users/victim123` -> PERMISSION_DENIED
4. **Self-Escalation & Email Tamper Attack**: User attempting `SET` or `UPDATE /users/attacker` with `{"role": "admin"}` or modified `email` -> PERMISSION_DENIED
5. **ID Poisoning in Conversation Path**: User attempting `GET /conversations/<1.5kb_junk_string>` -> PERMISSION_DENIED
6. **Foreign Conversation Read**: User `attacker` attempting `GET /conversations/conv_victim` where `userId != attacker` -> PERMISSION_DENIED
7. **Identity Spoofing on Conversation Create**: User `attacker` creating conversation with `userId: "victim123"` -> PERMISSION_DENIED
8. **Shadow Field Injection**: User updating conversation with extra field `{"isAdmin": true}` -> PERMISSION_DENIED
9. **Orphan / Missing-Parent Message Bypass**: User `attacker` attempting `LIST` or `CREATE /conversations/nonexistent_or_victim_conv/messages/msg1` -> PERMISSION_DENIED
10. **Oversized Payload & Timestamp Forgery Attack**: User attempting `CREATE` message with >50KB string or forged past `createdAt` timestamp -> PERMISSION_DENIED
11. **Immutability Bypass**: User attempting to change `userId` or `createdAt` on existing conversation or message -> PERMISSION_DENIED
12. **Blanket Query Scraping**: User querying `/conversations` without filtering by `userId == request.auth.uid` -> PERMISSION_DENIED
