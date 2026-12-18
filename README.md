# Where I'm At

A calm, installable web app for seeing your day at a glance: tasks, courses,
drafts and a calendar on one screen, in light or dark.

Live: https://yousefmuhammad7.github.io/flow-clean/

## Why it exists

Most task apps are built for teams and dashboards. I wanted the opposite: one
screen that answers "where am I at right now" without digging through a menu.
I built it for myself first, use it every day, and keep shipping it in the open.

## What it does

- Tasks, apps, courses, drafts and daily notes in one view
- Installable PWA: standalone, portrait, offline app shell
- Light and dark themes, following the system preference by default
- Local-first: preferences and state live in localStorage, no account needed
- Service worker notification bridge for local reminders

## How it's built

- Plain HTML, CSS and JavaScript. No framework, no bundler, no `npm install`.
- `index.html` is the app shell and UI, `js/backend.js` holds the application
  logic, and `js/version.js` is the single source of truth for the version.
- `manifest.json` plus `sw.js` provide installability and the offline shell.
- Fonts, icons and assets are committed, so the repository runs as-is.

## Run it locally

```bash
git clone https://github.com/yousefMuhammad7/flow-clean.git
cd flow-clean
python3 -m http.server 8080
```

Then open http://localhost:8080

## Status

Actively developed. Small commits, used daily, no build step to break.
Issues and ideas are welcome.
