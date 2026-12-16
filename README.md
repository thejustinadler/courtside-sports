# Courtside

**A sports scoreboard for your TV, controlled from your phone.** Self-host Courtside to follow the games you pick, watch pixel-art play-by-play, and keep an eye on scores, standings, or your fantasy matchup without changing channels.

[Quick start](#quick-start) · [Sports coverage](#sports-coverage) · [Features](#features) · [Setup guides](#setup-guides)

| Football on TV | Hockey on TV |
| :---: | :---: |
| <a href="docs/screenshots/football-leaderboard.png"><img src="docs/screenshots/football-leaderboard.png" alt="Football TV display with team logos, scoreboard, pixel-art field, live ticker, standings and passing leaders" width="300"></a> | <a href="docs/screenshots/hockey-leaderboard.png"><img src="docs/screenshots/hockey-leaderboard.png" alt="Hockey TV display with team logos, scoreboard, animated rink, live ticker, standings and points leaders" width="300"></a> |

*Captured from the running app. The team logos, scores and leaderboard entries in these two examples are fictional.*

## Quick start

Try the fictional demo before connecting a live feed. You don't need a data-provider account.

```sh
git clone https://github.com/thejustinadler/courtside-oss.git
cd courtside-oss
cp .env.example .env
# Edit .env: set ADMIN_PIN to a long random value (at least 8 characters).
docker compose up --build -d
```

1. Open the [controller](http://localhost:8787/admin). Enter your admin code under **Settings**.
2. Under **Games**, select a demo matchup and apply the lineup.
3. Open the [TV display](http://localhost:8787/tv) in another tab. For a separate TV or Fire Stick, follow the [LAN setup guide](docs/INSTALL.md).

**Without Docker:** Use Node.js 22+ and run `npm start` from the checkout. No application dependencies to install. **Use a trusted LAN only:** don't expose the controller or display to the internet.

## Sports coverage

| Sport | League or promotion | What Courtside can show |
| --- | --- | --- |
| Pro football | **NFL** | Scoreboard, animated field, play-by-play, scoring celebrations, matchup previews, standings, and player leaders. Red Zone mode can prioritize scoring opportunities across games. |
| College football | **NCAAF** | Animated field and live game stats, FBS matchup previews, conference standings, stat leaders, and the CFP Top 25 when published. |
| Hockey | **NHL** | Animated ice with faceoffs and shots, goal celebrations, matchup previews, standings, and player leaders. |
| Pro basketball | **NBA** | Animated court, live scores and stats, previews, standings, and stat leaders. |
| Men's college basketball | **NCAAB** | Animated court, live scores, previews, standings and stat leaders, plus optional March Madness winner celebrations. |
| Mixed martial arts | **UFC** | Upcoming cards, bout previews, Tale of the Tape, live Octagon view, fight stats where supplied, and divisional rankings. |
| Boxing | **Selected cards** | Bout previews, Tale of the Tape, available confirmed results, and men's TBRB divisional rankings. **No automatic round-by-round tracking.** |

The default demo covers NFL, NCAAF, NHL, and UFC. To follow supported real-world events, set `DATA_PROVIDER=espn` and restart. That mode also uses separate combat-sports sources. The ESPN integration is unofficial; coverage and stats vary by event and provider. See [data sources and artwork](docs/DATA.md).

## Features

- **Choose what's on:** Pick a game or rotate a lineup. Set favorite teams, adjust the display delay by league, and use the TV layout in portrait or landscape.
- **Follow the play:** Watch animated fields, rinks, and courts with play-by-play calls, team stat comparisons, and scoring or win celebrations on supported feeds.
- **Preview what's next:** See schedules, available broadcasts, projected lineups, player comparisons, or a Tale of the Tape. Win chances and odds, when available, are informational only.
- **Keep the rest of the slate visible:** Add a live or upcoming ticker and fill two leaderboard cards with standings, stat leaders, or fighter rankings.
- **New in 1.0.1:** NBA and men’s college basketball use the new pixel-player animations. When switching between live football or hockey games, Courtside can resume the current game’s last verified playable action during an ordinary stoppage.
- **Swap in Fantasy Football:** Replace the leaderboards with scores, starters, and projected finishes for one Sleeper and one Yahoo matchup. If both are ready, they rotate full-width. Fantasy is read-only and off by default. [Setup and provider requirements](docs/FANTASY.md).

| Phone controller | Optional Fantasy panel |
| :---: | :---: |
| <a href="docs/screenshots/controller.png"><img src="docs/screenshots/controller.png" alt="Phone controller with game selection and Apply lineup button" width="250"></a> | <a href="docs/screenshots/fantasy-tv.png"><img src="docs/screenshots/fantasy-tv.png" alt="TV display with simulated Fantasy Football scores, projected finishes, and starting lineups" width="250"></a> |

## Setup guides

| I want to… | Read this |
| --- | --- |
| Install on a NAS or open the display on a TV | [Docker, Synology, and Fire Stick setup](docs/INSTALL.md) |
| Connect one or two fantasy leagues | [Sleeper and Yahoo setup](docs/FANTASY.md) |
| Read about the screens at full size | [Screenshot gallery](docs/SCREENSHOTS.md) |
| Understand coverage, artwork, and local security | [Data and artwork](docs/DATA.md) · [Security](SECURITY.md) |

## Development and license

Run `npm test` for the local tests or `npm run check` for the server syntax check and tests. Stop Docker without deleting settings with `docker compose down`.

Original code and documentation are [MIT licensed](LICENSE). Third-party sports data, marks, photos, and likenesses are not covered by that license. Courtside is independent and not affiliated with the listed leagues or providers.
