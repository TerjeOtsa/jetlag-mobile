# Transit Chase (Real-World Transit Game)

Mobile-first real-world transit game with three modes:
- `tag_across_transit`
- `hide_seek`
- `classic_tag`

This repository intentionally ships original sample content only. It does not include third-party show branding, proprietary decks, or copyrighted challenge text.

## Tech Stack
- Mobile: Expo React Native + TypeScript (`apps/mobile`)
- Admin: Next.js (`apps/admin`)
- API: Fastify + TypeScript (`services/api`)
- Database: PostgreSQL + Prisma
- Realtime: Socket.IO
- Cache/locks/timers: Redis

## Why Fastify
Fastify was chosen for low overhead, strict TypeScript support, and a clean plugin model for realtime + REST workloads.

## Repo Layout
- `apps/mobile`
- `apps/admin`
- `packages/shared`
- `services/api`
- `infra`
- `ruleset-presets`

## Core Gameplay Architecture
- Server-authoritative action processing.
- Deterministic shared rule engine in `packages/shared/src/engine/engine.ts`.
- Append-only event log (`EventLog`) with projection rebuild support.
- Idempotent actions via `idempotencyKey`.
- Redis match lock for race-safe action application.

Action flow:
1. Client sends `POST /matches/:id/actions`.
2. API acquires Redis lock for match.
3. Shared engine applies pure transition: `(state, action, now) -> {state, events}`.
4. API appends events and coin tx rows transactionally.
5. Projection cache (`match_state:{id}`) updated and broadcast over Socket.IO.

## Local Run
1. Start infrastructure:
```bash
cd infra
docker compose up --build
```

2. Install deps:
```bash
npm install
```

3. Migrate + seed:
```bash
npm run -w services/api prisma:migrate
npm run -w services/api prisma:seed
```

4. Start services:
```bash
npm run -w services/api dev
npm run -w apps/admin dev
npm run -w apps/mobile start
```

## Environment
- API: `services/api/.env.example`
- Admin: `NEXT_PUBLIC_API_URL` (default `http://localhost:3001`)
- Mobile: `EXPO_PUBLIC_API_URL` (default `http://localhost:3001`)

## Rulesets
Rulesets are versioned JSON objects parsed with Zod (`packages/shared/src/schemas/ruleset.ts`).

Presets:
- `ruleset-presets/tag_across_transit_preset.json`
- `ruleset-presets/hide_seek_rail_only_preset.json`
- `ruleset-presets/hide_seek_any_transit_preset.json`
- `ruleset-presets/classic_tag_preset.json`

## Content Packs (JSON Import)
Custom packs are validated by `ContentPackSchema` and can be imported through:
- `POST /content-packs`

Sample pack includes:
- 30 original challenge cards
- 50 original questions
- Generic powerups/curses

Source:
- `packages/shared/src/content/sampleContent.ts`

## API Contracts
Gameplay:
- `POST /matches/:id/actions`
- `POST /matches/:id/location-pings`
- `GET /matches/:id/state`
- `GET /matches/:id/events?afterSeq=N`

Admin resolution:
- `POST /matches/:id/admin/challenge-decision`
- `POST /matches/:id/admin/tag-dispute`
- `POST /matches/:id/admin/found-dispute`

Legacy compatibility:
- `POST /actions` (alias)
- `POST /locations/:matchId/ping` (alias)

Export:
- `GET /export/:matchId`

## WebSocket Channels
- `match:{id}:state`
- `match:{id}:event`
- `match:{id}:presence`

Legacy payloads also emitted:
- `match_state`
- `match_event`

## Replay Determinism
Determinism is achieved by:
- Match seed (`Match.seed`)
- Deterministic deck shuffle (`packages/shared/src/replay/seed.ts`)
- Versioned rulesets
- Ordered event replay using `applyEvent`

To rebuild projections: load match + ordered `EventLog`, run through `initializeMatchState` then `applyEvent`.

## Tests
Shared tests in `packages/shared/tests` cover:
- Veto lockout flow
- Powerup reward/veto modifiers
- Question category cooldown
- Proximity dwell continuity
- Coin ledger invariants + tx idempotency

Run:
```bash
npm test
```
