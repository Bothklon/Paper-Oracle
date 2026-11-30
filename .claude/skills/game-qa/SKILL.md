---
name: game-qa
description: Run automated gameplay QA, bug scanning, balance verification, and mobile/desktop visual checks before reporting a build or opening a PR.
---

# Game QA Pre-Flight Checklist

Run through every applicable step below **before** summarizing work or declaring a task complete.

## 1. Logic & Data Integrity
- Run all unit/rule tests (e.g., `node tools/test-rules.js`) and confirm 100% pass.
- Validate all JSON data files (`data/*.json`): check for missing `th`/`en` keys, broken IDs, or null fields.
- If a balance simulator exists (`tools/simulate.js`), run at least 100–200 runs and flag any mechanic with extreme win/loss rates (0% or >90%).

## 2. Runtime & String Leak Scan
- Check all end screens, modals, and dynamic templates to ensure **`undefined`**, **`NaN`**, **`null`**, or raw template keys never render on screen.
- Verify tutorial/practice modes do not accidentally trigger achievements, save corruption, or leaderboard entries.
- Test fast-forward/skip actions and rapid button clicks to ensure animations, audio, or state locks do not freeze the game.

## 3. Viewport & Usability Check (Desktop + Mobile)
- Test at **Mobile Portrait (390×844)** and **Desktop (1280×800)**.
- Confirm zero horizontal overflow, no clipped modals/buttons, and touch targets are comfortably tappable (`>= 44px`).
- Confirm text contrast is readable on all paper/colored surfaces (especially disabled/locked cards and charts).

## 4. Concise Report Format
Report results directly without fluff:
1. **Changed Files:** Bullet list of modified/added files.
2. **Test Results:** Pass/fail counts + key simulation numbers (if applicable).
3. **Bugs Found & Fixed:** Any `undefined`, layout overflow, or contrast issues caught during QA.
4. **Remaining Risks:** Honest note on anything that still requires human playtesting.
