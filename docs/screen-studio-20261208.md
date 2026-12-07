# Initial screen studio delivery and validation

The private-link access model described in this initial delivery note has been replaced. See [the current moderation and access notes](moderation-and-access-20261208.md) and README for the deployed account model.

## Scope

Six venue templates: Welcome, Bus timetables, Pub, Sports club, Events and Wildlife rescue. Primary playback is timed and unattended. Horizontal/vertical orientation is independent of touch. Editing supports mouse, keyboard and touch. Kiosks are a later extension. Do not add a cinema template to this collection.

The studio and player are at `/studio.html` and `/display.html`. Existing pages remain available. The homepage and primary navigation link directly to the studio.

## Publishing rules implemented

- Separate display start/expiry and optional event start/finish, all interpreted in Australia/Brisbane.
- Named screens with locations, independent orientation, operating hours and pause setting. Overnight display hours work.
- Each slide targets selected screen IDs, separately from the public venue/event location.
- Saved draft, explicit permission confirmation, review submission and named approval before a snapshot reaches players.
- Stable screen URLs with a 15-second refresh for approved revisions or withdrawal.
- Browser-reported version and check-in time per screen, with wording that distinguishes this from physical host confirmation.
- Source and checked timestamps, credits, public-source links and information details on the player.
- A cached approved snapshot and installed player shell after an initial connected load, expiry checks while offline, visible last-verified time, and reconciliation on reconnect.

Trial access uses a private random editing link, with its credential in the fragment and then local browser storage. Display URLs omit that credential. Anyone holding the editing link can both author and approve in this prototype. Account-based author/reviewer/host permissions are not implemented. Never describe this as a member-authenticated moderation service.

All displays carry a Demo label. Bus times are fictional layout examples and remain labelled as such. The wildlife contact is sourced, but does not imply the organisation participates in this network. No actual venues or physical screens have been enrolled.

## Validation performed

| Check | Result |
| --- | --- |
| Existing navigation, proposal routes and pilot-feed checks | Passed |
| Six template types, independent scene data and passive portrait destinations | Passed |
| Exact start/expiry boundaries, Queensland time conversion and overnight hours | Passed |
| Invalid media schemes, duplicate IDs, invalid dates, destinations and colours | Rejected in model checks |
| Actual Workers runtime with local D1 | Passed create/save/review/approve and withdrawal |
| Missing editing credential, wrong origin and stale write version | Rejected |
| Draft changes held apart from approved playback | Passed |
| Shared save and playback in a separate browser context | Passed |
| Approved correction and withdrawal in a separate player | Passed |
| Image upload, full response and byte-range response | Passed |
| Uploaded 1.2 MB MP4, multiple database chunks and a range spanning chunks | Passed |
| MP4 loaded and played with 960 px video width in a real Chromium process | Passed |
| Cached player restart with the browser context offline | Passed |
| Reconnection after offline restart | Passed |
| Source and expiry information dialog | Passed |
| Phone 390 x 844 and tablet 820 x 1180 viewport checks | Passed |

Browser tests used headless Chromium with phone/tablet viewport and touch emulation. Actual iOS Safari, Android devices, smart-TV browsers, rotated monitors, venue networks and power interruptions still need physical-device testing. Linux execution checks are not proof of that hardware compatibility.

`npm run check:studio:runtime` runs the reusable Worker/D1 integration fixture against a local server only. Start the local server with its migration applied first. Runtime fixtures create local demo workspaces. Browser checks also exercised the UI, media pipeline and offline cache.

## Remaining service work

1. Integrate Ready SETCO member accounts and distinct organisation, reviewer and host permissions, without changing the existing member database casually.
2. Add host acceptance, backup contacts, equipment ownership, maintenance records and human confirmation of the physical display.
3. Agree verified timetable ingestion and update/failure rules with the relevant operator. Do not pass example times off as a current timetable.
4. Agree wildlife source maintenance and any organisation-approved advice.
5. Add production media storage, quotas, removal and retention controls. R2 is not enabled on this account; prototype uploads use bounded D1 chunks with an 8 MB file limit and per-workspace allowances.
6. Test physical display commissioning, source freshness, unreliable clocks, reconnection and power recovery before enrolling venues. The prototype is not an emergency warning service.
7. Extend to future interactive public kiosks after the current timed displays and personal-device workflows meet the required standard.
