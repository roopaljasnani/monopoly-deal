# Monopoly Deal — Product & Technical Document

**Project:** Monopoly Deal Web  
**Status:** Implemented in this repository. When behaviour changes, update this document in the same change.  
**Rules authority:** Hasbro's printed instructions (the Monopoly Deal guide and the card-detail sheet on instructions.hasbro.com), then common sense. `src/game/` (pure TypeScript) implements them; the UI and the AI both send the same commands and neither reimplements the rules. **This document was drafted with AI help and is not scripture:** where it disagrees with Hasbro's text or with plain logic, the document is the thing that's wrong – fix it (and the code) rather than defend it.  
**Reference edition:** Standard Monopoly Deal, 110 physical cards (106 playable + 4 quick-reference cards that are not in the deck).  
**This is not** a recreation of the Monopoly board game.

Artwork is original SVG and CSS. Do not add Hasbro card art, logos, Mr. Monopoly illustrations, or scanned cards.

---

## Where this game deliberately differs from, or fills gaps in, Hasbro's printed rules

Everything else follows the printed instructions. These are the places that don't:

| Topic                                      | Hasbro's text                                                                                                 | This game                                                                                                                                                                                                                                                                                | Why                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| The Multicolour Wild on its own            | Wilds "substitute for property cards"; nothing forbids one on its own                                         | The Multicolour (rainbow) Wild can't sit on its own: it goes on a set that already holds another card, and moves to another set if those cards are taken (`wildsNeedAProperty`). Two-colour Wilds may stand alone / start a fresh set. A player with nothing else on the table is exempt | House rule chosen by the owner                                   |
| House / Hotel movement                     | Not addressed ("place on top of complete sets")                                                               | Only movable after their set has been broken up                                                                                                                                                                                                                                          | Stops shuffling a House to whichever set is about to charge rent |
| Banking Wild properties                    | The 2017 guide: "Property cards never go in your Bank" (the older 2014 sheet says wilds "can also be banked") | Never banked                                                                                                                                                                                                                                                                             | Follows the current guide                                        |
| Forced Deal "cannot be part of a full set" | The card says it; the sheet doesn't say whose property                                                        | The property you _take_ can't come from a full set; the one you give can                                                                                                                                                                                                                 | Matches the card for Sly Deal, and keeps Forced Deal usable      |
| Payment with buildings                     | Not addressed                                                                                                 | Houses/Hotels can be paid (Hotel first); the receiver banks them at face value                                                                                                                                                                                                           | Something has to happen to them                                  |
| A House on a broken set                    | Not addressed                                                                                                 | Stays on its set, adds no rent until the set is complete again                                                                                                                                                                                                                           | Keeps the card rather than discarding it                         |

# 1. Product

A browser card game that feels like Monopoly Deal on a table: draw, bank, build property sets, charge rent, steal and swap, answer with Just Say No, and win with three complete sets of different colours.

Players can:

- Play against 1–4 computer opponents (Easy, Medium, Hard).
- Pass a single device among 2–5 people, with hands hidden between turns.
- Play online, each person on their own device, with a room code. Empty seats can be computers.
- Resume a local game, or rejoin an online room, after a reload.
- Read the rules and browse every card in the app.

There is no account system, chat, leaderboard, spectator mode, or custom card pack. There is no application server. Online play relays encrypted messages between browsers; the host's browser runs the game.

# 2. Game modes

## 2.1 Play Against Computer

- One human, 1–4 AI opponents. Total players 2–5.
- The human is seat `p1` and goes first.
- AI names are Penny, Max, Dot, and Rex.
- Difficulty is chosen once for every computer in that game.
- The human sees only their hand. Banks and properties of every player stay visible.
- The computer plays through the same command pipeline as a person. It never sees other hands or the order of the draw pile (`redactForPlayer`).

## 2.2 Pass & Play

- 2–5 human players on one device.
- Names must be non-empty and unique (case-insensitive).
- Each player picks an avatar colour: red, blue, green, orange, or purple.
- When the person who must act changes, the hand is hidden behind "Pass the device to [name]" until that player presses **I'm Ready**.
- The ready confirmation is not saved. A reload always shows the privacy screen.
- Banks and properties stay visible.

## 2.3 Play with Friends Online

