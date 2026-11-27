# Security Specification — Altar Platform

## Data Invariants
1. **No PII in Public Documents**: User emails are isolated inside `/users/{userId}/private/info` and readable/writable exclusively by `request.auth.uid == userId`. Public profiles in `/users/{userId}` never contain `email` or `phone`.
2. **Identity Integrity**: Every user-owned document (`UserProfile`, `Church`, `ChurchVideo`, `VideoComment`, `VideoReaction`, `ChurchFollow`, `LiveStream`, `LiveMessage`) enforces `authorId == request.auth.uid` (or `ownerId` / `hostId` / `followerId` / `senderId` / `userId`) on creation and prevents changing ownership on update.
3. **Referential Integrity**: Comments, likes, and saves verify the parent `/videos/{videoId}` exists (`exists()`). Follows verify `/churches/{churchId}` exists. Live messages verify `/liveStreams/{streamId}` exists.
4. **Atomic Like/Save Sync**: Video `likesCount` and `savesCount` transitions are verified with `existsAfter()` against `/videos/{videoId}/likes/{uid}` and `/videos/{videoId}/saves/{uid}` alongside `+/- 1` bounds.
5. **Terminal State Locking**: Once a `LiveStream` transitions to `status == 'ended'`, no further updates are permitted.
6. **Temporal Integrity & Path Hardening**: All `createdAt`, `startedAt`, and `updatedAt` timestamps require `request.time`. All path IDs match `^[a-zA-Z0-9_\-]+$` with length <= 128.

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Ghost Field Shadow Write on UserProfile**: `{ uid, displayName: "Pastor", isAdmin: true, ... }` -> Rejected by `keys().hasOnly(...)`.
2. **Identity Spoofing on Church**: `{ id: "c1", ownerId: "other_uid", ... }` -> Rejected by `incoming().ownerId == request.auth.uid`.
3. **Unverified Email Write**: Creating a video with `request.auth.token.email_verified == false` -> Rejected by `isVerified()`.
4. **PII Snooping**: User B attempting `get` on `/users/userA/private/info` -> Rejected by `userId == request.auth.uid`.
5. **1MB String Poisoning on Path ID**: Creating `/videos/${'a'.repeat(500)}` -> Rejected by `isValidId()`.
6. **Orphaned Video Comment**: Creating comment under `/videos/nonexistent_vid/comments/c1` -> Rejected by `exists(...)`.
7. **Post-Ended Live Mutation**: Host attempting to update `title` on a `LiveStream` whose `existing().status == 'ended'` -> Rejected by terminal lock.
8. **Fake Timestamp Injection**: Creating a video with backdated `createdAt` (`!= request.time`) -> Rejected by temporal integrity.
9. **Counter Inflation**: Updating `videos/{id}` with `likesCount: 999999` -> Rejected by `likesCount == existing().likesCount + 1`.
10. **Desynchronized Like Increment**: Incrementing `videos/{id}.likesCount` without creating `/videos/{id}/likes/{uid}` in the same batch -> Rejected by `existsAfter(...)`.
11. **Unbounded Chapters Array**: Creating a `ChurchVideo` with 25 chapters -> Rejected by `chapters.size() <= 20`.
12. **Follow List Scraping**: Querying `/follows` as User B without filtering `followerId == userB` -> Rejected by `allow list: if isSignedIn() && resource.data.followerId == request.auth.uid`.
