# Karma Clinic (Paper Oracle) — สรุประบบ + ผลเทส สำหรับให้ Gemini รีวิว

Commit ล่าสุด: `5495356` (Round 3.6: intro comic + first-visit tutorial) · วันที่รันเทส: 2026-12-05

## 1. ภาพรวมระบบ
เกมแนวตั้ง เล่นมือเดียว สไตล์ paper-cut (HTML/CSS/inline SVG, vanilla JS ไม่มี framework)
ผู้เล่นเป็นหมอดูริมถนน: เปิดไพ่ 3 ใบ → แตะหา "tells" ของลูกค้า → เลือกคำทำนาย (truth / flatter / scare)
→ ดูปฏิกิริยา → เสนอขายเครื่องราง หรือจบการดู → ฟีดชาวเน็ต + ค่าเช่า → อัปเกรด
10 วัน, 5 ฉากจบ (bankrupt, exposed, trueGuru, richScammer, normal) แล้วต่อด้วย endless mode

## 2. โครงสร้างไฟล์
| ไฟล์ | บรรทัด | หน้าที่ |
|---|---|---|
| js/engine.js | 643 | state, สูตรคำนวณ, day loop, ฉากจบ (ไม่มี DOM, รันใน Node ได้) |
| js/ui.js | 968 | หุ่น SVG, ฉากหลัง, โต๊ะ, overlay sheets |
| js/audio.js | 190 | Web Audio สังเคราะห์เสียงสด |
| js/main.js | 262 | event routing, save แบบมีเวอร์ชัน, meta progress, ปลดล็อกเสียง iOS |
| data/game_data.json | 2853 | ลูกค้า 16, เครื่องราง 6, tier 4, ข่าว, ฉากจบ, ข้อความ th/en |
| css/style.css | 566 | สไตล์ |
| tools/test-rules.js | 665 | rule tests (72 เคส) |
| tools/simulate.js + sim-lib.js | 145 | bot จำลองการเล่น 5 กลยุทธ์ |
| tools/qa-browser.js | 394 | Playwright QA (มือถือ/desktop, TH/EN) |

## 3. กติกาหลัก
- ไพ่ดี: คำทำนายจริง merit +1, exposure −2; เครื่องรางที่ตรงกัน +10% โอกาสปิดการขาย
- ไพ่ร้าย: ขายแบบขู่ง่ายขึ้น +15% แต่เสี่ยง +5 exposure ต่อการขาย
- ลูกค้าไม่ซ้ำในวันเดียวกันหรือวันติดกัน; Meow/Kong/Nat มีเนื้อเรื่อง 3 ขั้นที่จำการกระทำ
- Sgt. Pe สลับเป็นตำรวจนอกเครื่องแบบ / ผู้ศรัทธาจริง; ไม่มาวันแรก
- Save: `karmaClinic.save` (มี saveVersion, save เก่าถูกล้างเงียบ ๆ) + `karmaClinic.meta`

## 4. ผลเทส
### 4.1 Rule tests (`node tools/test-rules.js`): **72 passed, 0 failed**
log เต็มอยู่ใน `review/test-rules.log`

### 4.2 Balance simulation (`node tools/simulate.js 200`)
| กลยุทธ์ | bankrupt | exposed | trueGuru | richScammer | normal |
|---|---|---|---|---|---|
| honest | 0% | 0% | 68% | 0% | 32% |
| reckless | 0% | **100%** | 0% | 0% | 0% |
| mixed | 1% | 33% | 0% | 0% | 67% |
| tycoon | 0% | 0% | 0% | 64% | 36% |
| gouger | 35% | 66% | 0% | 0% | 0% |

FLAG: reckless → exposed 100% (ตั้งใจหรือไม่? บอทที่เล่นมั่วโดนจับทุกรอบ)

### 4.3 Browser QA (`node tools/qa-browser.js`)
**QA: no problems found** (exit 0) — เล่นบนมือถือ 390×844, in-app browser 390×660, desktop ทั้ง TH/EN; เช็คข้อความหลุด, overflow, ปุ่มเล็ก/ทับกัน, กดรัว, ลูกค้าทุกคนทุก stage, ทุกฉากจบ

## 5. คำถามที่อยากให้ Gemini ช่วยเช็ค
1. สมดุล: reckless 100% exposed, gouger ไม่มีทางรอด, mixed ไม่ถึง trueGuru/richScammer เลย — เหมาะสมไหม
2. บั๊กตรรกะใน engine.js (สูตร acceptChance, stage ของเนื้อเรื่อง, เงื่อนไขฉากจบ)
3. ความทนทานของ save/load และ migration
4. ประสิทธิภาพ/ความถูกต้องของ UI บนมือถือ (ui.js, style.css)
5. ช่องโหว่ของเทส — มีกรณีไหนยังไม่ได้ทดสอบ
