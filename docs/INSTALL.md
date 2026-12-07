# Install and set up Courtside

## Docker or a Synology NAS

Use a host with Docker Compose support. On a compatible Synology NAS, put a clean copy of this repository in a folder and create a Container Manager **Project** backed by that folder's `compose.yaml`. For the CLI, copy `.env.example` to `.env`, set a private `ADMIN_PIN` even for the Docker demo, and run `docker compose up --build -d`. The service runs as a non-root user with a named volume for settings.

- Keep `COURTSIDE_BIND_IP=127.0.0.1` for an on-host demo.
- For a TV or controller on your trusted network, set `COURTSIDE_BIND_IP` to the LAN address of the Docker host. Keep `CONTROLLER_AUTH=pin` and set a long random `ADMIN_PIN` (at least eight characters). The controller calls it an admin code. Do not port-forward or Internet-publish this app.
- From your computer or phone, open `http://<server-LAN-address>:8787/admin`. Select a game or card and save. Games, Game Scroll, Leaderboard and Settings are separate tabs.
- For a browser on your TV or Fire Stick, open `http://<server-LAN-address>:8787/tv`. This is a web app; a dedicated Fire TV app, ADB tools and sideloading instructions are not required or included. A supported browser is required. Use browser fullscreen or kiosk mode if available. If a physical portrait display is rotated, try `/tv?rotate=cw` or `/tv?rotate=ccw` and keep just one rotation active.
- Use `/health` for a local health check. If a device cannot connect, verify the host address, same trusted LAN, isolation settings and host firewall. A healthy server doesn't guarantee a third-party sports feed is available.

When updating, rebuild the service with `docker compose up --build -d`. Preserve the named volume; do not use `down -v` unless you intend to remove your saved state. Back up settings separately and privately.

## Without Docker

Node.js 22 or newer is required. `npm start` binds to localhost by default. For LAN use, set `HOST` to a specific host LAN address and set a private `ADMIN_PIN` in your process environment. Unlike Docker Compose, the Node server does not automatically load `.env`; use your service manager or `node --env-file=.env server.mjs` with an explicit `HOST` when appropriate.
