# Karma Clinic (Paper Oracle) — รายละเอียดไฟล์ สำหรับให้ Gemini ดู

เวอร์ชันเกม: `5.3` (version.json) · SAVE_VERSION = 2 · อัปเดตเอกสาร: 2026-12-13
Commit ล่าสุด: `38df162` (cache-bust js/css)

> หมายเหตุ: `review/REPORT.md` และ `review/gemini-bundle.txt` เป็นของเก่า (commit 5495356, เกมยังมี 16 ลูกค้า) — ใช้ไฟล์นี้แทน

## 1. เกมคืออะไร
เกมแนวตั้ง เล่นมือเดียว สไตล์ paper-cut (HTML/CSS/inline SVG + vanilla JS ไม่มี framework, ไม่มี build step ยกเว้น dist)
ผู้เล่นเป็นหมอดูริมถนน: เปิดไพ่ 3 ใบ → แตะหา "tells" ของลูกค้า → เลือกคำทำนาย (truth / flatter / scare) → ดูปฏิกิริยา → เสนอขายเครื่องราง หรือจบการดู → ฟีดชาวเน็ต + ค่าเช่า → ซื้อของ/อัปเกรด
10 วัน, 5 ฉากจบ (bankrupt, exposed, trueGuru, richScammer, normal) แล้วต่อ endless mode
บันทึก: `karmaClinic.save` (run, มี saveVersion) และ `karmaClinic.meta` (ตราประทับ, สถิติ endless, ภาษา, เสียง)

## 2. ไฟล์ทั้งหมด
| ไฟล์ | ขนาด/บรรทัด | หน้าที่ |
|---|---|---|
| `index.html` | 803 บรรทัด | หน้าเกมหลัก โหลด css/js/data |
| `js/engine.js` | 1,365 บรรทัด (59 KB) | state, สูตรคำนวณ, day loop, เงื่อนไขฉากจบ — ไม่มี DOM รันใน Node ได้ (**ไฟล์สำคัญสุดสำหรับเช็คตรรกะ**) |
| `js/ui.js` | 2,281 บรรทัด (168 KB) | หุ่น SVG paper-cut, ฉากหลัง, โต๊ะ, overlay sheets, กระจก/ชุดแต่งตัวอาจารย์ |
| `js/main.js` | 752 บรรทัด (34 KB) | event routing, versioned save + meta, ปลดล็อกเสียง iOS |
| `js/audio.js` | 262 บรรทัด | Web Audio สังเคราะห์เสียงสด (chime, paperFlip, clueFound, bell, coin, dramaAlert) |
| `css/style.css` | 1,430 บรรทัด (79 KB) | สไตล์ทั้งหมด (ออกแบบ 390×844 และ 390×660) |
| `data/game_data.json` | 7,141 บรรทัด (385 KB) | ข้อมูลทั้งหมด th/en (ดูหัวข้อ 3) |
| `dist/karma-clinic.html` | 715 KB | เกมรวมไฟล์เดียว สร้างจาก `tools/build-single.js` |
| `version.json` | 3 บรรทัด | เลขเวอร์ชัน |
| `ROADMAP.md` | 80 บรรทัด | แผนอัปเดต v5.x |
| `README.md` | — | วิธีเล่น/รันเทส/ตารางไฟล์ |
| `tools/test-rules.js` | 1,917 บรรทัด | rule tests ไม่ใช้ dependency |
| `tools/simulate.js` + `sim-lib.js` | 29 + 219 | bot จำลอง 5 กลยุทธ์ เช็คสมดุลฉากจบ |
| `tools/qa-browser.js` | 1,726 บรรทัด | Playwright QA (มือถือ/desktop, TH/EN) |
| `tools/build-single.js` | 22 บรรทัด | รวมเป็น dist ไฟล์เดียว |
| `.claude/skills/papercut-ui`, `game-qa` | — | กฎสไตล์ภาพ + เช็คลิสต์ก่อนปล่อย |
| `review/` | — | ผลรีวิวเก่า, log, screenshot |

## 3. โครงสร้าง `data/game_data.json` (key → จำนวน)
config(21) · rules(6) · shrineTiers(4) · items(12 เครื่องราง) · boosts(3) · tags(7) · **customers(22)** · events(9) · genericNews(37) · newsHandles(6) · endings(5) · ui(th/en) · tableTools(4) · zodiacBuffs(3) · whatsNew(2) · epithets(8) · siamseeSlips(3) · **oracleItems(30 ชุดแต่งตัว)** · epithetHints(8) · sealHints(5)

## 4. กติกาหลัก
- ไพ่ดี: คำทำนายจริง merit +1, exposure −2; เครื่องรางที่ตรงกัน +10% โอกาสปิดการขาย
- ไพ่ร้าย: ขายแบบขู่ง่ายขึ้น +15% แต่เสี่ยง +5 exposure ต่อการขาย
- ลูกค้าไม่ซ้ำในวันเดียวกัน/วันติดกัน; Meow/Kong/Nat มีเนื้อเรื่อง 3 ขั้นที่จำการกระทำ
- v5.0 เปิดบิลสำเพ็ง (ซื้อ x5 ลด 15%, ล็อตรายวัน, เครื่องรางลิมิเต็ด 3 ชิ้น) · v5.1 อุปกรณ์โต๊ะ (เซียมซี, แผนผังลายมือ)

## 5. ผลเทสล่าสุด (รันวันนี้)
- `node tools/test-rules.js` → **145 passed, 0 failed**
- `node tools/simulate.js 100`

| กลยุทธ์ | bankrupt | exposed | trueGuru | richScammer | normal |
|---|---|---|---|---|---|
| honest | 0% | 0% | 65% | 0% | 35% |
| reckless | 0% | **100%** | 0% | 0% | 0% |
| mixed | 3% | 26% | 0% | 0% | 71% |
| tycoon | 0% | 0% | 0% | 49% | 51% |
| gouger | 29% | 71% | 0% | 0% | 0% |

FLAG: reckless → exposed 100%

## 6. สิ่งที่อยากให้ Gemini ช่วยดู
1. ตรรกะใน `js/engine.js`: สูตร acceptChance, stage เนื้อเรื่อง, เงื่อนไขฉากจบ, ผลของบิลสำเพ็ง/ลิมิเต็ดต่อสมดุล
2. สมดุล: reckless 100% exposed, gouger รอดไม่ได้, mixed ไม่ถึง trueGuru/richScammer — เหมาะสมไหม
3. ความทนทานของ save/load/migration (`js/main.js`)
4. ประสิทธิภาพ/ความถูกต้อง UI บนมือถือ (`js/ui.js` ใหญ่สุด 168 KB, `css/style.css`)
5. ช่องโหว่ของเทสใน `tools/test-rules.js`

## 7. ไฟล์ที่ควรส่งให้ Gemini (เรียงตามความสำคัญ)
`review/FILE-DETAILS.md` → `js/engine.js` → `data/game_data.json` (config, rules, customers) → `js/main.js` → `tools/test-rules.js` → `js/ui.js` (ถ้าต้องการรีวิว UI)
