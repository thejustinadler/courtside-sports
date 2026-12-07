# Courtside

A self-hosted sports wall for a TV, with a separate controller for your phone or computer. Follow selected games, play-by-play animations, matchup previews, a scrolling schedule, and rotating leaderboards. An optional bottom panel shows one Sleeper and one Yahoo Fantasy Football matchup, one at a time.

## Try the demo

> The demo uses fictional matchups and scores. No accounts or live feed are required.

```sh
cp .env.example .env
# Edit .env and set ADMIN_PIN to a long random value (at least 8 characters).
docker compose up --build -d
```

Open [the controller](http://localhost:8787/admin), enter the admin code under Settings, then select a demo matchup and save. Open [the TV display](http://localhost:8787/tv) in a second tab. To stop the service without deleting settings, use `docker compose down`.

No Docker? Use Node.js 22 or newer and run `npm start` from this directory. No application packages need installing. Run `npm test` for the local tests.

- [Install on a NAS and set up a TV or Fire Stick](docs/INSTALL.md)
- [Connect Sleeper and Yahoo Fantasy](docs/FANTASY.md)
- [Live feeds, artwork, and what is not bundled](docs/DATA.md)
- [Security and private deployment](SECURITY.md)

## Preview

See [screenshots from the demo and a simulated Fantasy matchup](docs/SCREENSHOTS.md).

## License

[MIT](LICENSE) for original source and documentation. It does not license third-party data, logos, photographs or likenesses. Courtside is an independent project and not affiliated with the leagues or data providers.
