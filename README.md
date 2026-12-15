# Raid Sheets for WoW Forever

Open the app: https://teammariaudi-hash.github.io/raid-sheets/

Paste a [Warcraft Logs](https://forever.warcraftlogs.com) report link, or choose a WoW Forever combat log, and get two sheets for the raid:

- **RPB** (Role Performance Breakdown): damage, healing, casts, cooldowns, potions, interrupts and deaths per raider
- **CLA** (Combat Log Analytics): gear, enchants, flasks, food, world buffs and raid buffs

Reports are loaded with your own free Warcraft Logs account and use that account's hourly allowance first, then the app's shared one. A report holds only what happened during fights, so a log file shows a little more. A log file is read in your own browser and is never uploaded. *Get link* stores only the finished sheets, as text on dpaste.com, for one year. *Download Excel* gives files that also open in Google Sheets.

## How it works

`worker.js` runs the Python generator in `engine.zip` with [Pyodide](https://pyodide.org). `app.js` shows the result. `wcl.js` signs in to the Warcraft Logs API (OAuth with PKCE, no secret) and `report.js` turns a report's events back into combat log lines for the same generator.

Based on the layout of the RPB and CLA sheets by shariva. Item and spell names come from [wago.tools](https://wago.tools). Includes [openpyxl](https://openpyxl.readthedocs.io) (MIT). Not affiliated with Blizzard Entertainment or Warcraft Logs.
