<p align="center"><img src="assets/logo-full.png" alt="FETCH logo" width="260"></p>

# FETCH

FETCH is an AI multi-agent lost-and-found platform: Intake, Matching, Verification, Notification and Analytics agents match lost and found items, verify ownership and arrange a safe handover.

**Run it:** open `index.html` (a single self-contained file), or host it on GitHub Pages (Settings > Pages > Deploy from branch > `main` / root).
**Edit it:** change files in `src/`, then run `npm run build` to regenerate `index.html` (it inlines the code and writes matching CSP hashes).
**Sign in:** the site opens on a login page (email + password, or mobile + one-time code) and then shows the Home page. Sign-in is a demo that stays on the device; see the note on the login card.
**Test it:** `npm test` (Node 20+, no dependencies). CI runs the same tests on every push.

| Criterion | Where |
|---|---|
| Code quality | Pure logic in `src/engine.js`, UI in `src/app.js`, styles in `src/style.css`, `build.js` bundles them, small documented functions |
| Security | Strict hash-based CSP, no inline handlers, all output escaped, input sanitised and length-capped, upload type and size checks, model output validated against an allow-list, API key kept in memory only, hidden answers checked locally, crypto-random handover codes |
| Efficiency | No dependencies or build step, one delegated event listener, no repeated work |
| Testing | `tests/engine.test.js` (15 tests) and `.github/workflows/test.yml` |
| Accessibility | Semantic landmarks, skip link, labelled controls, live log, `aria-pressed` and `aria-current`, focus management, meters instead of colour-only bars, AA contrast in light and dark, reduced motion |
| Alignment | Image, description, time and location matching, ownership questions, notification and handover, agentic timeline |
| Google services | Gemini API (multimodal photo analysis and message drafting), Google Fonts |