- A host creates a 5-character room code (letters and digits, with ambiguous characters left out) or a guest joins with that code or an invite link (`#/join/CODE`).
- 2–5 seats. The host can add computer players (Easy / Medium / Hard) and remove guests or computers before the game starts.
- The host's browser is the only authority. Guests send commands; the host applies them and broadcasts a redacted view of the state. Each device shows only its own hand.
- A dropped guest can rejoin with the same code. The host can hand a disconnected seat to the computer.
- The host can deal another game to the same seats from the game-over screen. Guests wait for the host.
- There is no pass-the-device screen online. Each browser is one seat.
- Protocol version is `1` (`src/online/protocol.ts`). A mismatched page is told to refresh.

# 3. Deck

The playable deck is 106 cards, built only from `src/game/cards/cardDefinitions.ts`. Quantities are data, not UI constants.

| Category                           | Quantity |
| ---------------------------------- | -------: |
| Money                              |       20 |
| Property                           |       28 |
| Property Wild                      |       11 |
| Action (including House and Hotel) |       34 |
| Rent                               |       13 |
| **Playable total**                 |  **106** |

The four physical quick-reference cards are not dealt.

### Money

| Value | Quantity |
| ----- | -------: |
| M1    |        6 |
| M2    |        5 |
| M3    |        3 |
| M4    |        3 |
| M5    |        2 |
| M10   |        1 |

### Property groups

Rent and set size live in `src/game/cards/propertyGroups.ts`. Rent for a colour is the best set of that colour. House (+M3) and Hotel (+M4) add rent only while the set is complete.

| Group      | Set size | Rent by set size | Buildings |
| ---------- | -------: | ---------------- | --------- |
| Brown      |        2 | M1, M2           | yes       |
| Light Blue |        3 | M1, M2, M3       | yes       |
| Pink       |        3 | M1, M2, M4       | yes       |
| Orange     |        3 | M1, M3, M5       | yes       |
| Red        |        3 | M2, M3, M6       | yes       |
| Yellow     |        3 | M2, M4, M6       | yes       |
| Green      |        3 | M2, M4, M7       | yes       |
| Dark Blue  |        2 | M3, M8           | yes       |
| Railroad   |        4 | M1, M2, M3, M4   | no        |
| Utility    |        2 | M1, M2           | no        |

Property cards use the classic street, railroad, and utility names. They cannot be banked.

### Property Wild cards (11)

| Card                  | Quantity | Value |
| --------------------- | -------: | ----: |
| Light Blue / Brown    |        1 |    M1 |
| Light Blue / Railroad |        1 |    M4 |
| Pink / Orange         |        2 |    M2 |
| Red / Yellow          |        2 |    M3 |
| Dark Blue / Green     |        1 |    M4 |
| Green / Railroad      |        1 |    M4 |
| Railroad / Utility    |        1 |    M2 |
| Multicolour           |        2 |    M0 |

- A two-colour wild represents either printed colour. A multicolour wild represents any colour.
- Wilds can be moved between eligible sets on the owner's turn. That move does not spend a play.
- The Multicolour Wild can't sit on its own (`wildsNeedAProperty`, default on): it can only be played, or moved, onto a set that already holds another card (a real property or a two-colour Wild). Two-colour Wilds are unrestricted: they may be played alone and moved to a fresh set in either of their colours. The one exception is a player with nothing else on the table.
- If the cards under a Multicolour Wild are taken (Sly Deal, Forced Deal) or paid away, it moves to another set it can stand in for – the one closest to completing – by itself. If nothing else fits, it stays where it is. Two-colour Wilds are left where they are.
- A set made only of wilds counts as complete (`wildOnlySetsComplete`, default on), as in Hasbro's rules.
- The multicolour wild has no monetary value and cannot be used as payment (Hasbro: "These have no monetary value and cannot be used as payment"). Property cards and wilds are never placed in the bank as a play. If a property is paid to someone, it joins their property area. A House or Hotel paid across the table is banked by the receiver at face value, because it cannot sit on its own.

### Action cards (34)

House and Hotel are their own card types (`house`, `hotel`). Every other row is `type: "action"`.

