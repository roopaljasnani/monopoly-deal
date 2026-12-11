# Monopoly Deal (web)

A browser version of the fast-dealing property card game. Play against 1–4 computer opponents (Easy / Medium / Hard), pass-and-play with 2–5 friends on one device, or online with a room code (each person on their own device; the host's browser runs the game). React + TypeScript + Vite. There is no application server — local games live in localStorage, and online play forwards encrypted messages through a public relay.

```bash
yarn install
yarn dev           # http://localhost:5173
yarn test          # engine, AI, UI and persistence tests
yarn build         # production build in dist/
```

## Project layout

| Path | What it is |
| --- | --- |
| `src/game/` | Pure game engine (no React): deck, rules, command reducer, AI |
| `src/online/` | Room codes, host/guest protocol, encrypted relay |
| `src/components/Card/` | The card renderer (CSS + SVG, scales from one `width`) |
| `src/assets/card-art/*.svg` | **All card illustrations** – swap a file to restyle a card |
| `src/screens/` | Home, mode, setup, online lobby, game, game-over, rules, how-to-play, settings |
| `src/store/` | zustand stores + localStorage persistence |

## Playing with friends online

**Menu → Play with Friends Online.** One player hosts and gets a 5-letter room code (or an invite link); everyone else enters it on their own device. It works on the same Wi-Fi or across the internet.

- **No game server.** The game runs in the host's browser. Friends join over an encrypted relay, so it works across the internet and not only on the same Wi-Fi. The relay forwards ciphertext; it cannot read hands. The site is still just static files (GitHub Pages is fine, including from a private repo).
- **Hidden hands stay hidden.** The host sends each player only their own view of the game (other hands and the deck order are redacted), and rejects any command that doesn't come from that player's seat.
- **Computer players** can fill empty seats (host only).
- **Drops and reloads.** A guest who refreshes or loses connection reconnects automatically (or via *Rejoin room* on the home screen) and gets their seat back. If the host reloads, *Resume Game* reopens the same room and guests reconnect. If a player doesn't come back, the host can let the computer take their seat.
- **Limits.** The host's device is authoritative (a determined host could peek – fine among friends), and the host must stay in the game. A network that blocks outbound websockets cannot join.

### Making online play more robust (optional)

| Variable | Purpose |
| --- | --- |
| `VITE_RELAY_URL` | Use your own MQTT-over-websocket broker (a `wss://…` URL) instead of the public one. |

The network layer sits behind a tiny `Transport` interface (`src/online/transport.ts`). Open the app with `?profile=name` (before the `#`) to give a browser tab its own saved game and online identity – handy for trying a room with two tabs on one machine.

### Changing the card artwork

Illustrations are plain SVG files in `src/assets/card-art/` (`sly-deal.svg`, `house.svg`, `dealer.svg`, …) loaded through `src/components/Card/art.ts`. Replace a file (keep the name) and every card using it updates. Printed colours/palettes live in `src/components/Card/cardTheme.ts`, card names/values in `src/game/cards/cardDefinitions.ts`.

## Rules implemented

106 playable cards (the boxed game adds 4 quick-reference cards). Sly Deal and Forced Deal can't take a property from a complete set. The full rules, modes, and architecture are in `PRD.md` and on the in-app Game Rules page.

## Deploying to GitHub Pages

1. Push to a GitHub repository with a `main` branch. (GitHub Pages on a **private** repo needs a paid GitHub plan – Pro, Team or Enterprise Cloud. On the free plan the repo must be public.)
2. In the repository go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Push to `main`. `.github/workflows/deploy.yml` runs the tests, builds with the correct base path (`/<repo-name>/`, derived from `GITHUB_REPOSITORY`) and publishes `dist/`.

The app uses `HashRouter`, so refreshing or deep-linking any screen works on Pages.
