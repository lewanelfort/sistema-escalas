# Key product and engineering decisions

A one-page summary. The full log, with context and implementation details, is in [decisoes.md](decisoes.md) (Portuguese).

## Summary

- **Real, small first.** The system is in real use at a local church, with ministry presidents (Music, and Sabbath School as coordinator) building their own schedules. Features that need real demand first (volunteer accounts, automatic alerts, confirmation status) are deliberately deferred.
- **Zero-cost hosting for the pilot.** Render (free) runs a single service for UI and API, with Neon (free PostgreSQL) as an external database, because Render's free Postgres expires after 30 days. Trade-off accepted: the service sleeps after about 15 minutes and takes about a minute to wake up.
- **WhatsApp: a button, not automation.** Phase 1 is a "Notify" button that opens the leader's own WhatsApp with a ready-made message. Unofficial automation was rejected because of the risk of the number being banned. Automatic alerts are only considered through the official business channel, if demand justifies it.
- **Google sign-in with admin approval.** A new Google account enters as pending, with no token and no access, until an admin approves it and assigns a role and ministry. Email/password remains as a fallback. The ID token is verified (RS256 signature, issuer, audience, expiry, verified email) with libraries already in the project.
- **Warn, don't block.** Scheduling someone who already serves in another ministry at the same service shows a confirmation warning instead of blocking, because double assignments are sometimes intentional.
- **One coordinating ministry.** Sabbath School (the Saturday morning program) is the coordinating ministry: its president can assign volunteers from any active ministry and build the program. Other presidents only manage their own team.
- **Readable output over dense output.** The monthly sheet is one page per ministry (landscape, always the light theme), because a single sheet for all ministries becomes unreadable. Draggable stickers can never be placed over the schedule table.
- **Idempotent by design.** Seeding, event generation, and startup migrations can be repeated without duplicating data or overwriting passwords an admin already changed.

## Data protection

Volunteer phone numbers are personal data (Brazil's LGPD). They are optional, validated and stored in E.164 format, and never shown on the public General Schedule; they are only used by the leader-facing "Notify" button.

## Known limitations

- No formal migration tool (Alembic); only targeted additive, idempotent migrations at startup.
- Sheet customization (background photo, stickers) is saved per device, not synced across devices.
- Test coverage is deliberately narrow: a pytest suite (83 tests) covers the core scheduling rules and the security hardening (daily points limit, conflict warnings, role normalization, phone validation, president/coordinator permissions, login rate limiting, security headers); the frontend and secondary flows rely on manual verification.