| Card               | Quantity | Value | Behaviour                                                                                                                                                                                 |
| ------------------ | -------: | ----: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deal Breaker       |        2 |    M5 | Steal one complete property set, including its House and Hotel.                                                                                                                           |
| Forced Deal        |        3 |    M3 | Swap one of your properties for one of theirs. You may not take a card from a complete set. You may give a card from any of your sets.                                                    |
| Sly Deal           |        3 |    M3 | Steal one property that is not in a complete set.                                                                                                                                         |
| Just Say No        |        3 |    M4 | Cancel an action played against you. Does not spend one of the three plays. Can be answered by another Just Say No.                                                                       |
| Debt Collector     |        3 |    M3 | One chosen opponent owes M5.                                                                                                                                                              |
| It's Your Birthday |        3 |    M2 | Every other player owes M2. Each payment is separate.                                                                                                                                     |
| Double the Rent    |        2 |    M1 | Played with a Rent card (up to two). Rent is multiplied by 2 for each one. Each Double the Rent spends its own play. It does not change Debt Collector or Birthday.                       |
| House              |        3 |    M3 | On one complete set that allows buildings. One House per set. Adds M3 rent. Stays on its set while that set is complete; if the set is broken up it may be moved to another eligible set. |
| Hotel              |        2 |    M4 | On a complete set that already has a House. One Hotel per set. Adds M4, and the House stays.                                                                                              |
| Pass Go            |       10 |    M1 | Draw two extra cards.                                                                                                                                                                     |

### Rent cards (13)

| Card               | Quantity | Value |
| ------------------ | -------: | ----: |
| Light Blue / Brown |        2 |    M1 |
| Pink / Orange      |        2 |    M1 |
| Red / Yellow       |        2 |    M1 |
| Dark Blue / Green  |        2 |    M1 |
| Railroad / Utility |        2 |    M1 |
| Any Colour         |        3 |    M3 |

A two-colour Rent charges every other player for one colour printed on the card, using the rent of the acting player's properties. Any-Colour Rent charges one chosen player for any colour. You cannot charge rent for a colour you have nothing in.

# 4. Rules of play

## 4.1 Setup

1. Choose a mode and configure players (section 2).
2. Build and shuffle the 106-card deck with a seeded RNG (`src/utils/shuffle.ts`).
3. Deal five cards, one at a time, round-robin.
4. The first player (`p1`) starts in the draw phase. The opening history line says who goes first.

Player names cannot be empty or duplicated. Player count must be 2–5.

## 4.2 A turn

**Draw.** Two cards at the start of the turn, or five if the hand is already empty then. If the draw pile runs out, the discard pile is shuffled into a new draw pile. If both are empty, the player draws as many as exist.

**Play up to three cards.** A play is one of:

- Bank a money card or an action card (including House, Hotel, Rent, and Double the Rent) at its printed value. A banked action is only money.
- Place a property or wild.
- Play Pass Go, Birthday, Debt Collector, Sly Deal, Forced Deal, Deal Breaker, or Rent (with zero, one, or two Double the Rent cards).
- Place a House or Hotel.

Moving a Wild between your own sets is free and does not spend a play (Hasbro: "You can swap Property Wild Cards around among different sets on your turn"). A House or Hotel only moves when its set has been broken up.

**End the turn.** Once the three plays are used, or the hand is empty, the turn ends by itself. It stays open only when a Wild, House or Hotel can still be moved — that move is free and is still allowed after the third play. You can also end early, before using all three plays. If the hand is empty when the turn ends, that player draws 5 cards before the turn passes, and their next turn still starts with the usual 2. More than seven cards must be discarded down to seven. Discards go to the discard pile. Then the next player draws.

The table shows how many plays are left (three pips).

## 4.3 Payment

A debt is a transfer of cards, not a number subtracted from a balance.

- Pay from the bank and from properties, Houses, and Hotels on the table. Never from the hand.
- The debtor chooses the cards. No change is given.
- If they cannot cover the debt, they may hand over everything they have on the table.
- A Hotel cannot be left behind on a set whose House is being paid; the Hotel goes with it.
- Properties received as payment keep their colour and join the receiver's sets. Money joins the receiver's bank.

## 4.4 Winning

A player wins immediately when they have three complete sets of different colours. Two complete sets of the same colour count as one colour. The check runs after every property transfer and rearrangement. Winning during someone else's turn is allowed. An in-flight action is discarded and cleared when the game ends.

## 4.5 Just Say No and takings

Targeted actions become a pending action: a list of claims (one payment, theft, or swap per affected player), resolved one at a time.

