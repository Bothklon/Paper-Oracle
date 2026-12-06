# Karma Clinic: Road Map

The plan for upcoming updates. Ideas come from player feedback and from development.
Every round keeps saves at `SAVE_VERSION = 2`, ships Thai and English text, keeps the paper-cut style, and passes all 4 checks before release.

## ✅ Live now (4.3)
- 22 customers, with looks that change by story stage
- Daily events and tomorrow's forecast
- 9 charms in a 2-row swipe drawer, plus shop boosts (charity, page ads, alley lookout)
- Result card with run titles, GATE CORP. link, tip jar (PromptPay QR)

## 🔜 Next (4.4): "เปิดบิล" stock-up update
Source: Facebook comment from a player who came back to try 4.3: "อยากให้มีเปิดบิลซื้อของมาขายเพิ่มในตำหนัก พวกเครื่องราง"

> ⚠️ First ask what the player meant: buying in bulk at a wholesale price, or more kinds of charms to sell? Then set priorities.

1. **"เปิดบิล x5" button** next to +1 in prep: 5 at once, 15% off (small, quick to build)
   - Re-check balance: cheaper stock means more profit, which can push richScammer past its guard
2. **"ยี่ปั๊วเข้าตำหนัก" (wholesaler visit)**: one random offer per day in prep, good that day only
   - **Clearance bill:** half price for 4–5 charms, but each sale adds a little exposure
   - **Limited bill:** charms not in the normal list (e.g. blessed art toy, live-view boosting wax, VIP graded stone necklace), 2–3 pieces for one round
   - Netizen feed line, e.g. "รถกระบะสำเพ็งจอดลงลังหน้าตำหนักแต่เช้ามืด ศักดิ์สิทธิ์แน่นอน!"
3. **More regular charm types:** if the player meant variety rather than bulk

## 💡 Idea bank (not scheduled)
- Gather 1–2 days of feedback after each post before starting the next round
- Watch tips and bug reports after 4.3

## Release checklist
1. `node tools/test-rules.js`: 0 failed
2. `node tools/simulate.js 200`: honest trueGuru 50–75%, reckless exposed >83%, tycoon richScammer >30%, gouger bankrupt >10%
3. `node tools/qa-browser.js`: "QA: no problems found." (run only one at a time)
4. `node tools/build-single.js`
5. Bump `gameVersion` + `whatsNew` + `version.json`, open a PR, then **Squash and merge**
