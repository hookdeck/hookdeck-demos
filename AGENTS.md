# AGENTS.md

Rules for agents building or changing a demo in this repo. Read the root `README.md` first, then the README of the demo you're touching. This repo is public: name no individuals, link no private repos or internal tools, and don't write about what a product can't do.

## Demo shape

- **One folder per demo:** `<vendor>/<use-case>/`. Hookdeck features count as a vendor (`hookdeck/`); `ecommerce/` is the one exception. Add the demo to the root README table.
- **Three parts only:** the demo app, the platform it demos, and Event Gateway. No automation tools, hosted databases or other third-party services.
- **Standalone:** people copy one folder with `npx giget@latest gh:hookdeck/hookdeck-demos/<vendor>/<demo>`, so nothing may import from outside the folder. CI proves it by building each demo from a copy of its folder alone.
- **Same scripts:** `npm run setup`, `listen`, `typecheck`, and `probe` or `simulate` where they apply. Follow the demo closest to yours, for example `vapi/agency-routing`.
- **README:** setup steps, the `.env` variables and where to get each, and how to make a test call.
- **TypeScript, Node 22.**

## `_shared` and sync

- **`_shared/` is the source of truth** for the design system, Hookdeck API and CLI helpers, flow drawer, scene kit, topology pane and theme switch. Edit there, never in a demo's copy. Copies carry a "Generated from" header, and directories carry a `GENERATED.md`.
- **`_shared/manifest.json`** says which demo takes which piece and where it lands. To add a demo to a piece, add it to `demos` in the manifest.
- **Run `npm run sync-shared`** from the repo root after any change in `_shared/`. `npm run sync-shared -- --check` changes nothing and exits non-zero on drift.
- **CI runs the check on every pull request** (`.github/workflows/shared.yml`, no `paths:` filter), then builds each manifest demo from an isolated copy, with `npm ci` or `npm install` and its `typecheck` script.

## Setup and verification

- **Setup is TypeScript:** `npm run setup` calls the platform's API and the Hookdeck REST API (version `2026-09-01`) through the `hookdeck()` helper. The CLI is used only for `npm run listen`.
- **Credentials come from `.env`:** `HOOKDECK_API_KEY` for a Hookdeck project, plus the platform's keys. Don't use the machine's default CLI profile. Keep `.env.example` complete, never print secret values, and never sign up for a platform with someone's identity. Build what you can without keys, then stop and list the exact `.env` variables and where to get each.
- **Event Gateway verifies** the platform's signature at the source. Create sources with the REST API `auth` config and check the source reports `authenticated`.
- **The app verifies `x-hookdeck-signature`** on every delivery, using the shared `hookdeck-signature` piece.
- **Retries and dedup:** setup adds a retry rule so the data-flow pane shows retries, and a deduplicate rule where the platform can send duplicates.

## Demo UI

- **Use the Hookdeck design system** from `_shared/ds`. Don't add new colors.
- **Keep the main view on the use case.** Explanations go behind ⓘ dialogs or hovers.
- **One theme per demo** through `_shared/theme`.
- **Data flow pane:** each demo shows each message moving through Event Gateway live, using `_shared/flow-drawer` and `_shared/topology-pane`. Scenes come from `_shared/scenes`; follow the `hookdeck-topology-diagrams` skill and `_shared/scenes/README.md`.
- **A "Start call" button** uses the platform's browser SDK, so nobody needs the vendor dashboard to try the demo. Private keys stay on the server; the server returns only public keys, signed URLs or short-lived tokens.
- **Pin browser SDKs** to an exact version loaded from esm.sh, and pick a version at least two weeks old.
- **Bind to `127.0.0.1`** by default, with `HOST` as the override, and tell people to open the app as `localhost`.

## Failure injection

- **Each demo has a failure panel:** fail the next N deliveries with a `503`, and where it applies delay each answer. The pane then shows Event Gateway keeping the event and retrying.
- **Keep the retry interval short** in the demo's retry rule so a retry is visible. Say in a comment that production would use a longer one.
- **Skip deliveries that are part of a live conversation by default**, such as a Vapi tool call, because a failed one delays the spoken answer. Offer a checkbox to include them.

## Probes

- **`npm run probe` proves verification:** a correctly signed request is recorded as verified, and a badly signed one as rejected with `rejection_cause` `VERIFICATION_FAILED` and no event.
- **Assert on the request record from the Hookdeck API** (`verified`, `rejection_cause`), not on the HTTP status or on `GET /sources`, which redacts auth. The status Event Gateway returns to a rejected request depends on the source type, so don't hard-code one.
- **Wording:** write "Event Gateway verifies" in code comments, READMEs, UI strings and commit messages. Don't write "edge", "core" or "after ingestion".

## Local running

- **Run one `hookdeck listen` per set of sources.** Two processes for the same sources double every event, because Event Gateway delivers one copy per CLI client. Check for a leftover process before you start one.
- **Use Event Gateway before a tunnel** for any public URL for localhost.
- **Run the demo against a real platform account** before calling it done, and record what you saw: event types, payload sizes, timings, retries. Don't state a size or timing you haven't measured.

## Dependencies

- **Pin exact versions** for anything loaded in the browser.
- **Run `npm run typecheck` and the demo's `npm test`** before committing. Run `npm run sync-shared -- --check` if you touched `_shared/` or the manifest.
- **Link a demo from docs only** as `https://github.com/hookdeck/hookdeck-demos/tree/main/<vendor>/<demo>`, even before it merges.

## Related skills

- **`hookdeck-platform-demos`:** the demo, tutorial, clip and post pipeline across repos.
- **`hookdeck-topology-diagrams`:** scenes and topology diagrams for the data-flow pane, guides and videos.
- **`hookdeck-demo-videos`:** recording clips of a demo.
- **`hookdeck-voice`:** wording for anything public.
