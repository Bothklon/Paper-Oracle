# Karma Clinic: Road Map

The plan for upcoming updates. Ideas come from player feedback and from development.
Every round keeps saves at `SAVE_VERSION = 2` (new fields are optional), ships Thai and English text, keeps the paper-cut style, and passes all 4 checks before release.

## ✅ Live now (4.3)
- 22 customers, with looks that change by story stage
- Daily events and tomorrow's forecast
- 9 charms in a 2-row swipe drawer, plus shop boosts (charity, page ads, alley lookout)
- Result card with run titles, GATE CORP. link, tip jar (PromptPay QR) **(done; no more work planned)**

## ✅ v5.0 เปิดบิลสำเพ็ง (stock up) — Done
Source: Facebook comment: "อยากให้มีเปิดบิลซื้อของมาขายเพิ่มในตำหนัก พวกเครื่องราง"
- **"เปิดบิล x5" button** next to +1 in prep: 5 at once, 15% off cost
- **"ยี่ปั๊วเข้าตำหนัก" box** in prep: one random lot offer per day, good that day only
  - Clearance bill: cheap lot of 4–5 charms, small exposure catch
  - Limited bill: 2–3 limited charms
- **3 limited charms (only from the wholesaler):**

  | Charm | Categories | Cost | Base price | Exposure | Tier | Role |
  |---|---|---|---|---|---|---|
  | อาร์ตทอยปลุกเสก | fame, love | 900 | 8,900 | +12 | 2 | big profit, mid exposure |
  | สีผึ้งเรียกยอดไลฟ์ | money, work | 350 | 2,900 | +5 | 1 | easy close, low exposure |
  | สายสิญจน์ไฟเบอร์ออปติก | luck, health | 1,800 | 15,900 | +16 | 3 | tech joke, pricey |

  (starting numbers; tune with simulate)
- Netizen feed: "รถกระบะสำเพ็งจอดลงลังหน้าตำหนักแต่เช้ามืด ศักดิ์สิทธิ์แน่นอน!"
- ⚠️ Balance: cheaper stock plus lots may push richScammer past its guard, so re-check tycoon/gouger
- 📒 Start recording codex data in meta now (customers met, highest stage, limited charms bought) so v5.3 opens with real history

Facebook angle: answers players' requests directly, faster restocks, new toys for charm sellers

## ✅ v5.1 วิชาอาคม (first set) — Done
- System for buying and swapping table equipment in prep (bought once, owned for good)
- **กระบอกเซียมซี (tier 2):** one re-shake per customer, costs +2% exposure
- **แผนผังลายมือ (tier 2):** tap the category to reveal 1 tell for free
- ⚠️ The table is tight on 390x660: equipment replaces existing buttons, no new rows
- Owned equipment goes in an optional save field

Facebook angle: the table looks and sounds clearly different; easy short clips of the fortune-stick shake

## ✅ v5.2 พิธีกรรมชั้นสูง & มินิเกมเต็มตา — Ready in PR #6
- **หยดเทียนขันน้ำมนต์ (tier 3):** มินิเกมหยดน้ำตาเทียนมุมมองบนลงวงทอง (flatter tip +20/40/65%, close +5/10/16%, พลาดขอบแตก +6% exposure)
- **กงล้อจักรราศีกระดาษ (tier 4):** มินิเกมหมุนกงล้อ 12 หมุด + กดเบรกเล็งดาว (ดาวศุกร์ / ราหู / พระเกตุ) พร้อมฝืนดวง 1.5×
- **หน้าต่างมินิเกมพิธีกรรมเต็มตาครบ 4 โต๊ะ (Paper-Cut Ritual Stage Modal):** อัปเกรดเซียมซี (กดค้างเขย่าลงโซนทอง) และลายมือ (ลากนิ้วตามเส้น 2/3 เส้น · เปิดดวง / จับสายสืบ / เช็กเพดานงบ) พร้อมแอนิเมชันสไตล์ Cozy กระดาษตัดเต็มรูปแบบ
- ⚠️ Riskiest round for balance: simulated buffs stacking with daily events (all strategies verified)

