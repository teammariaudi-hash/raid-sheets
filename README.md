# Raid Sheets for WoW Forever

Open the app: https://teammariaudi-hash.github.io/raid-sheets/

Choose a WoW Forever combat log and get two sheets for the raid:

- **RPB** (Role Performance Breakdown): damage, healing, casts, cooldowns, potions, interrupts and deaths per raider
- **CLA** (Combat Log Analytics): gear, enchants, flasks, food, world buffs and raid buffs

The log is read in your own browser and is never uploaded. *Get link* stores only the finished sheets, as text on dpaste.com, for one year. *Download Excel* gives files that also open in Google Sheets.

## How it works

`worker.js` runs the Python generator in `engine.zip` with [Pyodide](https://pyodide.org). `app.js` shows the result.

Based on the layout of the RPB and CLA sheets by shariva. Item and spell names come from [wago.tools](https://wago.tools). Includes [openpyxl](https://openpyxl.readthedocs.io) (MIT). Not affiliated with Blizzard Entertainment.
