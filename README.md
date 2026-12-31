# House of Gold Casino

An online casino you run yourself: 30 play-money games on realistic 3D tables, a coach that teaches the games as you play, and live tables where members play together or challenge each other head-to-head. Phones and tablets get their own touch-first version. Anyone can sign up (with a daily cap you control), and members can also invite friends.

Built with TypeScript and Vite (Three.js for the desktop 3D tables, plain 2D for the mobile app), with a Node (Fastify + WebSocket) server and SQLite. One Docker Compose service runs everything.

![The House of Gold Lake Resort entrance: a fountain show on the lake at night](docs/screenshots/entrance.jpg)

Players arrive at the **House of Gold Lake Resort**: standing at a lakeside promenade at night, they watch a choreographed fountain show (swaying jets, towering shooters and mist across the lake) in front of an original Italianate resort, with water sounds and an orchestral score, all generated in real time. **Enter the Casino** opens the **Game list**: a featured Live Blackjack banner, the daily bonus and spin, and tall picture tiles for every game, grouped by type. Each tile's artwork (card fans, roulette and Big Six wheels, dice, slot reels, video poker screens) is painted in the browser from the same card and chip drawings the tables use, with LIVE / HOT / NEW / BEST ODDS badges and the table limits; hover for a description and a **PLAY** button. Switch to the **floor map**, a hi-def overhead view of the casino floor, at any time; the choice is remembered.

![Casino floor map: every table and machine, clickable](docs/screenshots/floor-map.jpg)

![Blackjack: a close-up 3D table with the coach recommending the best move](docs/screenshots/blackjack.jpg)

## Screenshots