- The target may play Just Say No or let the action through.
- If `justSayNoCanBeCountered` is on (it is, always, including old saves), the other player may answer with their own Just Say No. The chain continues until someone does not answer.
- Cards used in the chain, and the original action cards, go to the discard pile when the action finishes.
- A cancelled action still spent the plays used to start it.
- Birthday cancellations are per player. One No does not clear anyone else's M2.
- When a human is about to lose a property (Sly Deal, Forced Deal, Deal Breaker) the game pauses on that taking even if they have no Just Say No (`confirmTakings`, default on). Computer targets do not pause.
- Against the computer, and online, a taking with nothing left to decide shows a short warning and then continues. Pass & Play always waits for a click, and that screen looks the same whether or not a Just Say No is in hand.

## 4.6 Rule options

`RuleOptions` on the game state. The UI always starts a game with the defaults. Tests may override them.

| Option                           | Default | Effect                                                                      |
| -------------------------------- | ------- | --------------------------------------------------------------------------- |
| `forcedDealProtectsCompleteSets` | on      | Forced Deal and Sly Deal cannot take a card from a complete set.            |
| `anyColorRentTargetsOnePlayer`   | on      | Any-Colour Rent charges one chosen player.                                  |
| `wildOnlySetsComplete`           | on      | A full set of only wilds is complete.                                       |
| `wildsNeedAProperty`             | on      | The Multicolour Wild must sit on another card and follows it around.        |
| `confirmTakings`                 | on      | Humans see a taking before it resolves.                                     |
| `justSayNoCanBeCountered`        | on      | A Just Say No can be cancelled by another. Forced on when a save is loaded. |

# 5. Screens

Routing is `HashRouter` so GitHub Pages can refresh any screen.

| Route           | Screen                                                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `#/`            | Home. Logo, card fan, Play Now, How to Play, Game Rules, Settings. Resume Game when a local game is in progress. Rejoin room when an online session is saved. Finished games are discarded on arrival. |
| `#/mode`        | Play Against Computer, Pass & Play, or Play with Friends Online. Choosing a local mode opens setup immediately.                                                                                        |
| `#/setup/:mode` | Names, avatar colours, AI count, and difficulty.                                                                                                                                                       |
| `#/online`      | Host a room or join with a code.                                                                                                                                                                       |
| `#/join/:code`  | Same screen, code filled in.                                                                                                                                                                           |
| `#/lobby`       | Room code, copy code, copy link, share. Host starts the game once at least two seats are connected.                                                                                                    |
| `#/game`        | The table.                                                                                                                                                                                             |
| `#/over`        | Winner, their complete sets, standings, Play Again, Return Home.                                                                                                                                       |
| `#/how-to-play` | Four steps and tips, including drag and Just Say No.                                                                                                                                                   |
| `#/rules`       | Rules prose, rent table, and a gallery of all 106 cards.                                                                                                                                               |
| `#/settings`    | Table theme, sound, computer speed, delete saved game.                                                                                                                                                 |

### The table

- Opponents across the top (name, human or computer, bank, property sets, complete-set count, hidden hand count, whose turn it is).
- Centre: draw pile and count, discard pile and count, status, last event, plays remaining.
- Your bank, property sets, and hand along the bottom.
- Tap a hand card to play it. Money and a plain property with one legal destination go straight down. Anything else opens a panel: bank it, place it, pick a colour, pick a target, or confirm. Dragging onto the bank, a set, or the table is a shortcut, not the only way.
- Wilds and buildings can be rearranged from the table on your turn.
- Draw is a click on the deck. End Turn is explicit. Discarding down to seven is a modal.
- A response modal and a payment modal cover Just Say No and debts.
- A history panel lists the game log.
- Pass & Play shows the privacy screen until I'm Ready.
- Online shows connection state, and the host sees a control to let the computer take a disconnected seat.

### Game over

The finished state stays on screen until the player starts another game or goes home. Standings sort the winner first, then by complete sets, then by bank total.

# 6. Computer opponent

`chooseCommand` is the only entry point. It redacts the state, then:

1. If it is that player's response or payment, answer it (Just Say No only when the stake is worth the card; payment prefers cheap cards and protects sets).
2. Otherwise draw, then pick plays until three are used or nothing scores well enough, then discard down to seven and end the turn.

Easy, Medium, and Hard are weight profiles in `src/game/ai/difficulty.ts` (noise, how much they care about hurting a leader, how tightly they hold Just Say No and Deal Breaker). Easy mostly banks and places properties and only sometimes spends an action. Medium and Hard score every legal move, favour completing sets, and block players who are close to three colours.