Facebook angle: late-game and Endless content + tactile 4-table ritual mini-games

## ✅ v5.3 สมุดลูกค้า & กระจกแต่งตัวอาจารย์ (Season 5 Finale) — Done
- **Client Codex (สมุดลูกค้า):** profiles of all 22 customers + story stages reached (kept in `meta`, survives new runs)
- Collection of the 8 run titles + 5 ending seals + record of the 3 limited charms bought, with overall `%` tracker
- **Oracle Mirror / แต่งตัวอาจารย์ (Death and Taxes style):** cosmetic-only paper-cut dress-up room (20 pieces across 4 slots: hat/hair, outfit, glasses/accessories, desk trinkets) using self-contained paper-cut SVG, stored in `meta.oracle` (`SAVE_VERSION = 2`)
  - Unlock pieces via run titles / endings / codex milestones + Prep-phase cash buys; zero gameplay buffs so balance stays locked with v5.1–5.2
  - Show the customized oracle on the Result Card and trigger reactive netizen feed banter lines + custom Cozy Web Audio SFX
- Season 5 complete! Next studio focus: **Media Empire** (returning for Paper Oracle **V6** in 1–3 months)

Facebook angle: collectors come back to chase 100%, shareable customized oracle Result Cards, a clean Season 5 finale

## 🔜 v6.0 แขกลับหลังม่าน — 30 ตัวละคร & 5 ตัวละครลับหลังจบเกม *(planned in 1–3 months after Media Empire)*
- **Expand roster from 22 → 30 customers (3×10 grid in Client Codex, zero trailing blanks):**
  - **+3 new regular customers** (pool of 25 in first run so 10-day story arcs still complete cleanly): e.g. ไรเดอร์ดวงชง, โปรแกรมเมอร์ออฟฟิศซินโดรม, แม่ค้าไลฟ์สดยอดตก
  - **+5 secret post-game customers** (unlocked via the 5 ending seals in `meta.seals`, appearing in both **Endless Day 11+** and **new runs** with a guaranteed-queue / unseen-priority weight):
    - `trueGuru` → ศิษย์เอกสำนักคู่แข่ง
    - `richScammer` → จนท.สรรพากรนอกเครื่องแบบ
    - `exposed` → อินฟลูสายแฉ (ใส่หมวกปิดหน้า)
    - `bankrupt` → เจ้าหนี้หน้าโหดสายมู
    - `normal` → อาจารย์เจ้าของตำหนักคนก่อน
- **Story arc continuations:** Add Stage 2–3 arcs for the remaining 5 legacy single-stage customers (น้องฟ้า, เสี่ยเป้ง, ดาราสาวขาลง, แม่ชีปลอม, ชายชุดขาวคิวสุดท้าย) + boost queue weight for active Stage 1→2→3 arcs
- **Art & Codex polish:** Gold-edged wax-seal `???` silhouette cards for the 5 secret guests in Client Codex (separate bonus section so first-run players aren't blocked from 100% base completion, and `glasses_amulet` stays at 22 customers met)
- **Technical & QA guardrails:** Keep `SAVE_VERSION = 2` (100% backward-compatible with v5.3 saves), maintain `>= 48px` clue tap spacing on all new puppets, keep `spy`/`rich`/`broke` tag ratios balanced in `simulate.js 200`, and gather 1–3 months of Season 5 Finale feedback before kickoff

Facebook angle: comeback Season 6 poster teasing 5 gold-sealed mystery silhouettes ("แขกลับ 5 คนหลังจบเกม") to pull returning players back into the shrine

## Release checklist
1. `node tools/test-rules.js`: 0 failed
2. `node tools/simulate.js 200`: honest trueGuru 50–75%, reckless exposed >83%, tycoon richScammer >30%, gouger bankrupt >10%
3. `node tools/qa-browser.js`: "QA: no problems found." (run only one at a time)
4. `node tools/build-single.js`
5. Bump `gameVersion` + `whatsNew` + `version.json`, open a PR, then **Squash and merge**
