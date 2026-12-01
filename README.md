# ตำหนักแก้กรรม · Karma Clinic (Paper Oracle)

A one-handed, portrait paper-cut shopkeeper game. You play a street fortune teller: read the cards, spot the customer's hidden tells, choose to tell the truth, flatter, or scare them — then pitch a charm or end the visit.

**Loop:** flip 3 cards → tap tells → pick a reading → watch the reaction → *pitch a charm* or *end the visit* → netizen feed + rent → restock / upgrade. 10 days, 5 endings, then endless mode.

- **Cards matter:** good cards boost honest readings (merit +1, exposure −2) and matching charms (+10% to close); bad cards make scare-selling easier (+15%) but riskier (+5 exposure on a sale).
- **16 customers**, no repeats within a day or on back-to-back days. Meow, Kong and Nat are regulars with 3-stage stories that remember what you did; the four newcomers come back once with a follow-up. Sgt. Pe alternates between undercover cop and true believer.
- **Netizen feed** roasts what actually happened today (4x rip-offs, all-honest days, dodged spies, no sales...).
- **Saves:** `karmaClinic.save` (run, carries `saveVersion`; outdated saves are cleared quietly) and `karmaClinic.meta` (wax-seal collection, endless records, language, sound — kept across runs).

- **Play:** serve the folder over HTTP (GitHub Pages works as-is), e.g. `python3 -m http.server` → http://localhost:8000
- **Rule tests:** `node tools/test-rules.js` (no dependencies)
- **Balance:** `node tools/simulate.js 200` — ending rates per bot strategy (honest, reckless, mixed, careful hustler, gouger), flags >90% / never-reached
- **Browser QA:** `node tools/qa-browser.js` (needs Playwright) — plays phone (390×844), short in-app browser (390×660) and desktop in TH/EN; scans for text leaks, overflow, small or overlapping touch targets, clue tags under the bubble, rapid taps, every customer at every story stage, all endings
- **Claude Code skills:** `.claude/skills/papercut-ui` (art rules) and `.claude/skills/game-qa` (pre-flight checklist)

| File | Role |
| --- | --- |
| `js/engine.js` | State, formulas, day loop, endings (no DOM; also runs in Node) |
| `js/ui.js` | Paper-cut SVG puppets, backdrops, table, overlay sheets |
| `js/audio.js` | Live Web Audio synthesis: chime, paperFlip, clueFound, bell, coin, dramaAlert |
| `js/main.js` | Event routing, versioned save + meta progress, iOS audio unlock |
| `data/game_data.json` | Customers, charms, tiers, news, endings, UI strings (th / en) |