The engine does not sleep. `useAIDriver` waits between commands (Fast 250 ms, Normal 650 ms, Slow 1200 ms; drawing is a bit quicker). Online guests do not run the AI; the host does. A seat handed to the computer uses Medium.

# 7. Online architecture

```text
Guest browser                         Host browser
  GuestClient                           HostRoom
  encrypted relay    <-------------->   encrypted relay
  commands (ToHost)                     redacted GameState (ToGuest)
                                        useGameStore.applyRemote
                                        game engine
```

- Messages are JSON. `parseToHost` / `parseToGuest` drop malformed packets.
- Guest commands are the same `Command` union the UI uses. The host rejects illegal ones and tells the guest why.
- `redactForPlayer` replaces other hands and the draw pile with faceless placeholders and clears the RNG seed. Guests also receive a shortened history (last 150 events).
- The relay carries ciphertext only. Each guest agrees an AES key with the host, so the forwarder cannot read hands and one player cannot read another's.
- Transports are swappable (`transports.host` / `transports.guest`). Production uses the encrypted relay. Tests use an in-memory network.
- A device remembers its role, code, name, and (for the host) which client sat in which seat, so a reload can reopen the room. Guests do not keep a copy of the game in localStorage.
- Opening the app with `?profile=name` (before the hash) uses a separate localStorage namespace, so two tabs on one machine can host and join.

# 8. Application structure

**Stack:** React 19, TypeScript (strict), Vite, Zustand, React Router (`HashRouter`), Vitest, Testing Library. Fonts: Montserrat via `@fontsource/montserrat`. No component library. Sound is a small Web Audio synth, muted from Settings.

```text
src/
  main.tsx                 # styles + root
  App.tsx                  # routes, table theme on <html>
  screens/                 # one file per route
  components/
    Card/                  # card renderer, theme, SVG art map
    game/                  # table, hand, bank, sets, dialogs, drag-and-drop
    ui/                    # logo, avatar, modal, sample cards
  game/
    cards/                 # definitions, deck, property groups
    engine/                # reducer, turns, plays, actions, rent, payments, win
    ai/                    # move generation, scoring, payment, difficulty
    types/                 # Card, GameState, Command
  online/                  # protocol, encrypted relay, host room, guest, session
  store/                   # game + settings + localStorage
  hooks/useAIDriver.ts
  audio/sound.ts
  utils/shuffle.ts
  styles/                  # tokens, global, animations, app
  assets/card-art/*.svg
  tests/                   # game, ai, ui, online
```

The game engine does not import React. Online code does not implement rules; it forwards commands and views.

### State changes

Every mutation is a `Command` applied by `applyCommand` / `tryApplyCommand`:

`DRAW`, `BANK`, `PLAY_PROPERTY`, `PLAY_BUILDING`, `PLAY_PASS_GO`, `PLAY_BIRTHDAY`, `PLAY_DEBT_COLLECTOR`, `PLAY_SLY_DEAL`, `PLAY_FORCED_DEAL`, `PLAY_DEAL_BREAKER`, `PLAY_RENT`, `MOVE_PROPERTY`, `MOVE_BUILDING`, `RESPOND_JUST_SAY_NO`, `DECLINE_RESPONSE`, `PAY`, `END_TURN`, `DISCARD`.

Invalid commands throw `GameRuleError` and leave the previous state untouched. The store surfaces the message.

Pending work is `pending: PendingAction | null` with `step: "response" | "payment"` and one `Claim` per affected player. Turn phase is `draw | play | discard`. Game status is `playing | finished` (a game is created already playing).

Rent has one implementation: `calculateSetRent`, `calculateRent`, `applyDoubles`.

### Cards

A card has a stable `definitionId` and a unique runtime `id` (`definitionId#copy`). `hidden` exists only inside a redacted view. Colours live on the card (`colors`, `anyColor`); the set's `color` is the colour a wild currently counts as.

# 9. Persistence

`localStorage`, schema version `1`.

- The game is saved after every successful local or host command.
- A save is kept only if it has schema version 1, status `playing` or `finished`, 2–5 players, and exactly 106 unique card ids across the draw pile, discard, hands, banks, properties, buildings, and any cards held by a pending action. Anything else is deleted.
- Home offers Resume while status is `playing`.
- Pass & Play resumes on the privacy screen.
- An online game is saved only on the host. A guest save is cleared. Home offers Rejoin for a stored guest session.
- Settings (sound, AI speed, table theme, last setup names and avatars) are saved on their own key.
- If storage is blocked or full, play continues in memory.

