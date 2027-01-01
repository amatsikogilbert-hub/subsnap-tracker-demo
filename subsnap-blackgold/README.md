# SubSnap black-and-yellow redesign

A separate, responsive visual layer for the tracker-only SubSnap app. It keeps the existing account, subscription, renewal, budget, search/filter/sort, import/export, and revision-conflict behavior. There is no checkout, paywall, payment processing, or automatic cancellation flow.

## Run and configure

- Serve this folder over HTTPS; `index.html` is the entry page. Supabase JS is loaded from a version-pinned jsDelivr URL with SRI verification.
- `config.js` intentionally contains placeholder values. To connect an independently reviewed Supabase project, use only its HTTPS project URL and public anon/publishable key. Never place a `service_role` key in browser code.
- The app requires the existing `user_state` table and `save_user_state` RPC contract. This visual folder and GitHub branch do not bundle, deploy, or configure a backend migration. Obtain and review the owner-scoped migration from the tracker-only source project, apply it through your normal reviewed Supabase deployment process, and verify Auth, RLS, and two-user isolation before using real account data.
- Keep any downloaded account backup private.

## Checks

Run `node --check app.js`, `node --check app.min.js`, `node --check core.js`, and `node tests/tracker_behavior.test.cjs` from this folder. The behavior test covers renewal date clamping, backup validation and limits, unsaved-draft retention after save failure, and stale-revision conflict protection. These are local simulated checks, not a live browser, Supabase, or backend deployment test.
