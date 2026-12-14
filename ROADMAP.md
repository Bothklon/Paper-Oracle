# Paper Oracle: Road Map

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

## ✅ v1.6 แขกลับหลังม่าน — Big Patch (ต่อจาก v5.3 · มาตรฐานเลขเวอร์ชัน v1.x) — Ready for QA
> **มาตรฐานเลขเวอร์ชัน:** ปรับใช้ Semantic Versioning (`v1.x` สำหรับแพตช์ฟีเจอร์และเนื้อหา โดย `v1.6` ต่อจาก `v5.3` และสงวน `v2.0` ไว้สำหรับการยกเครื่องกราฟิกครั้งใหญ่) คง `SAVE_VERSION = 2` รองรับเซฟเก่า v4.3–v5.3 ครบ 100%

- **ชุดใหญ่ 5 ฟีเจอร์เดิมที่รวมใน v1.6:**
  - **ตัวนับคนเล่น (`PR #11`):** นับจำนวนผู้เล่น, รอบที่เริ่ม และรอบที่จบแบบไม่ระบุตัวตนบนหน้าเว็บจริง
  - **หน้าจอวันแรกเล่นง่าย:** Spotlight โฟกัสทีละจุด 3 ขั้น + ปุ่มทำนายแยกสีพร้อมไอคอน + ปรับคำศัพท์กลางทั้งเกมให้ตรงกัน (เก็บกวาดคำเก่าครบทั้งหมวดพิธีกรรม, `events[]` และ `cause_*`)
  - **แขกรับเชิญ Crossover 5 ตัวจาก "หอนี้มีเรื่อง":** ป้าต้อย, หมอต้น, น้องลดา ผีห้อง 404, อาจารย์คง และคุณหนูแพร
  - **ย้ายเซฟข้ามเครื่อง + กันแก้เซฟ 2 ชั้น:** รหัสเซฟพกพา `PO2...` + ลายเซ็น `.sig` + ตรวจขอบเขตค่า + ป้ายเตือนเมื่อเซฟถูกแก้
  - **ระบบสอน 4 อุปกรณ์พิธีกรรม + โหมดลัด:** แถบสอนสั้นครั้งแรกเฉพาะโต๊ะที่เพิ่งเปิด + ปุ่ม "โหมดลัด" + อัปเดตคู่มือ `?`
- **แขกลับหลังม่าน (35 ตัวละคร = 30 ปกติ + 5 แขกลับหลังจบเกม):**
  - **+3 ลูกค้าทั่วไปใหม่** (รวมกับ 27 ตัวเดิมเป็น 30 ตัว เรียงตาราง 3×10 ในสมุดลูกค้าพอดี): พี่บอย ไรเดอร์ดวงชง (`boy_rider`), น้องปลื้ม เด็กจบใหม่เรซูเม่โดนดอง (`pluem_grad`), พี่นุ๊ก เทรนเนอร์ฟิตเนสอกหัก (`nook_trainer`)
  - **+5 แขกลับหลังจบเกม** (`secret: true`, ปลดล็อก 1-ต่อ-1 จาก 5 ตราฉากจบใน `meta.seals`, โผล่ได้ทั้ง **Endless Day 11+** และ **รอบใหม่**, ห้ามโผล่เป็นคิวแรกวันแรก, มีป้ายและเสียงเปิดม่านเฉพาะตัว):
    - `trueGuru` → คุณปิ่น ศิษย์เอกสำนักคู่แข่ง (`sec_rival_disciple`)
    - `richScammer` → ผอ.ศักดิ์ ตรวจบัญชีพิเศษ (`sec_tax_chief`)
    - `exposed` → โค้ดเนม 'เค' อินฟลูสายแฉ (`sec_masked_exposor`)
    - `bankrupt` → เฮียชัย เจ้าหนี้สายมู (`sec_debt_boss`)
    - `normal` → อาจารย์บุญ เจ้าของตำหนักเดิม (`sec_old_master`)
  - **เนื้อเรื่องต่อ Stage 2–3 ของ 5 ตัวละครเก่า:** น้องฟ้า (S2–S3, `regular: true`), แม่ชีปลอม (S2–S3, `regular: true`), เสี่ยเป้ง (S2), ดาราสาวขาลง (S2) และชายชุดขาวคิวสุดท้าย (S2 โผล่เฉพาะตอนกลับมาเจอใน Endless Day 11+ โดยคงกติกา 10 วันแรกครบ)
  - **งานศิลป์กระดาษตัดและสมุดลูกค้า (Codex):** เติมชิ้นส่วน `3 acc` + `8 prop` + `2 <symbol>` พร้อมหมวดการ์ดขี้ผึ้งทอง `???` แยกด้านล่างตาราง 30 ตัว รองรับครบ 3 สถานะ (ล็อก / ปลดล็อกตรารอแวะมา / เจอตัวจริงแล้ว) โดยคง `glasses_amulet` ที่ 22 คน

## 🔜 v2.0 (อนาคต) — ยกเครื่องกราฟิกใหญ่ทั้งเกม
- สงวนเลข `v2.0` ไว้สำหรับการยกเครื่องงานศิลป์/กราฟิกชุดใหญ่ทั้งเกมในอนาคต

Facebook angle: comeback event "v1.6 แขกลับหลังม่าน" ครบทั้ง Crossover 5 ตัวจากหอนี้มีเรื่อง + ย้ายเซฟ + 5 เงาแขกลับหลังจบเกมขี้ผึ้งทองดึงคนเก่ากลับมาปลดล็อกให้ครบ 35 ตัว

## Release checklist
1. `node tools/test-rules.js`: 0 failed
2. `node tools/simulate.js 200`: honest trueGuru 50–75%, reckless exposed >83%, tycoon richScammer >30%, gouger bankrupt >10%
3. `node tools/qa-browser.js`: "QA: no problems found." (run only one at a time)
4. `node tools/build-single.js`
5. Bump `gameVersion` + `whatsNew` + `version.json`, open a PR, then **Squash and merge**