# 10. Look, sound, and input

- Table themes: Green felt (default), Dark wood, Casino night. Applied as `data-table` on the document.
- Cards are original SVG illustrations in `src/assets/card-art/`, drawn by `Card` at a fixed design width and scaled. Replacing an SVG with the same filename restyles every card that uses it. Colours and action copy live in `cardTheme.ts`.
- Cards show name, value, and effect. Property sets show colour, count against set size, rent, and House/Hotel.
- Sound effects (draw, play, bank, coin, Just Say No, turn, win, error, click) can be muted. There are no audio files.
- Click and drag both work. Buttons and modals are keyboard-focusable. Layout tightens on narrow screens: opponent strips scroll, the hand scrolls, modals become the action surface.

# 11. Deployment

Static Vite build. On GitHub Actions the base path is `/<repo>/`, derived from `GITHUB_REPOSITORY`. Locally it is `/`.

`.github/workflows/deploy.yml` runs on pushes to `main` and on manual dispatch: install, test, build, upload `dist`, deploy with the GitHub Pages actions. The repository's Pages source must be **GitHub Actions**. A private repo needs a plan that includes Pages; a public repo does not.

Hash routes mean refresh and the invite link work without a server fallback.

# 12. Tests

`yarn test` (Vitest + jsdom).

| Area          | File                                | What it locks                                                        |
| ------------- | ----------------------------------- | -------------------------------------------------------------------- |
| Deck          | `src/tests/game/deck.test.ts`       | 106 cards, quantities, unique ids, shuffle                           |
| Turns         | `src/tests/game/turn.test.ts`       | Draw 2 or 5, three plays, hand limit 7, turn order, turn-start recap |
| Properties    | `src/tests/game/properties.test.ts` | Sets, wilds, buildings, win on three colours                         |
| Actions       | `src/tests/game/actions.test.ts`    | Every action, rent, doubles, Just Say No chains, payments            |
| Fuzz          | `src/tests/game/fuzz.test.ts`       | Random legal play keeps every card in exactly one place              |
| AI            | `src/tests/ai/ai.test.ts`           | Legal moves only, no hidden information, all three difficulties      |
| Flow          | `src/tests/ui/flow.test.tsx`        | Setup, privacy screen, game over                                     |
| Drag and drop | `src/tests/ui/dnd.test.tsx`         | Drop targets                                                         |
| Takings       | `src/tests/ui/takings.test.tsx`     | Confirmation pause                                                   |
| Cards         | `src/tests/ui/card.test.tsx`        | Rendering                                                            |
| Persistence   | `src/tests/ui/persistence.test.ts`  | Save, reject corrupt data, resume                                    |
| Online room   | `src/tests/online/room.test.ts`     | Lobby, start, commands, disconnect, in-memory transport              |
| Online UI     | `src/tests/ui/online.test.tsx`      | Host and join screens                                                |

# 13. Engineering rules

1. TypeScript strict mode. No `any` unless a boundary (JSON from the network) is being checked first.
2. Rules live in `src/game/engine`. Components dispatch commands and render state.
3. Card quantities and rent tables are data.
4. Humans and AI issue the same commands. The AI sees only `redactForPlayer`.
5. Payments move card objects. Rent is calculated in one place.
6. Win is checked after property changes.
7. Invalid commands do not mutate state.
8. Do not add a backend for anything the browsers can do themselves.
9. Do not ship Hasbro artwork.

# 14. Done

- [x] Computer, Pass & Play, and online rooms (2–5 players).
- [x] 106-card deck and the rules in sections 3 and 4.
- [x] Just Say No chains, House and Hotel, rent including Double the Rent.
- [x] AI that can play a full game on Easy, Medium, and Hard.
- [x] Pass & Play privacy screen, including after reload.
- [x] Game-over screen that keeps the finished state until the player leaves.
- [x] localStorage resume for local games and host games; guest rejoin.
- [x] Desktop and narrow layouts, click and drag, sound with mute, three table themes.
- [x] Automated tests for the engine, AI, UI flows, and online room.
- [x] GitHub Pages workflow using HashRouter and a derived base path.
