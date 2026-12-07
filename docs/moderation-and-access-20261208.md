# Moderation, access and verification

## Operating model

Sign in to SNN with an existing Ready SETCO username and password. SNN has a separate host-only session on its subdomain. Account creation, account recovery, password rules and attempt limits stay with Ready SETCO. Account identity is checked through the `READY_PORTAL` service binding on private actions. Do not replace that check with browser headers or a client-supplied role.

Public templates remain previews. Their local appearance is not proof of publication. Saved draft links grant no account access. A different explicitly authorised moderator approves each submitted revision, including when the author is the webmaster. Moderators see submitted snapshots and the previous approved version, not later unsubmitted edits. Hosts see only their allocated screens and may pause/resume them without editing notices.

Owners grant editor or host access by an account ID received from the intended person. Only the webmaster appoints moderators. Users must sign in once before another person can assign their SNN role. Existing Ready SETCO committee status does not automatically grant SNN moderation powers.

Legacy private editing links are accepted only as one-time draft recovery evidence after account sign-in. Original drafts and previous approvals are retained in the database. They require fresh independent moderation. Old bearer links do not grant editing or approval privileges.

## Publication integrity

Submission freezes a workspace and exact asset fingerprints. The account that authors or submits that revision cannot approve it. Any edit invalidates the queued submission, and approval requires the currently queued fingerprint and row version.

Published revisions and audit records are append-only through the normal database path. Audit records include account IDs, actions, times, revision hashes and a signed hash chain. Users with appropriate private access can verify that history in the studio. Audit actor IDs are not published on public screens.

A per-screen package is signed with ECDSA P-256. The player pins public verification keys, checks the recipient and version, validates media fingerprints and uses only verified media blobs. Changes to text, timing, recipients or media cannot silently inherit a previous signature. Draft uploads are private. External media must be uploaded before submission because its origin could otherwise replace it after review.

The signing key is held in the Worker secret, outside the content database. Keep trusted historical public keys for old revisions and audit entries when rotating keys. No application endpoint exposes the signing key.

A user with infrastructure administration or control of the physical browser is outside ordinary member permissions. This is not an absolute tamperproof claim. Previously exported or photographed information persists. An offline screen can verify its saved package and enforce expiry, but cannot learn an unseen correction or withdrawal. Server clock, device clock, network and physical-screen checks still matter.

## Validation

The automated access matrix uses the actual Worker handler, prepared SQL, real SQLite transactions/triggers and real cryptography. It checks:

- Anonymous create/edit/approval attempts and old bearer links are rejected.
- An unrelated account cannot read or modify another venue's draft.
- Owners cannot appoint moderators, and authors cannot self-approve, including webmasters.
- Moderators cannot edit drafts and do not receive unsubmitted work in progress.
- Wrong fingerprints, stale approvals, typed reviewer identities and concurrent stale writes are rejected.
- Hosts receive no drafts and can operate only their assigned screens; revocation applies to subsequent requests.
- Altered signed text, dates, destinations and a package for a different screen fail verification.
- Unpublished media stays private; mutable external media is rejected at submission.
- Approved revisions, audit rows and media chunks reject updates/deletes through the normal SQL path.
- A deliberately corrupted revision signature is rejected, even after simulating removal of a database trigger.
- Changed media bytes at an approved URL fail their fingerprint check.
- A legacy private link recovers a draft only after sign-in and confers no continuing publishing authority.

A separate local HTTPS/Chromium integration used the real Ready SETCO account handlers and OPAQUE password client. Throwaway accounts represented an author, moderator, host and webmaster. It exercised actual password login through the SNN proxy, secure cookies, separate role views, independent approval, signed playback, audit verification, host-scoped pause, work-in-progress isolation, sign-out clearing and a modified network package rejected by the player. No real member passwords or production test users were used.

The browser test used desktop and a phone-sized viewport. Actual iOS Safari, smart-TV browsers, site hardware, device clock changes and venue outage conditions still need commissioning tests. Do not report those physical checks as completed.