| | |
|---|---|
| ![Lobby](docs/screenshots/lobby.jpg) **Lobby.** Featured banners and picture tiles for all 30 games, grouped by type, with table limits. | ![European Roulette](docs/screenshots/roulette.jpg) **Roulette.** A detailed wheel with a ball that drops into the winning pocket. Every bet on the felt is labeled with its amount. |
| ![Craps](docs/screenshots/craps.jpg) **Craps.** The full layout, physics dice, the ON/OFF puck and the coach. | ![Ultimate Texas Hold'em](docs/screenshots/ultimate-texas-holdem.jpg) **Ultimate Texas Hold'em.** The coach estimates your chance of beating the dealer. |
| ![Video Poker](docs/screenshots/video-poker.jpg) **Video Poker.** The coach checks all 32 possible holds and highlights the best one. | ![Sic Bo](docs/screenshots/sic-bo.jpg) **Sic Bo.** Three dice under a glass dome. Hover any box for its payout and house edge. |
| ![Live poker room](docs/screenshots/poker-room.jpg) **Live poker room.** Real players at one table, computer players filling empty seats, and a coach comparing your equity with the pot odds. | ![Sign up](docs/screenshots/login.jpg) **Sign up.** Anyone can join (up to the daily cap), or use an invite code. |

## Games

| Group | Games |
|---|---|
| Table games | Blackjack, Spanish 21, Baccarat, Mini Baccarat, Casino War |
| Poker games | Three Card Poker, Ultimate Texas Hold'em, Let It Ride, Caribbean Stud, Pai Gow Poker, Fortune Pai Gow Poker (Pai Gow plus the Fortune side bet, up to 8,000:1) |
| Dice & wheels | European Roulette, American Roulette, Craps, Sic Bo, Big Six Wheel |
| Machines | Video slots (4 themes, ≈93.5% return), Video Poker (Jacks or Better 9/6, Deuces Wild, Double Bonus), Video Keno |
| Live with other players | Blackjack, Roulette, Baccarat and Craps shared by everyone seated. The server deals, spins and rolls, and pays every player |
| Poker room | Live limit Texas Hold'em at three stakes. Computer players fill empty seats, there's a 30-second turn timer, and a waiting list when the table is full |
| Challenges | Challenge a member to **heads-up Hold'em** or a **High-Card Duel** (desktop: click the **● online** counter; mobile: **More → Challenge a player**). Private tables open when they accept |

**How to play (desktop):** choose a chip, then click a spot on the felt to bet (right-click removes a chip). Drag to look around the table, scroll to zoom, and press **Recenter** to snap back.

**Card panel:** every card game shows the cards on the table in large, flat panels so you never have to zoom in. The **top-left** panel shows the **dealer** and **other players** (face-down cards appear as card backs, so you can see how many cards everyone holds). The **bottom-left** panel shows the shared **board** (dashed outline) and **your hand** (gold outline), clearly separate from everyone else's. Every hand is drawn at the same size, and the **Card size** slider above the panels makes all of them bigger or smaller together (your choice is remembered). Use **Hide cards** / **Show cards** to toggle the panels.

**On phones and tablets** you get the separate mobile app instead; see [Phones and tablets](#phones-and-tablets).

## The coach

Every game has a coach. On desktop, Blackjack, Spanish 21 and Roulette have three settings (**Off**, **Hints** and **Guided**); the other games have a **Coach** on/off switch and offer a guided lesson the first time you play. In the mobile app the coach's hint sits above the buttons and the recommended button is marked ★.

- **Best move, with the reason:**
  - Blackjack and Spanish 21: basic strategy.
  - Three Card Poker: the Q-6-4 rule.
  - Ultimate Texas Hold'em: the standard strategy, with the exact expected value on the river.
  - Let It Ride and Caribbean Stud: their standard strategies.
  - Pai Gow: the house way to split your cards.
  - Video poker: the exact best hold out of all 32, worked out in the background.
  - Hold'em: your equity (chance of winning) compared with the pot odds.
- **Bet explainer (desktop):** hover over any spot on the felt to see what it covers, what it pays and the house edge.
- **Mistake warnings (desktop):** a confirmation before a move that goes against strategy, or a bet with a high house edge.
- **Guided lessons (desktop):** a step-by-step first round for each game.

## Accounts, money and invites

- **Open sign-up with a daily cap.** Anyone can create an account from the **Sign up** tab and starts with $2,000,000 in play money. To protect the server, open sign-ups are capped per day (25 by default; the count resets at midnight server time). When the cap is reached, the form says sign-ups are full for today. Admins can change the cap or close open sign-ups entirely under **Admin → Sign-ups**.
- **Invites.** Invite links (`/?invite=CODE`) still work at any time, even when open sign-up is full or closed, and don't count toward the daily cap.
- **Invite allowance.** Members create invite links up to their allowance (3 by default). Admins have unlimited invites and set each member's allowance.
- **Admin panel.** Admins can add users, reset passwords (there's no email), edit any player's bankroll (**Admin → Edit bankroll**: set an exact amount or use the quick ± buttons; every change is logged and appears on the player's screen right away), promote or demote admins, and disable accounts. There must always be at least one active admin.
- **Bankroll and settings** are stored on the server, so they follow members to any device.
- **Cashier.** Members can take a free $2,000,000 marker (casino credit) when their bankroll is under $50,000.
- **Daily bonus.** The first visit each day pays a login bonus that grows with your streak: $100,000 on day 1 up to $1,000,000 on day 7, then the cycle repeats. Missing a day starts the streak over. The day changes at midnight US Central time (America/Chicago, following daylight saving), the same for every player.
- **Daily spin.** One free wheel spin a day (the 🎁 button by your bankroll), paying $50,000 to $2,000,000, also resetting at midnight Central time. The server picks the result.
- **Free refill.** When your bankroll plus table chips drops under $10,000, you can take a free top-up to $250,000, once every 4 hours.
- **Leaderboard.** Ranks members by lifetime result (bankroll minus the starting $2,000,000 minus markers).
- **Chips at the poker table** are saved in the database and returned to the member's bankroll if the server stops or crashes.

All money is play money. There is no real-money gambling.

## Run it (Docker Compose)

```bash
cp .env.example .env        # set ADMIN_PASSWORD and the other values
docker compose up -d --build
```

Open **http://localhost:8080**. HTTP and WebSocket share port 8080.

- **First admin.** If `ADMIN_USERNAME` and `ADMIN_PASSWORD` are set in `.env`, log in with them. If they aren't, the site opens a setup screen where you create the first admin account.
- **Backup (break-glass) admin.** When `ADMIN_USERNAME` and `ADMIN_PASSWORD` are set, the server makes sure that account exists as an active admin with exactly that password every time it starts. It's your way back in if every other admin password is lost. Change this account's password in `.env`; changes made in the app only last until the next restart.

| Variable | Purpose |
|---|---|
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Backup admin account, re-applied on every start (optional) |
| `DEFAULT_INVITES` | Invites each new member gets (default 3) |
| `PORT` | Port the server listens on (default 8080) |
| `DB_FILE` | SQLite database path (default `./data/casino.db`; `/data/casino.db` in Docker) |
| `LOG_LEVEL` | Server log level (default `info`) |
| `INVITE_DAYS` | How long an invite link stays valid (default 7 days) |
| `TRUST_PROXY` | Optional. Which reverse proxies may tell the server a visitor's real IP and https status. Default: proxies on this machine or a private network (nginx, Caddy, Docker), so internet visitors can't fake their IP. Set a comma-separated list of addresses/CIDRs, or `true`/`false` |
| `ALLOWED_ORIGIN` | Optional. The exact address players use to open the site, e.g. `https://casino.yourdomain.com`. Leave empty to allow any address. **Read the warning below** |
| `COOKIE_SECURE` | `1` only when the site is served over **https**; `0` for plain `http://`. Cookies are also marked Secure automatically when the proxy sends `X-Forwarded-Proto: https` |

> [!IMPORTANT]
> **Set `ALLOWED_ORIGIN` and `COOKIE_SECURE` to match how players reach your site.** If you copied `.env.example` and kept placeholder values, logins and live play will break.
>
> **`ALLOWED_ORIGIN`** controls which website address may open the game's live connection (the connection behind the online counter, live tables, poker, challenges and balance updates). If it's set and doesn't **exactly** match the address in the browser's address bar, the server refuses the connection and players see:
>
> *"The live connection was blocked by the server's ALLOWED_ORIGIN setting. Set it to this site's exact address (or leave it empty) in .env, then restart."*
>
> The server log shows the address it received and the one it expected. Use the scheme and host only, with no path and no trailing slash. `http` vs `https`, `www.`, and any port all count:
>
> | Players open the site at | Set |
> |---|---|
> | `https://casino.yourdomain.com` | `ALLOWED_ORIGIN=https://casino.yourdomain.com` |
> | `http://192.168.1.50:8080` | `ALLOWED_ORIGIN=http://192.168.1.50:8080` |
> | Several addresses, or you're not sure | `ALLOWED_ORIGIN=` (empty: any address is allowed) |
>
> **`COOKIE_SECURE=1`** only works over **https**. On plain `http://`, browsers throw away the login cookie, so login fails and the app tells you so. Use `COOKIE_SECURE=0` until the site is behind HTTPS.
>
> After editing `.env`, restart with `docker compose up -d`.

**Data** is stored in the `casino-data` Docker volume (`/data/casino.db`, SQLite). To back it up, stop the container and copy `casino.db` plus any `-wal`/`-shm` files.

**Reverse proxy.** Forward `/` to port 8080, including WebSocket upgrades on `/ws`. For nginx:

```nginx
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection "upgrade";
```

Also pass `X-Forwarded-Proto` and `X-Forwarded-For`, and allow long-lived WebSocket connections (the client pings every 25 seconds).

### Local development

```bash
npm install
ADMIN_USERNAME=admin ADMIN_PASSWORD=devpassword123 npm run dev:server   # API + WebSocket on :3000
npm run dev                                                             # Vite dev server, proxies /api and /ws to :3000
npm test                                                                # game rules, payouts and strategy tests
npm run build                                                           # type-check and production build
```

## Code layout

| Path | What's there |
|---|---|
| `src/boot.ts` | Entry point: loads the mobile app on phones and tablets, the desktop app on computers |
| `src/m/` | The mobile app: touch-first 2D tables for phones and tablets |
| `src/art/` | Drawings shared by desktop and mobile: card faces, chips, lobby tile art |
| `src/v2/` | The desktop app: lobby, table page, close-up 3D stage (lighting, camera), realistic cards, chips, tables and roulette wheel, and the Blackjack and Roulette views |
| `src/games/catalog.ts` | The list of games shown in both lobbies |
| `src/games/<game>/rules.ts` | Pure game logic shared by desktop, mobile and the server, unit tested |
| `src/games/<game>/game.ts` | Each game's 3D table and game flow (built on `src/games/shell.ts`) |
| `src/games/live/` | Clients for the live multiplayer tables |
| `src/assets/` | Shared table, felt and machine builders |
| `src/coach/`, `src/ui/`, `src/bank/`, `src/net/`, `src/core/` | Coach, login and account dialogs, daily rewards, server-backed bankroll, API and WebSocket clients, audio and device detection |
| `server/` | Fastify API: auth, sign-up and invites, admin, bankroll, daily rewards (`server/rewards.ts`), and the server-run multiplayer tables (`server/games/`) |
| `tests/` | Vitest tests |

## Art & asset credits

| Asset | Source | License |
|---|---|---|
| Wood (lacquered cherry, black walnut veneer), leather and velvet textures (`public/textures/`) | [Poly Haven](https://polyhaven.com/textures) | CC0 |
| `ballroom` HDRI for lighting and reflections (`public/textures/ballroom_1k.hdr`) | [Poly Haven](https://polyhaven.com/a/ballroom) | CC0 |
| `zwinger_night` HDRI, marble, white sandstone, marble-tile and clay roof textures for the entrance | [Poly Haven](https://polyhaven.com) | CC0 |
| Table backdrop (`public/images/rio-casino.jpg`) | ["Rio casino interior"](https://commons.wikimedia.org/wiki/File:Rio_casino_interior.jpg), Wikimedia Commons | CC BY-SA 4.0 (credited in the app footer; shown blurred) |
| Lobby backdrop (`public/images/lv-slots.jpg`) | ["Casino interior, Las Vegas, Nevada"](https://commons.wikimedia.org/wiki/File:Casino_interior,_Las_Vegas,_Nevada_LCCN2011636120.tif), Carol M. Highsmith, Library of Congress | Public domain |
| Cinzel and EB Garamond fonts (`public/fonts/`) | [Google Fonts](https://github.com/google/fonts) | SIL Open Font License |

Cards, chips, table layouts and the roulette wheel are generated at high resolution in code.

## Fair play

Single-player games run in the browser, so the server checks every result it is sent: a game can only pay out what its bets could really win (each game's top payout, counted over the last 24 hours), bankroll updates are rate-limited, and a free marker is only issued when a bankroll is below $50,000. Daily bonuses, spins and refills are decided and paid by the server. Multiplayer tables (poker and the live tables) are dealt entirely by the server. This stops anyone from simply crediting themselves, but a determined player who edits the game in their browser could still influence single-player results, so treat the leaderboard as friendly competition.

## Phones and tablets

Phones and tablets get a separate **mobile app** at the same address, picked automatically when the page loads (`src/boot.ts`). It shares everything that matters with the desktop version (your account, bankroll, daily rewards, the game rules and the server) but replaces the 3D casino with touch-first 2D tables:

- Portrait layout with a bottom tab bar (Games · Bonus · Ranks · Cashier · More), thumb-sized buttons, a chip tray, coach hints and haptic feedback.
- A light download (about 180 kB of code, no 3D engine), so it opens fast and stays well within iPhone memory limits.
- Add it to your home screen (Share → Add to Home Screen) to play full-screen like an app.
- Portrait only on phones: turning a phone sideways shows a "please turn your phone upright" screen (iPhone Safari doesn't let web pages lock the orientation; installed Android web apps are locked to portrait). Tablets keep both orientations.
- **Every game is on mobile**, each with its own phone layout: Blackjack and Spanish 21; European and American Roulette (vertical board under a spinning wheel); the four slot machines; three video poker games with the best-hold coach; Baccarat and Mini Baccarat; Craps; Three Card Poker, Ultimate Texas Hold'em, Let It Ride, Caribbean Stud, Casino War and Pai Gow (tap two cards for the low hand, or use House way); Sic Bo, Big Six and Keno; the live tables (Blackjack, Roulette, Baccarat and Craps with other players, a countdown and a Ready button); the three Hold'em rooms; and private challenges (heads-up Hold'em and the High-Card Duel, from More → Challenge a player).
- Tap a betting spot to add the selected chip; press and hold to take a chip off.
- Switch versions any time: **More → Switch to the desktop version** on mobile, or **📱 Mobile version** above the desktop game list.

![The mobile app: lobby, roulette and blackjack on a phone](docs/screenshots/mobile.jpg)

The mobile code lives in `src/m/`; drawings shared by both versions (cards, chips, tile art) are in `src/art/`.

## Performance

On desktop, the 3D views only redraw as often as needed: up to 60 frames a second while something moves (dragging, zooming, dealing, dice), and a few frames a second when the screen is still. Graphics quality is chosen automatically and steps down if a computer can't keep up. Players can also pick **Graphics: Low (saves CPU)** above the floor map or game list. If the browser is drawing 3D without the graphics card (common on remote desktops and virtual machines, or with hardware acceleration turned off), the game switches to low quality and tells the player how to turn hardware acceleration on.

