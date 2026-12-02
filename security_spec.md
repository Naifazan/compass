# Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`private`, `savedNotes`, `chatThreads`, `messages`) must carry `uid == request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. Users cannot assign themselves elevated roles (`Owner`) or overwrite immutable `uid` / `createdAt` fields after creation.
3. PII (`email`, `photoURL`) is isolated in `/users/{userId}/private/{docId}` and readable/writable strictly by the owner or verified admin.
4. `GrantNote.tags` is strictly bounded (`tags.size() <= 10`) and string lengths are bounded (`maxLength` enforced on every string field).
5. Archived `GrantNote` (`status == 'Archived'`) is terminal and cannot be modified unless by an admin.
6. Every `create` and `update` enforces `createdAt == request.time` / `updatedAt == request.time` using server timestamps (`serverTimestamp()`).

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read/write to `/users/u1/savedNotes/n1` -> PERMISSION_DENIED
2. Unverified email (`email_verified: false`) writing `/users/u1` -> PERMISSION_DENIED
3. Identity spoofing: user `u2` creating `/users/u1/savedNotes/n1` with `uid: "u1"` -> PERMISSION_DENIED
4. Privilege escalation: user `u1` creating `/users/u1` with `role: "Owner"` -> PERMISSION_DENIED
5. Shadow field injection: creating `/users/u1/savedNotes/n1` with extra field `isVerified: true` -> PERMISSION_DENIED
6. Resource poisoning: document ID > 128 chars or containing `$` / spaces -> PERMISSION_DENIED
7. Oversized `note` string (> 4000 chars) -> PERMISSION_DENIED
8. Unbounded `tags` array (`tags.size() > 10`) -> PERMISSION_DENIED
9. Timestamp spoofing: `createdAt` set to client date instead of `request.time` -> PERMISSION_DENIED
10. Cross-user PII snooping: user `u2` reading `/users/u1/private/profile` -> PERMISSION_DENIED
11. Mutating immutable `uid` or `createdAt` on `update` -> PERMISSION_DENIED
12. Terminal state bypass: updating an `Archived` note without admin privileges -> PERMISSION_DENIED
