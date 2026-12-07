# Optional fantasy football

Fantasy is off by default. In `.env`, set `COURTSIDE_ENABLE_FANTASY=1`, keep `CONTROLLER_AUTH=pin` and set a private `ADMIN_PIN`. Recreate the Docker service (or restart the Node process with those environment variables). Use the controller directly on your local network, not through a public URL or reverse proxy. Enter the controller admin code before connecting an account.

## Sleeper

1. In **Settings → Fantasy league connections**, enter your Sleeper username and NFL league link or ID.
2. Save the Sleeper connection. The username must map to a roster in that league. No password or API token is needed for the [read-only Sleeper API](https://docs.sleeper.com/).
3. In **Leaderboard**, turn on **Fantasy Matchups** and save. If both connected matchups are ready, they alternate. Turn it off to restore leaderboards.

## Yahoo Fantasy

Yahoo support requires your own Yahoo developer app with read-only Fantasy Sports access. No app credentials are supplied. See the [Yahoo Fantasy Sports API guide](https://developer.yahoo.com/fantasysports/guide/).

1. Open **Settings → Fantasy league connections → Yahoo connection**. Enter your own app's consumer key and secret on your trusted local controller.
2. Use the authorization button. The current integration expects an out-of-band one-time code; it requires an app approved for that flow. Paste the fresh code into the controller and save. If Yahoo doesn't authorize your app for this flow, leave Yahoo disconnected. Never paste a Yahoo password, cookies, or a token into an issue or chat.
3. Select the NFL team (or supply its Yahoo team key), then turn on **Fantasy Matchups** in **Leaderboard**.

Use **Remove** to disconnect a league locally. If retiring or sharing a server, also revoke Yahoo access from the Yahoo account and verify the private data volume isn't copied or shared. Connection material is stored server-side, not bundled and not encrypted at rest by Courtside.

The public candidate tests both provider adapters with synthetic responses. It does not claim that Yahoo has approved a particular developer app or that its live authorization flow works for every account. Courtside's Sleeper projections, when available, are calculated with league scoring and may differ from the Sleeper app. A missing projection is not a zero. Fantasy is strictly read-only to league providers.
