# Windower

Chrome extension. While it's on, every link you click opens in a new window and
all those windows tile to fill your screen.

| Windows | Layout |
| --- | --- |
| 2 | 50 / 50 |
| 3 | thirds, side by side |
| 4 | 2x2 |
| 5-8 | 2 rows (extras go in the top row) |
| 9-12 | 3 rows (12 = 4x3) |

## Install

GitHub builds every push to `main`. Grab the latest zip from
[Releases](https://github.com/marknotton/windower/releases/latest/download/windower.zip)
and unzip it, or build locally with `npm ci && npm run build`.

1. Open `chrome://extensions`, turn on **Developer mode**
2. **Load unpacked** and pick the unzipped folder (or `dist`)
3. Click **Details** on Windower and turn on **Allow in Incognito**
4. Pin the icon to the toolbar

## Use

- The popup lists every tab in every Chrome window with a checkbox. Tick as many as you like (the box on each window header ticks the whole window). Your current tab is flagged **this tab**.
- **Split & tile ticked tabs** (`⌥⇧A`) gives each ticked tab its own window and tiles them all. One ticked tab per window stays where it is (the active one if ticked); the rest move out. Unticked tabs that were moved go back. Ticking alone doesn't move anything, so tick a batch then press the button.
- Every moved tab remembers its old window and position (shown as ↩ Window n). Switching Windower off puts them all back; switching on splits them out again.
- Click links while on and they open in new tiled windows. Turn off **Open clicked links in new windows** in the popup to keep normal link clicks (the grid and auto-clicker keep working). Switching off folds those back into the window you clicked from as tabs.
- **Close opened tabs, put the rest back** (`⌥⇧Q`) closes tabs Windower opened from link clicks, returns every other moved tab, and unticks everything.
- `⌥⇧W` toggles on/off. Badge shows **ON**. `⌥⇧F` brings every grid window to the front (and re-tiles).
- Synced video controls work on every ticked tab: scrubber (in %), play/pause, ±10s, ±30s, volume, mute all, restart all.
- **Middle-click** or **⌥+click** a link to open it right where you are. ⌘/⇧/ctrl+click keep Chrome's normal behaviour.
- Closing a ticked tab unticks it and the rest re-tile.
- Shortcuts can be changed at `chrome://extensions/shortcuts`.

## Dev

- `yarn dev` rebuilds on save, then hit reload on `chrome://extensions`
- `yarn test` runs the grid maths tests
