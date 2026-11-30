# ตำหนักแก้กรรม · Karma Clinic (Paper Oracle)

A one-handed, portrait paper-cut shopkeeper game. You play a street fortune teller: read the cards, spot the customer's hidden tells, then choose to tell the truth, flatter, or scare them into buying a charm.

- **Play:** serve the folder over HTTP (GitHub Pages works as-is), e.g. `python3 -m http.server` → http://localhost:8000
- **Rule tests:** `node tools/test-rules.js` (no dependencies)
- **Balance:** `node tools/simulate.js 200` — ending rates per bot strategy, flags >90% / never-reached
- **Browser QA:** `node tools/qa-browser.js` (needs Playwright) — plays phone + desktop in TH/EN, scans for text leaks, overflow, small touch targets, rapid taps, all endings
- **Claude Code skills:** `.claude/skills/papercut-ui` (art rules) and `.claude/skills/game-qa` (pre-flight checklist)

| File | Role |
| --- | --- |
| `js/engine.js` | State, formulas, day loop, endings (no DOM; also runs in Node) |
| `js/ui.js` | Paper-cut SVG puppets, backdrops, table, overlay sheets |
| `js/audio.js` | Live Web Audio synthesis: chime, paperFlip, clueFound, bell, coin, dramaAlert |
| `js/main.js` | Event routing + localStorage save |
| `data/game_data.json` | Customers, charms, tiers, news, endings, UI strings (th / en) |
