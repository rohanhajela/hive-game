
# Pocket Hive V3 Full Feature Pass

A usage-minimal realtime Hive-inspired web game.

## Included features

- Room lobby
- 4-digit room codes
- Copy invite link
- Reconnect/resume via localStorage and URL room param
- Player joined display
- Ready button
- Realtime Supabase sync
- Rematch
- Undo request requiring opponent approval
- Draw offer / resign
- Turn indicator + waiting overlay
- Rewind scrubber
- Compact move notation
- Move-log architecture
- Deterministic rules engine
- Authoritative validation before every submitted move
- Expansion toggles: Mosquito, Ladybug, Pillbug
- Pinch/scroll zoom and drag board
- Last move highlight
- Piece tray with remaining counts
- Hover/tap rule previews
- End-game celebration
- Sound toggle
- Mobile haptic feedback
- Mobile-responsive layout
- Supabase cleanup SQL
- Vitest rule tests

## Usage-minimal design

This app only stores one row per room.

The row stores:

```json
{
  "settings": {},
  "moves": ["p:Q:0,0", "p:Q:1,0"],
  "players": {},
  "ready": {},
  "status": "playing"
}
```

It does **not** store every full board snapshot. Rewind reconstructs locally from the move log.

## Setup

```bash
npm install
cp .env.example .env
npm run dev
```

Fill `.env`:

```env
VITE_SUPABASE_URL=https://YOURPROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_ANON_PUBLISHABLE_KEY
```

## Supabase

Run `supabase/schema.sql` in the Supabase SQL editor.

## Tests

```bash
npm test
```

## Deploy

Render static site:

- Build command: `npm install && npm run build`
- Publish directory: `dist`

Vercel also works with the same env vars.

## Important note about "authoritative validation"

For a free static app, validation is implemented in the shared deterministic engine before writes. This prevents normal UI cheating and desyncs. If you later want true anti-cheat, move `applyMove()` validation to an Edge Function / server endpoint and make database writes private.
