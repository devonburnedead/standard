# Standard

Offline-first mobile PWA for daily habits, strength training, and nutrition tracking — built with zero build step (Preact + `htm` vendored, network-first service worker, localStorage + JSON export/import).

## Features

- **Today**: daily habit checklist with Full and Bare-minimum streak tracking.
- **Gym**: one-handed set/weight logging with double progression and readiness tracking.
- **Nutrition**: quick meal logging, protein/calorie targets, and hydration tracking.
- **Offline & local-first**: works without a network connection; all data stays on-device with JSON backup/restore.

## Running locally

Serve the directory with any static HTTP server:

```bash
python3 -m http.server 8000
```

Run the unit tests:

```bash
node test.js
```

## License

MIT
