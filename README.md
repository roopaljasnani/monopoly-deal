# Monopoly Deal (web)

**▶ Play it: https://roopaljasnani.github.io/monopoly-deal/**

A browser version of the fast-dealing property card game. Play against 1–4 computer opponents (Easy / Medium / Hard), pass-and-play with 2–5 friends on one device, or online with a room code (each person on their own device; the host's browser runs the game). React + TypeScript + Vite. There is no application server — local games live in localStorage, and online play forwards encrypted messages through a public relay.

```bash
yarn install
yarn dev            # http://localhost:5173
yarn test           # engine, AI, UI, online and persistence tests
yarn build          # production build in dist/
yarn check          # everything CI runs: typecheck, lint, format check, tests
yarn lint           # oxlint (use `yarn lint:fix` to auto-fix)
yarn format         # prettier --write (`yarn format:check` to verify only)
```

Linting uses [oxlint](https://oxc.rs) rather than ESLint because `typescript-eslint` does not support TypeScript 7 yet. Pull requests run `.github/workflows/ci.yml` (typecheck, lint, format check, tests, build); pushes to `main` run the same checks before deploying.

## Project layout

| Path                        | What it is                                                                     |
| --------------------------- | ------------------------------------------------------------------------------ |
| `src/game/`                 | Pure game engine (no React): deck, rules, legal moves, command reducer, AI     |
| `src/online/`               | Room codes, host/guest protocol, encrypted relay, online session store         |
| `src/hooks/`                | Screen behaviours as hooks: turn automation, sounds, viewer, toasts            |
| `src/components/Card/`      | The card renderer (CSS + SVG, scales from one `width`)                         |
| `src/assets/card-art/*.svg` | **All card illustrations** – swap a file to restyle a card                     |
| `src/screens/`              | Home, mode, setup, online lobby, game, game-over, rules, how-to-play, settings |
| `src/store/`                | zustand stores + localStorage persistence                                      |

### Architecture in one paragraph

Dependencies point one way: `game` (rules, no React) ← `store` / `online` (state and networking) ← `hooks` ← `components` ← `screens`. Every change to a game is a serialisable `Command` applied by one pure function (`applyCommand`), so humans, computer players and remote guests are all bound by the same rules. Anything the UI needs to _decide_ (legal moves, the obvious one-click play, a minimal payment, whether a move wins) lives in `src/game/engine`, not in components. Online sessions are built by `createOnlineStore(deps)` and game stores by `createGameStore()`, so several can run side by side in a test. Saved games carry a schema version and go through `MIGRATIONS` in `src/store/persistence.ts` when the shape changes.

## Playing with friends online

**Menu → Play with Friends Online.** One player hosts and gets a 6-letter room code (or an invite link); everyone else enters it on their own device. It works on the same Wi-Fi or across the internet.

- **No game server.** The game runs in the host's browser. Friends join over public MQTT-over-websocket brokers, so it works across the internet and not only on the same Wi-Fi. The site is still just static files (GitHub Pages is fine, including from a private repo).
- **The broker is treated as hostile.** Topic names and the handshake key are derived from the room code with a slow key-derivation function (150,000 PBKDF2 rounds), so the code never appears on the wire and recovering it from topic names means grinding through every possible code. Guest and host agree a fresh AES key with ECDH; both handshake messages carry an HMAC keyed from the room code, so nobody without the code can join or impersonate the host. Treat the room code like a private-room password: share it only with friends. Anyone who learns it can ask to join the lobby (the host sees and can remove every joiner), and a game that has started accepts no new players. Game traffic is AES-GCM encrypted, bound to its channel, and carries an increasing counter so captured messages can't be replayed. The host listens on every configured broker and each guest tries them all in parallel, so one broker being down or blocked isn't fatal.
- **Hidden hands stay hidden.** The host sends each player only their own view of the game (other hands and the deck order are redacted), and rejects any command that doesn't come from that player's seat.
- **Computer players** can fill empty seats (host only).
- **Drops and reloads.** A guest who refreshes or loses connection reconnects automatically (or via _Rejoin room_ on the home screen) and gets their seat back. If the host reloads, _Resume Game_ reopens the same room and guests reconnect. If a player doesn't come back, the host can let the computer take their seat.
- **Limits.** The host's device is authoritative (a determined host could peek – fine among friends), and the host must stay in the game. A network that blocks outbound websockets cannot join.

### Making online play more robust (optional)

| Variable         | Purpose                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `VITE_RELAY_URL` | Your own MQTT-over-websocket broker(s): one `wss://…` URL, or several separated by commas. They are tried before the built-in public ones. |

The network layer sits behind a tiny `Transport` interface (`src/online/transport.ts`). Open the app with `?profile=name` (before the `#`) to give a browser tab its own saved game and online identity – handy for trying a room with two tabs on one machine.

### Changing the card artwork

Illustrations are plain SVG files in `src/assets/card-art/` (`sly-deal.svg`, `house.svg`, `dealer.svg`, …) loaded through `src/components/Card/art.ts`. Replace a file (keep the name) and every card using it updates. Printed colours/palettes live in `src/components/Card/cardTheme.ts`, card names/values in `src/game/cards/cardDefinitions.ts`.

## Rules implemented

106 playable cards (the boxed game adds 4 quick-reference cards). The rules follow Hasbro's printed instructions. The few places where the game deliberately differs from, or fills a gap in, those instructions are listed in a table at the top of `PRD.md`: the Multicolour Wild can't sit on its own, House/Hotel only move once their set is broken up, and a Forced Deal can't take a property from a complete set. The full rules, modes and architecture are in `PRD.md` and on the in-app Game Rules page.

## Deploying to GitHub Pages

1. Push to a GitHub repository with a `main` branch. (GitHub Pages on a **private** repo needs a paid GitHub plan – Pro, Team or Enterprise Cloud. On the free plan the repo must be public.)
2. In the repository go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Push to `main`. `.github/workflows/deploy.yml` runs the tests, builds with the correct base path (`/<repo-name>/`, derived from `GITHUB_REPOSITORY`) and publishes `dist/`.

The app uses `HashRouter`, so refreshing or deep-linking any screen works on Pages.
