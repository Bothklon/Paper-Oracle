# ตำหนักแก้กรรม · Karma Clinic (Paper Oracle)

A one-handed, portrait paper-cut shopkeeper game. You play a street fortune teller. Each customer is four beats:

1. **Inspect** — flip 3 cards (good / neutral / bad) and tap the blinking spots for hidden tells. A ribbon shows what this queue's cards actually do.
2. **Read** — tell the truth (merit +3), flatter (fee + tip), or scare them (no fee).
3. **Decide** — after seeing their face: **Offer a Charm** (drawer → charm → 1x / 2x / 4x → ring the bell, or let go) or **End Here** (no stock spent, no sale risk).
4. **Close the shrine** — rent, then a 2–3 post netizen feed that roasts what you actually did today.

Card effects: **good** → truth gives merit +1 / exposure −2 extra and a matching charm closes +10%; **neutral** → standard numbers; **bad** → scare-then-sell closes +15% but a sale adds +5 exposure, and truth to a fragile heart earns nothing.

16 customers. Seven come back in **chapters** (2 for the newcomers, 3 for the long arcs Meow / Kong / Nat) and react to what you did last time, your merit and your exposure. Nobody returns on consecutive days.

- **Play:** serve the folder over HTTP (GitHub Pages works as-is), e.g. `python3 -m http.server` → http://localhost:8000
- **Rule tests:** `node tools/test-rules.js` (no dependencies)
- **Balance:** `node tools/simulate.js 200` — ending rates per bot strategy (honest, scaremonger, reckless, mixed, tycoon, cardReader), flags >90% / never-reached
- **Browser QA:** `node tools/qa-browser.js` (needs Playwright) — plays phone + desktop in TH/EN, scans for text leaks, overflow, small touch targets, rapid taps, all endings
- **Claude Code skills:** `.claude/skills/papercut-ui` (art rules) and `.claude/skills/game-qa` (pre-flight checklist)

| File | Role |
| --- | --- |
| `js/engine.js` | State, formulas, day loop, endings (no DOM; also runs in Node) |
| `js/ui.js` | Paper-cut SVG puppets, backdrops, table, overlay sheets |
| `js/audio.js` | Live Web Audio synthesis: chime, paperFlip, clueFound, bell, coin, dramaAlert |
| `js/main.js` | Event routing + localStorage save |
| `data/game_data.json` | Rules, customers + story chapters, charms, tiers, netizen feed, reactions, endings, UI strings (th / en) |
