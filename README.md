# TA-app

> **Talent Angels** chat frontend — the app where users talk to the assistant.

Part of the [`LFX-Talent-Angels`](https://github.com/LFX-Talent-Angels) org. For
project-wide docs, onboarding, and rules, see
[`TA-workspace`](https://github.com/LFX-Talent-Angels/TA-workspace).

## Status

Step 1 of the platform UI (ADR-0010): React + Vite + TypeScript (strict) + Tailwind CSS v4 +
shadcn/ui + react-router. Built: app shell, Ctrl K palette, API client with a sample-data mode,
and Settings. The other screens are placeholders.

The app talks only to the [`TA-agents`](https://github.com/LFX-Talent-Angels/TA-agents) FastAPI
edge. It never queries taxonomy graphs directly.

## Run it

```bash
npm install
cp .env.example .env     # optional; the .env file is gitignored
npm run dev              # http://localhost:5173
```

**Sample data (no backend).** Run with `VITE_TA_MOCK=1 npm run dev`, or switch on "Use sample data"
in Settings (saved in localStorage). Responses are recorded real API runs in `src/fixtures/`
(`roadmap.json`, `health.json` and `job.json` are hand-made). "Fall back to sample data" in
Settings serves them only when the API is unreachable.

**Against a local API.** In `TA-agents`:

```bash
TA_CORS_ORIGINS=http://localhost:5173 uv run uvicorn talent_angels.api.app:app
```

The app uses `VITE_TA_API_URL` (default `http://127.0.0.1:8000`).

## Checks

```bash
npm run build && npm run lint && npm test && npm run e2e   # e2e builds and runs in sample-data mode
```

First e2e run: `npx playwright install chromium`.

**Live test** (needs the API from above, with Neo4j up, and `TA_JOBS_ENABLED=1` plus a `TA_TAG_ROOT` holding an `uca-curriculum` folder):

```bash
TA_LIVE=1 npx playwright test -c playwright.live.config.ts
```

**Profiles.** When the API runs with `TA_AUTH_MODE=local`, the app asks who is using it and keeps one
memory per profile (header `X-TA-User`). The sample-data mode shows two sample profiles when
`localStorage['ta.mockProfiles']` is `"1"`. The live profile test needs that API mode:
`TA_LIVE=1 TA_LIVE_PROFILES=1 npx playwright test -c playwright.live.config.ts -g Profiles`.

## Contributing

Same rules as every Talent Angels repo: branch, `git commit -s` (DCO), open a
PR, request a mentor review. See the workspace
[`CONTRIBUTING.md`](https://github.com/LFX-Talent-Angels/TA-workspace/blob/main/CONTRIBUTING.md).

## License

Apache-2.0 — see [`LICENSE`](./LICENSE).
