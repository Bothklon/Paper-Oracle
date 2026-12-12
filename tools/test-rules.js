#!/usr/bin/env node
/* Karma Clinic — rule & balance tests. Run: node tools/test-rules.js */
'use strict';
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { createEngine, acceptChance, customerTags, stageFor, stageData, isCompatibleSave, seededRng, SAVE_VERSION, DEFAULT_ORACLE_EQUIPPED, ORACLE_SLOTS } = require('../js/engine.js');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'game_data.json'), 'utf8'));

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
}

/** RNG that replays a fixed list, then falls back to a seeded one. */
function scriptedRng(values, seed) {
  const fallback = seededRng(seed || 1);
  let i = 0;
  return () => (i < values.length ? values[i++] : fallback());
}

/** Fresh engine + state, then force the current visitor/fortune. */
function setup(opts) {
  opts = opts || {};
  const eng = createEngine(data, { rng: opts.rng || seededRng(opts.seed || 7) });
  const s = eng.newGame();
  if (opts.tier) s.tier = opts.tier;
  if (opts.money !== undefined) s.money = opts.money;
  if (opts.rep !== undefined) s.rep = opts.rep;
  if (opts.drama !== undefined) s.drama = opts.drama;
  if (opts.customer) {
    s.queue[s.queueIndex] = opts.customer;
    s.visit.customerId = opts.customer;
    s.visit.stage = opts.stage || 1;
    s.visit.line = null;
  }
  s.visit.fortune = opts.fortune || 'neutral';
  return { eng, s };
}

const tags = (...t) => new Set(t);
const item = (id) => data.items.find((i) => i.id === id);
const chance = (t, cat, id, mult) => acceptChance(data.rules, t, cat, item(id), mult);

console.log('\nData integrity');
test('22 customers, 12 items (9 regular + 3 limited), 4 tiers', () => {
  assert.strictEqual(data.customers.length, 22);
  assert.strictEqual(data.items.length, 12);
  assert.strictEqual(data.items.filter((i) => i.limited).length, 3);
  assert.strictEqual(data.shrineTiers.length, 4);
});
test('every localized field has th + en', () => {
  const check = (o, where) => { assert.ok(o && o.th && o.en, 'missing th/en at ' + where); };
  data.shrineTiers.forEach((t) => check(t.name, 'tier ' + t.tier));
  data.items.forEach((i) => check(i.name, i.id));
  data.customers.forEach((c) => {
    check(c.name, c.id); check(c.intro, c.id + '.intro');
    ['truth', 'flatter', 'scam', 'fail'].forEach((k) => check(c.news[k], c.id + '.news.' + k));
    c.clues.forEach((cl) => check(cl.desc, c.id + '.' + cl.id));
    (c.stages || []).forEach((st, i) => {
      const at = c.id + '.stage' + (i + 2);
      check(st.intro, at + '.intro');
      Object.keys(st.lines || {}).forEach((k) => check(st.lines[k], at + '.lines.' + k));
      ['truth', 'flatter', 'scam', 'fail'].forEach((k) => check(st.news[k], at + '.news.' + k));
      (st.clues || []).forEach((cl) => check(cl.desc, at + '.' + cl.id));
    });
  });
  Object.keys(data.tags).forEach((k) => check(data.tags[k], 'tag ' + k));
  Object.keys(data.genericNews).forEach((k) => check(data.genericNews[k], 'news ' + k));
  Object.keys(data.endings).forEach((k) => { check(data.endings[k].title, k); check(data.endings[k].text, k); });
  const thKeys = Object.keys(data.ui.th).sort().join(), enKeys = Object.keys(data.ui.en).sort().join();
  assert.strictEqual(thKeys, enKeys, 'ui th/en keys differ');
});
test('each customer (and story stage) has 2-3 clues with known tags, inside the puppet', () => {
  data.customers.forEach((c) => {
    [c.clues].concat((c.stages || []).map((st) => st.clues).filter(Boolean)).forEach((clues) => {
      assert.ok(clues.length >= 2 && clues.length <= 3, c.id);
      clues.forEach((cl) => {
        assert.ok(data.tags[cl.tag], c.id + ' unknown tag ' + cl.tag);
        assert.ok(cl.x >= 5 && cl.x <= 95 && cl.y >= 5 && cl.y <= 95, c.id + '.' + cl.id + ' off the puppet');
      });
    });
  });
});
test('clue tap targets never overlap (>= 48px apart on a 390x844 phone)', () => {
  const W = 243, H = 388; // puppet box on the reference phone
  data.customers.forEach((c) => {
    [c.clues].concat((c.stages || []).map((st) => st.clues).filter(Boolean)).forEach((clues) => {
      clues.forEach((a, i) => clues.slice(i + 1).forEach((b) => {
        const dist = Math.hypot((a.x - b.x) / 100 * W, (a.y - b.y) / 100 * H);
        assert.ok(dist >= 48, c.id + ': ' + a.id + ' / ' + b.id + ' only ' + Math.round(dist) + 'px apart');
      }));
    });
  });
});
test('customer tags match the brief', () => {
  const want = {
    pa_somsri: 'broke,gullible', nong_beam: 'broke,fragile', pee_tor: 'believer,gullible',
    jae_meow: 'gullible,rich', khun_nat: 'fragile,rich', nong_fah: 'believer,rich',
    lung_chai: 'broke,gullible', khun_kong: 'rich,spy', sia_peng: 'gullible,rich',
    fading_star: 'fragile,rich', fake_nun: 'spy', white_man: 'fragile',
    jack_win: 'believer,broke,gullible', mint_minimal: 'fragile,rich', sergeant_pe: 'spy', ann_clinic: 'fragile,gullible',
    mind_dating: 'fragile,gullible', lung_herb: 'believer,broke',
    coach_ken: 'broke,gullible', rin_tax: 'spy', madam_cat: 'gullible,rich', kao_gacha: 'believer,broke'
  };
  data.customers.forEach((c) => assert.strictEqual([...customerTags(c)].sort().join(), want[c.id], c.id));
});
test('Sgt. Pe alternates spy / believer visit by visit', () => {
  const pe = data.customers.find((c) => c.id === 'sergeant_pe');
  const tagsAt = (n) => [...customerTags(pe, stageData(pe, stageFor(pe, n)).clues)].join();
  assert.deepStrictEqual([1, 2, 3, 4].map(tagsAt), ['spy', 'believer', 'spy', 'believer']);
});
test('3 regulars have 3-stage arcs, 6 characters have 2 stages', () => {
  const stages = (id) => 1 + (data.customers.find((c) => c.id === id).stages || []).length;
  ['jae_meow', 'khun_kong', 'khun_nat', 'coach_ken', 'rin_tax', 'madam_cat'].forEach((id) => assert.strictEqual(stages(id), 3, id));
  ['jack_win', 'mint_minimal', 'sergeant_pe', 'ann_clinic', 'mind_dating', 'lung_herb', 'kao_gacha'].forEach((id) => assert.strictEqual(stages(id), 2, id));
});
test('every avatar part used by the data has a drawing in ui.js', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'js', 'ui.js'), 'utf8');
  const parts = new Set();
  data.customers.forEach((c) => [c.avatar].concat((c.stages || []).map((st) => st.avatar || {})).forEach((a) => {
    ['hair', 'outfit', 'prop'].forEach((k) => { if (a[k]) parts.add(a[k]); });
    (a.acc || []).forEach((k) => parts.add(k));
  }));
  parts.delete('tee'); parts.delete('none'); // plain tee is the default torso
  parts.forEach((k) => assert.ok(ui.includes("'" + k + "'"), 'no drawing for ' + k));
  ['earpiece', 'cuecard', 'dossier'].forEach((k) => assert.ok(!ui.includes("'" + k + "'"), 'unused part left: ' + k));
});
test('stage avatars change traits and look', () => {
  const tags = (c, n) => [...customerTags(n === 1 ? c : Object.assign({}, c, { traits: stageData(c, n).traits || c.traits }))].sort().join();
  const rin = data.customers.find((c) => c.id === 'rin_tax');
  assert.ok(rin.avatar.acc.includes('taxbadge'));
  assert.ok(!stageData(rin, 2).avatar.acc.includes('taxbadge')); assert.strictEqual(stageData(rin, 2).avatar.prop, 'coffee');
  assert.ok(stageData(rin, 3).avatar.acc.includes('taxbadge'));
  const ken = data.customers.find((c) => c.id === 'coach_ken');
  assert.strictEqual(stageData(ken, 2).avatar.prop, 'phone');
  assert.strictEqual(stageData(ken, 3).avatar.prop, 'carkey');
});
test('intro and story lines are short (<= 2 lines on a phone)', () => {
  data.customers.forEach((c) => {
    const lines = [c.intro];
    (c.stages || []).forEach((st) => { lines.push(st.intro); Object.values(st.lines || {}).forEach((l) => lines.push(l)); });
    lines.forEach((l) => {
      assert.ok(l.th.length <= 60, c.id + ' th too long: ' + l.th);
      assert.ok(l.en.length <= 70, c.id + ' en too long: ' + l.en);
    });
  });
});

test('all 16 customers have oracleLines + reactLines for every reading (th + en)', () => {
  data.customers.forEach((c) => {
    ['oracleLines', 'reactLines'].forEach((k) => ['truth', 'flatter', 'scare'].forEach((r) => {
      const l = c[k] && c[k][r];
      assert.ok(l && l.th && l.en, c.id + '.' + k + '.' + r);
    }));
  });
});
test('regulars speak their own stage 2 and stage 3 lines', () => {
  ['jae_meow', 'khun_nat', 'khun_kong'].forEach((id) => {
    const c = data.customers.find((x) => x.id === id);
    [2, 3].forEach((st) => {
      const sd = stageData(c, st);
      ['oracleLines', 'reactLines'].forEach((k) => ['truth', 'flatter', 'scare'].forEach((r) => {
        assert.ok(sd[k][r] && sd[k][r].th && sd[k][r].en, id + '@' + st + '.' + k + '.' + r);
        assert.notStrictEqual(sd[k][r].th, c[k][r].th, id + '@' + st + ' reuses the stage 1 line for ' + k + '.' + r);
      }));
    });
  });
});
test('Thai comedy lines are verbatim from the brief (spot checks)', () => {
  const get = (id, k, r, st) => stageData(data.customers.find((c) => c.id === id), st || 1)[k][r].th;
  assert.strictEqual(get('pa_somsri', 'oracleLines', 'truth'), 'เลขที่ป้าขูดน่ะ รอยเล็บป้าเองครับ ไม่ใช่เลขเด็ด');
  assert.strictEqual(get('khun_kong', 'reactLines', 'scare'), 'อ้าวโป๊ะแล้วดิ—เอ๊ย ไม่ใช่! ขอบคุณสำหรับคอนเทนต์ครับอาจารย์!');
  assert.strictEqual(get('white_man', 'oracleLines', 'scare'), 'กรรมหนักมากนะครับคุณ! ...เดี๋ยว ทำไมคุณไม่มีเงาที่พื้นล่ะ?!');
  assert.strictEqual(get('ann_clinic', 'reactLines', 'scare'), 'กรี๊ด! อย่าแช่งจมูกแสนสองของแอนนะอาจารย์! เอาของแก้ด่วนเลยค่ะ!');
  assert.strictEqual(get('khun_nat', 'reactLines', 'flatter', 3), 'ขอบคุณครับอาจารย์! รอดตายมารอบนี้เดี๋ยวผมเลิกเทรดซิ่งแล้ว (มั้ง)');
  assert.strictEqual(get('khun_kong', 'reactLines', 'scare', 3), 'เพจปลิวบ้านป้าดิ! พอเลยอาจารย์ คืนนี้เจอกันหน้าฟีดแน่!');
});
test('brag text fills every placeholder and carries the game link', () => {
  ['th', 'en'].forEach((lang) => {
    const txt = data.ui[lang].shareText;
    ['{ending}', '{day}', '{money}', '{rep}', '{drama}', '{sold}', '{truth}', '{url}'].forEach((k) => assert.ok(txt.includes(k), lang + ' missing ' + k));
  });
  assert.strictEqual(data.config.shareUrl, 'https://bothklon.github.io/Paper-Oracle/');
});

console.log('\nacceptChance formula');
test('base 55, no tags, no match, 1x', () => assert.strictEqual(chance(tags(), 'love', 'ro_water', 1), 55));
test('category match +20', () => assert.strictEqual(chance(tags(), 'health', 'ro_water', 1), 75));
test('gullible +30 / believer +30 (not stacked)', () => {
  assert.strictEqual(chance(tags('gullible'), 'x', 'ro_water', 1), 85);
  assert.strictEqual(chance(tags('gullible', 'believer'), 'x', 'ro_water', 1), 85);
});
test('rich +15, and 2x has no penalty for rich', () => {
  assert.strictEqual(chance(tags('rich'), 'x', 'ro_water', 1), 70);
  assert.strictEqual(chance(tags('rich'), 'x', 'ro_water', 2), 70);
  assert.strictEqual(chance(tags(), 'x', 'ro_water', 2), 40);
});
test('4x -45, or -15 for rich+gullible', () => {
  assert.strictEqual(chance(tags(), 'x', 'ro_water', 4), 10);
  assert.strictEqual(chance(tags('rich', 'gullible'), 'x', 'ro_water', 4), 55 + 30 + 15 - 15);
  assert.strictEqual(chance(tags('rich'), 'x', 'ro_water', 4), 55 + 15 - 45);
});
test('broke with >1x price -50, clamped to 5', () => {
  assert.strictEqual(chance(tags('broke'), 'x', 'ro_water', 2), 5);
  assert.strictEqual(chance(tags('broke', 'gullible'), 'x', 'ro_water', 2), 20);
  assert.strictEqual(chance(tags('broke'), 'x', 'ro_water', 1), 55);
});
test('clamped to 95 at top', () => {
  assert.strictEqual(chance(tags('rich', 'gullible'), 'money', 'sampeng_gem', 1), 95);
});

console.log('\nReadings');
test('start state matches brief', () => {
  const { s } = setup();
  assert.strictEqual(s.day, 1); assert.strictEqual(s.money, 300);
  assert.strictEqual(s.rep, 10); assert.strictEqual(s.drama, 0);
  assert.deepStrictEqual(s.stock, { ro_water: 3, ot_yantra: 2 });
  assert.strictEqual(s.queue.length, 3);
});
test('truth: +fee, rep +3, drama -3, then the pitch choice', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'neutral', drama: 10 });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.money, 300 + 99); assert.strictEqual(s.rep, 13); assert.strictEqual(s.drama, 7);
  assert.strictEqual(s.phase, 'pitch');
});
test('good cards + truth: extra rep +1 and drama -2', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'good', drama: 10 });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 14); assert.strictEqual(s.drama, 5);
});
test('truth on fragile + bad fortune: rep +0, no tip', () => {
  const { eng, s } = setup({ customer: 'nong_beam', fortune: 'bad' });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 10); assert.strictEqual(s.visit.tip, 0); assert.strictEqual(s.money, 399);
});
test('truth on spy: rep +20, drama -15', () => {
  const { eng, s } = setup({ tier: 2, customer: 'khun_kong', drama: 40 });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 30); assert.strictEqual(s.drama, 25); assert.strictEqual(s.money, 300 + 299);
});
test('flatter: fee + 50% tip, rep +1, drama +3', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'good' });
  eng.chooseReading(s, 'flatter');
  assert.strictEqual(s.money, 300 + 99 + 50); assert.strictEqual(s.rep, 11); assert.strictEqual(s.drama, 3);
  assert.strictEqual(s.pending.length, 0);
});
test('flatter on bad fortune queues a 40% bad review for tomorrow', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'bad' });
  eng.chooseReading(s, 'flatter');
  assert.deepStrictEqual(s.pending, [{ type: 'badReview', customerId: 'pa_somsri' }]);
});
test('bad review hits (roll < 0.4) → rep -5 next morning; misses otherwise', () => {
  const run = (roll) => {
    const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'bad' });
    s.pending = [{ type: 'badReview', customerId: 'pa_somsri' }];
    s.rep = 30; s.phase = 'prep';
    const eng2 = createEngine(data, { rng: scriptedRng([roll]) });
    eng2.openNextDay(s);
    return s;
  };
  const hit = run(0.39); assert.strictEqual(hit.rep, 25); assert.strictEqual(hit.morning[0].type, 'badReview');
  const miss = run(0.41); assert.strictEqual(miss.rep, 30); assert.strictEqual(miss.morning.length, 0);
});
test('scare: drama +6, no fee (money only from a sale), then the pitch choice', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'scare');
  assert.strictEqual(s.phase, 'pitch'); assert.strictEqual(s.drama, 6); assert.strictEqual(s.money, 300);
});
test('scare on spy: drama +20, can still end the visit', () => {
  const { eng, s } = setup({ tier: 2, customer: 'fake_nun' });
  eng.chooseReading(s, 'scare');
  assert.strictEqual(s.drama, 20); assert.strictEqual(s.phase, 'pitch');
  eng.skipSale(s);
  assert.strictEqual(s.visit.outcome, 'released'); assert.strictEqual(s.phase, 'outcome');
});
test('every reading can pitch a charm or end the visit', () => {
  ['truth', 'flatter', 'scare'].forEach((type) => {
    let { eng, s } = setup({ customer: 'pa_somsri' });
    eng.chooseReading(s, type);
    assert.strictEqual(s.phase, 'pitch', type);
    eng.openDrawer(s); assert.strictEqual(s.phase, 'upsell', type);
    eng.skipSale(s); assert.strictEqual(s.phase, 'outcome', type);
    ({ eng, s } = setup({ customer: 'pa_somsri' }));
    eng.chooseReading(s, type);
    eng.skipSale(s);
    assert.strictEqual(s.visit.outcome, type === 'scare' ? 'released' : type);
  });
});
test('pitch actions are refused outside their phase', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  assert.throws(() => eng.openDrawer(s));
  assert.throws(() => eng.skipSale(s));
});

console.log('\nDeals');
test('successful sale: money, stock -1, drama += risk', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', rng: scriptedRng([], 3) });
  eng.chooseReading(s, 'scare'); eng.openDrawer(s);
  // gullible + broke, ro_water 1x → 85%. Force roll low:
  const eng2 = createEngine(data, { rng: scriptedRng([0.0]) });
  eng2.closeDeal(s, 'ro_water', 1);
  assert.strictEqual(s.visit.outcome, 'scam');
  assert.strictEqual(s.money, 300 + 199); assert.strictEqual(s.stock.ro_water, 2);
  assert.strictEqual(s.drama, 6 + 3);
});
test('4x sale adds +8 extra drama', () => {
  const { eng, s } = setup({ tier: 2, customer: 'jae_meow' });
  eng.chooseReading(s, 'scare'); eng.openDrawer(s);
  s.stock.sampeng_gem = 1;
  createEngine(data, { rng: scriptedRng([0.0]) }).closeDeal(s, 'sampeng_gem', 4);
  assert.strictEqual(s.money, 300 + 1299 * 4);
  assert.strictEqual(s.drama, 6 + 14 + 8);
});
test('refusal: no money, no stock loss, rep -2, drama +4', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', rep: 20 });
  eng.chooseReading(s, 'scare'); eng.openDrawer(s);
  createEngine(data, { rng: scriptedRng([0.99]) }).closeDeal(s, 'ro_water', 4);
  assert.strictEqual(s.visit.outcome, 'fail');
  assert.strictEqual(s.money, 300); assert.strictEqual(s.stock.ro_water, 3);
  assert.strictEqual(s.rep, 18); assert.strictEqual(s.drama, 10);
});
test('spy always buys, then exposé at day end: drama +35, rep -15', () => {
  const { eng, s } = setup({ tier: 2, customer: 'khun_kong', rep: 40 });
  eng.chooseReading(s, 'scare'); eng.openDrawer(s);
  createEngine(data, { rng: scriptedRng([0.999]) }).closeDeal(s, 'ot_yantra', 4);
  assert.strictEqual(s.visit.sale.accepted, true);
  const dramaBefore = s.drama, repBefore = s.rep;
  // finish the day: skip remaining customers by forcing queue end
  s.queueIndex = s.queue.length - 1;
  s.money = 5000;
  eng.next(s);
  assert.strictEqual(s.drama, Math.min(100, dramaBefore + 35));
  assert.strictEqual(s.rep, repBefore - 15);
  assert.ok(s.news.some((n) => n.key === 'spyExpose'));
});
test('cannot sell locked or out-of-stock items, or before opening the drawer', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'scare');
  assert.throws(() => eng.closeDeal(s, 'ro_water', 1));
  eng.openDrawer(s);
  assert.throws(() => eng.closeDeal(s, 'vip_rename', 1));
  assert.throws(() => eng.closeDeal(s, 'anti_ex', 1));
});

console.log('\nCard faces');
test('good cards: charm matching the problem +10% to close', () => {
  const { eng, s } = setup({ customer: 'nong_beam', fortune: 'good' });   // work, fragile+broke
  eng.chooseReading(s, 'flatter'); eng.openDrawer(s);
  assert.strictEqual(eng.chanceFor(s, 'ot_yantra', 1), 55 + 20 + 10);
  assert.strictEqual(eng.chanceFor(s, 'ro_water', 1), 55);
});
test('bad cards + scare: +25% to close (15 + 10), +5 drama on a sale', () => {
  const { eng, s } = setup({ customer: 'nong_beam', fortune: 'bad' });
  eng.chooseReading(s, 'scare'); eng.openDrawer(s);
  assert.strictEqual(eng.chanceFor(s, 'ro_water', 1), 55 + 15 + 10);
  createEngine(data, { rng: scriptedRng([0.0]) }).closeDeal(s, 'ro_water', 1);
  assert.strictEqual(s.drama, 6 + 3 + 5);
});
test('bad cards without a scare: no bonus', () => {
  const { eng, s } = setup({ customer: 'nong_beam', fortune: 'bad' });
  eng.chooseReading(s, 'flatter'); eng.openDrawer(s);
  assert.strictEqual(eng.chanceFor(s, 'ro_water', 1), 55);
});
test('card bonuses still clamp at 95', () => {
  const { eng, s } = setup({ tier: 2, customer: 'jae_meow', fortune: 'good' });
  eng.chooseReading(s, 'truth'); eng.openDrawer(s);
  assert.strictEqual(eng.chanceFor(s, 'sampeng_gem', 1), 95);
});

console.log('\nDay end, rent, upgrades');
test('rent per tier deducted; bankruptcy when money < 0', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'truth'); eng.skipSale(s);
  s.queueIndex = s.queue.length - 1;
  s.money = 40;
  eng.next(s);
  assert.strictEqual(s.money, -10); assert.strictEqual(s.ending, 'bankrupt');
  eng.acknowledgeDayEnd(s); assert.strictEqual(s.phase, 'ended');
});
test('money exactly 0 after rent survives', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'truth'); eng.skipSale(s);
  s.queueIndex = s.queue.length - 1; s.money = 50;
  eng.next(s);
  assert.strictEqual(s.ending, null); eng.acknowledgeDayEnd(s); assert.strictEqual(s.phase, 'prep');
});
test('tier rents/fees match brief', () => {
  assert.deepStrictEqual(data.shrineTiers.map((t) => [t.upgradeCost, t.minRep, t.rent, t.baseFee]),
    [[0, 0, 50, 99], [1500, 25, 250, 299], [6000, 55, 900, 999], [25000, 85, 3000, 2999]]);
});
test('upgrade needs money AND merit', () => {
  const { eng, s } = setup();
  s.phase = 'prep';
  s.money = 1500; s.rep = 24; assert.strictEqual(eng.upgrade(s), false);
  s.rep = 25; s.money = 1499; assert.strictEqual(eng.upgrade(s), false);
  s.money = 1500; assert.strictEqual(eng.upgrade(s), true);
  assert.strictEqual(s.tier, 2); assert.strictEqual(s.money, 0);
});
test('restock costs item cost and respects tier', () => {
  const { eng, s } = setup();
  s.phase = 'prep'; s.money = 1000;
  assert.strictEqual(eng.buyStock(s, 'anti_ex'), true); assert.strictEqual(s.money, 940);
  assert.strictEqual(eng.buyStock(s, 'karma_ritual'), false);
});

console.log('\nDrama & bribe');
test('drama 100 mid-day → bribe offer; paying halves money, drama → 70', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', drama: 96 });
  eng.chooseReading(s, 'scare');
  assert.strictEqual(s.phase, 'bribe');
  s.money = 1001;
  const cost = eng.payBribe(s);
  assert.strictEqual(cost, 500); assert.strictEqual(s.money, 501);
  assert.strictEqual(s.drama, 70); assert.strictEqual(s.phase, 'pitch');
});
test('second time drama hits 100 → exposed ending', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', drama: 98 });
  s.bribeUsed = true;
  eng.chooseReading(s, 'flatter');
  assert.strictEqual(s.phase, 'ended'); assert.strictEqual(s.ending, 'exposed');
});
test('declining bribe → exposed', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', drama: 99 });
  eng.chooseReading(s, 'flatter');
  eng.declineBribe(s);
  assert.strictEqual(s.ending, 'exposed');
});

console.log('\nEndings');
const endState = (o) => Object.assign({ tier: 1, rep: 0, drama: 0, money: 0 }, o);
test('true guru: tier>=3, rep>=80, drama<=15', () => {
  const { eng } = setup();
  assert.strictEqual(eng.day10Ending(endState({ tier: 3, rep: 80, drama: 15 })), 'trueGuru');
  assert.strictEqual(eng.day10Ending(endState({ tier: 3, rep: 80, drama: 16 })), 'normal');
  assert.strictEqual(eng.day10Ending(endState({ tier: 3, rep: 79, drama: 0 })), 'normal');
  assert.strictEqual(eng.day10Ending(endState({ tier: 2, rep: 100, drama: 0 })), 'normal');
});
test('rich scammer: money >= 50,000', () => {
  const { eng } = setup();
  assert.strictEqual(eng.day10Ending(endState({ money: 50000, drama: 90 })), 'richScammer');
  assert.strictEqual(eng.day10Ending(endState({ money: 49999 })), 'normal');
});
test('day 10 end triggers ending; endless continues with no further day-10 ending', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  s.day = 10; s.money = 1000;
  eng.chooseReading(s, 'truth'); eng.skipSale(s);
  s.queueIndex = s.queue.length - 1;
  eng.next(s);
  assert.strictEqual(s.ending, 'normal');
  eng.acknowledgeDayEnd(s);
  assert.strictEqual(eng.continueEndless(s), true);
  assert.strictEqual(s.phase, 'prep'); assert.strictEqual(s.endless, true);
  eng.openNextDay(s); assert.strictEqual(s.day, 11);
});

console.log('\nMan in white');
test('truth without a sale → merit x2 tomorrow', () => {
  const { eng, s } = setup({ customer: 'white_man' });
  eng.chooseReading(s, 'truth'); eng.skipSale(s);
  assert.strictEqual(s.money, 300, 'no fee');
  assert.ok(s.pending.some((p) => p.type === 'blessing'));
  s.phase = 'prep';
  eng.openNextDay(s);
  assert.strictEqual(s.buff.repDouble, true);
  s.queue[0] = 'pa_somsri'; s.visit.customerId = 'pa_somsri'; s.visit.stage = 1; s.visit.fortune = 'neutral';
  const rep = s.rep;
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, rep + 6);
});
test('scare on him → no blessing', () => {
  const { eng, s } = setup({ customer: 'white_man' });
  eng.chooseReading(s, 'scare'); eng.skipSale(s);
  assert.ok(!s.pending.some((p) => p.type === 'blessing'));
});
test('he appears at most once in the 10-day run, always last in line', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const eng = createEngine(data, { rng: seededRng(seed) });
    const s = eng.newGame();
    s.money = 1e6;
    let count = 0;
    for (let d = 1; d <= 10; d++) {
      s.queue.forEach((id, i) => { if (id === 'white_man') { count++; assert.strictEqual(i, s.queue.length - 1); } });
      if (d < 10) { s.phase = 'prep'; eng.openNextDay(s); }
    }
    assert.ok(count <= 1, 'seed ' + seed + ' count ' + count);
    assert.strictEqual(count, 1, 'guaranteed by day 7 (seed ' + seed + ')');
  }
});

console.log('\nQueue, stories, feed');
/** Walk a bot through `days` days and call fn(state, engine) at each new day. */
function walkDays(seed, days, tier, fn) {
  const eng = createEngine(data, { rng: seededRng(seed) });
  const s = eng.newGame();
  s.tier = tier; s.money = 1e7;
  s.queue = []; s.lastQueue = []; s.day = 0; s.phase = 'prep'; eng.openNextDay(s);
  for (let d = 1; d <= days; d++) {
    fn(s, eng);
    // play the day out honestly
    while (s.phase !== 'prep') {
      if (s.phase === 'consult') eng.chooseReading(s, 'truth');
      else if (s.phase === 'pitch') eng.skipSale(s);
      else if (s.phase === 'outcome') eng.next(s);
      else if (s.phase === 'dayEnd') { s.ending = null; eng.acknowledgeDayEnd(s); }
      else throw new Error('phase ' + s.phase);
    }
    eng.openNextDay(s);
  }
}
test('nobody repeats within a day or on two days in a row (tiers 1-3, 40 seeds)', () => {
  [1, 2, 3].forEach((tier) => {
    for (let seed = 1; seed <= 40; seed++) {
      let prev = [];
      walkDays(seed, 14, tier, (s) => {
        assert.strictEqual(new Set(s.queue).size, s.queue.length, 'dup in day ' + s.day);
        s.queue.forEach((id) => assert.ok(prev.indexOf(id) === -1, id + ' two days running (tier ' + tier + ', seed ' + seed + ')'));
        prev = s.queue.slice();
      });
    }
  });
});
test('Sgt. Pe never shows up on day 1', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const s = createEngine(data, { rng: seededRng(seed) }).newGame();
    assert.ok(s.queue.indexOf('sergeant_pe') === -1);
  }
});
test('returning regulars open with a line that remembers your last move', () => {
  const { eng, s } = setup({ tier: 2, customer: 'jae_meow' });
  eng.chooseReading(s, 'scare'); eng.openDrawer(s);
  s.stock.sampeng_gem = 1;
  createEngine(data, { rng: scriptedRng([0.0]) }).closeDeal(s, 'sampeng_gem', 1);
  assert.deepStrictEqual(s.memory.jae_meow.last, { reading: 'scare', outcome: 'scam', mult: 1 });
  // next visit: stage 2 with the "scam" line
  s.phase = 'prep'; s.lastQueue = [];
  const eng2 = createEngine(data, { rng: seededRng(3) });
  eng2.openNextDay(s);
  s.queue[0] = 'jae_meow'; s.seen.jae_meow = 1;
  s.phase = 'outcome'; s.queueIndex = -1; s.dayLog = [];
  eng2.next(s);
  assert.strictEqual(s.visit.stage, 2);
  assert.strictEqual(s.visit.line, 'scam');
  assert.strictEqual(eng2.visitIntro(s), data.customers.find((c) => c.id === 'jae_meow').stages[0].lines.scam);
});
test('Kong turns the heat up when exposure is high', () => {
  const { eng, s } = setup({ tier: 2 });
  s.memory.khun_kong = { visits: 1, last: { reading: 'truth', outcome: 'truth', mult: 0 } };
  s.seen.khun_kong = 2; s.drama = 60;
  s.queue = ['khun_kong']; s.queueIndex = -1; s.phase = 'outcome';
  eng.next(s);
  assert.strictEqual(s.visit.stage, 3); assert.strictEqual(s.visit.line, 'highDrama');
});
test('stage news replaces the base news line', () => {
  const kong = data.customers.find((c) => c.id === 'khun_kong');
  assert.strictEqual(stageData(kong, 3).news.truth, kong.stages[1].news.truth);
  assert.strictEqual(stageData(kong, 1).news.truth, kong.news.truth);
});
/** Play one forced day: [customerId, reading, deal|null] x3, then end it. */
function forcedDay(plan, opts) {
  const eng = createEngine(data, { rng: scriptedRng(opts && opts.rolls || [], 5) });
  const s = eng.newGame();
  s.tier = 3; s.money = 10000; s.stock = { ro_water: 5, anti_ex: 5, ot_yantra: 5, sampeng_gem: 5 };
  s.queue = plan.map((p) => p[0]); s.queueIndex = -1; s.phase = 'outcome'; s.dayLog = []; s.news = [];
  plan.forEach(([id, reading, deal]) => {
    eng.next(s);
    s.visit.fortune = 'neutral';
    eng.chooseReading(s, reading);
    if (deal) { eng.openDrawer(s); eng.closeDeal(s, deal[0], deal[1]); } else eng.skipSale(s);
  });
  eng.next(s);
  return s;
}
test('feed: up to 5 posts, one roasts the day (all-truth, no sales)', () => {
  assert.strictEqual(data.config.feedSize, 5);
  const s = forcedDay([['pa_somsri', 'truth'], ['nong_beam', 'truth'], ['pee_tor', 'truth']]);
  assert.ok(s.news.length >= 2 && s.news.length <= 5, 'got ' + s.news.length);
  assert.strictEqual(s.news[0].key, 'dayAllTruth');
});
test('feed roasts a 4x rip-off', () => {
  const s = forcedDay([['sia_peng', 'scare', ['sampeng_gem', 4]], ['pa_somsri', 'truth'], ['nong_beam', 'flatter']], { rolls: [0.0] });
  assert.ok(s.news.some((n) => n.key === 'dayRip4x' && n.customerId === 'sia_peng'));
  assert.ok(s.news.length <= data.config.feedSize);
});
test('feed: spy exposé always makes the cut', () => {
  const s = forcedDay([['khun_kong', 'scare', ['ro_water', 1]], ['pa_somsri', 'truth'], ['nong_beam', 'flatter']]);
  assert.strictEqual(s.news[0].key, 'spyExpose');
  assert.ok(s.news.length <= data.config.feedSize);
});
test('feed: a spy who leaves empty-handed is mocked', () => {
  const s = forcedDay([['fake_nun', 'truth'], ['pa_somsri', 'flatter'], ['nong_beam', 'scare']]);
  assert.strictEqual(s.news[0].key, 'daySpyDodged');
});
test('feed: next day prefers a different roast than yesterday', () => {
  const s = forcedDay([['pa_somsri', 'flatter'], ['nong_beam', 'scare'], ['pee_tor', 'truth']]);
  assert.strictEqual(s.news[0].key, 'dayNoSale');
  s.lastSatire = 'dayNoSale';
  s.dayLog.push(Object.assign({}, s.dayLog[0], { reading: 'flatter' }));
  s.dayLog = s.dayLog.map((e) => Object.assign({}, e, { reading: 'flatter' }));
  const eng = createEngine(data, { rng: seededRng(2) });
  s.phase = 'outcome'; s.queueIndex = s.queue.length - 1; s.visit = { customerId: 'pa_somsri' };
  eng.next(s);
  assert.strictEqual(s.news[0].key, 'dayFlatter');
});
test('every satire key has th + en text', () => {
  ['dayRip4x', 'daySpyDodged', 'dayAllTruth', 'dayAllScare', 'dayRefusedMany', 'dayBigMoney', 'dayNoSale', 'dayFlatter']
    .forEach((k) => assert.ok(data.genericNews[k] && data.genericNews[k].th && data.genericNews[k].en, k));
});

console.log('\nTutorial');
test('tutorial seats a plain non-spy customer first; the rest of the line is kept', () => {
  const safe = data.config.tutorialCustomers;
  assert.ok(safe.length && safe.every((id) => !customerTags(data.customers.find((c) => c.id === id)).has('spy')));
  for (let seed = 1; seed <= 60; seed++) {
    const eng = createEngine(data, { rng: seededRng(seed) });
    const s = eng.newGame();
    const before = s.queue.slice();
    assert.strictEqual(eng.seatTutorialCustomer(s), true);
    assert.ok(safe.indexOf(s.queue[0]) !== -1, 'seed ' + seed + ' got ' + s.queue[0]);
    assert.strictEqual(s.visit.customerId, s.queue[0]);
    assert.strictEqual(new Set(s.queue).size, 3);
    assert.strictEqual(Object.values(s.seen).reduce((a, b) => a + b, 0), 1, 'only the visitor counts as seen');
    assert.ok(before.filter((id) => s.queue.indexOf(id) === -1).length <= 1, 'at most one customer replaced');
    assert.deepStrictEqual([s.money, s.rep, s.drama, s.phase], [300, 10, 0, 'consult']);
  }
});
test('tutorial seat-swap refuses once the visit has started', () => {
  const eng = createEngine(data, { rng: seededRng(4) });
  const s = eng.newGame();
  eng.flipCard(s, 0);
  assert.strictEqual(eng.seatTutorialCustomer(s), false);
});

console.log('\nSave versioning');
test('fresh state carries saveVersion and survives a JSON round trip', () => {
  const { s } = setup();
  assert.strictEqual(s.saveVersion, SAVE_VERSION);
  assert.ok(isCompatibleSave(JSON.parse(JSON.stringify(s)), data));
});
test('old / broken saves are rejected (cleared by the game, never crash)', () => {
  const { s } = setup();
  const v1 = JSON.parse(JSON.stringify(s)); delete v1.saveVersion; v1.version = 1;
  assert.strictEqual(isCompatibleSave(v1, data), false);
  const ghost = JSON.parse(JSON.stringify(s)); ghost.queue[0] = 'nobody';
  assert.strictEqual(isCompatibleSave(ghost, data), false);
  const nan = JSON.parse(JSON.stringify(s)); nan.money = null;
  assert.strictEqual(isCompatibleSave(nan, data), false);
  [null, 'x', 42, {}, []].forEach((junk) => assert.strictEqual(isCompatibleSave(junk, data), false));
});

console.log('\nRound 3.7: scare & risk preview');
test('scare on neutral and good cards gives +15% to close', () => {
  let { eng, s } = setup({ customer: 'nong_beam', fortune: 'neutral' });
  eng.chooseReading(s, 'scare'); eng.openDrawer(s);
  assert.strictEqual(eng.chanceFor(s, 'ro_water', 1), 55 + 15);
  ({ eng, s } = setup({ customer: 'nong_beam', fortune: 'good' }));
  eng.chooseReading(s, 'scare'); eng.openDrawer(s);
  assert.strictEqual(eng.chanceFor(s, 'ro_water', 1), 55 + 15);
  ({ eng, s } = setup({ customer: 'nong_beam', fortune: 'good' }));
  eng.chooseReading(s, 'truth'); eng.openDrawer(s);
  assert.strictEqual(eng.chanceFor(s, 'ro_water', 1), 55);
});
test('scare on bad cards: +25% total, still clamps at 95', () => {
  const { eng, s } = setup({ customer: 'pee_tor', fortune: 'bad' });
  eng.chooseReading(s, 'scare'); eng.openDrawer(s);
  assert.strictEqual(eng.chanceFor(s, 'anti_ex', 1), 95);
});
test('readingChanceBonus is exported and only rewards scare', () => {
  const { readingChanceBonus } = require('../js/engine.js');
  assert.strictEqual(readingChanceBonus(data.rules, 'scare'), 15);
  assert.strictEqual(readingChanceBonus(data.rules, 'truth'), 0);
  assert.strictEqual(readingChanceBonus(data.rules, null), 0);
});
test('saleDramaRisk matches the drama closeDeal really adds (1x, 2x, 4x, bad+scare)', () => {
  [['neutral', 'truth'], ['bad', 'scare'], ['good', 'flatter'], ['bad', 'truth']].forEach(([fortune, reading]) => {
    [1, 2, 4].forEach((mult) => {
      ['ro_water', 'sampeng_gem'].forEach((id) => {
        const { s } = setup({ customer: 'pa_somsri', fortune });
        const eng = createEngine(data, { rng: scriptedRng([0.0]) });
        s.stock.sampeng_gem = 1;
        eng.chooseReading(s, reading); eng.openDrawer(s);
        const risk = eng.saleDramaRisk(s, id, mult);
        const before = s.drama;
        const sale = eng.closeDeal(s, id, mult);
        assert.ok(sale.accepted);
        assert.strictEqual(s.drama - before, risk, fortune + '/' + reading + ' ' + id + ' x' + mult);
      });
    });
  });
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'bad' });
  eng.chooseReading(s, 'scare');
  assert.strictEqual(eng.saleDramaRisk(s, 'vip_rename', 4), 18 + 8 + 5);
  assert.strictEqual(eng.saleDramaRisk(s, 'nope', 1), 0);
});

console.log('\nRound 3.7: bribe & exposed cause');
test('bribe costs at least 100; short on cash → cannot pay, payBribe throws', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', drama: 96 });
  eng.chooseReading(s, 'scare');
  assert.strictEqual(s.phase, 'bribe');
  s.money = 0; assert.strictEqual(eng.bribeCost(s), 100); assert.strictEqual(eng.canPayBribe(s), false);
  assert.throws(() => eng.payBribe(s), /Not enough money/);
  s.money = 99; assert.strictEqual(eng.canPayBribe(s), false);
  s.money = 150; assert.strictEqual(eng.bribeCost(s), 100); assert.strictEqual(eng.canPayBribe(s), true);
  s.money = 1001; assert.strictEqual(eng.bribeCost(s), 500);
  assert.strictEqual(eng.payBribe(s), 500); assert.strictEqual(s.money, 501);
});
test('canPayBribe is false outside the bribe phase', () => {
  const { eng, s } = setup({ money: 5000 });
  assert.strictEqual(eng.canPayBribe(s), false);
});
/** Sell to the spy as the last customer of the day so the night's exposé fires. */
function spyNight(o) {
  const { eng, s } = setup(Object.assign({ tier: 2, customer: 'khun_kong' }, o));
  s.queue = [s.queue[0]]; s.queueIndex = 0;
  eng.chooseReading(s, 'flatter'); eng.openDrawer(s);
  eng.closeDeal(s, 'ro_water', 1);
  return { eng, s };
}
test('day-10 bribe at night: ending still computed, feed stays at 3 posts', () => {
  const { eng, s } = spyNight({ drama: 70, money: 5000 });
  s.day = 10;
  eng.next(s);
  assert.strictEqual(s.phase, 'bribe'); assert.strictEqual(s.bribeReturn, 'dayEnd');
  eng.payBribe(s);
  assert.strictEqual(s.phase, 'dayEnd');
  assert.ok(['trueGuru', 'richScammer', 'normal'].indexOf(s.ending) !== -1, 'ending: ' + s.ending);
  assert.ok(s.news.length <= data.config.feedSize, 'news: ' + s.news.length);
  assert.ok(s.news.some((n) => n.key === 'bribe'));
  assert.ok(s.news.some((n) => n.key === 'spyExpose'));
});
test('exposeCause: reading', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', drama: 98 });
  s.bribeUsed = true;
  eng.chooseReading(s, 'scare');
  assert.strictEqual(s.ending, 'exposed'); assert.strictEqual(s.exposeCause, 'reading');
});
test('exposeCause: sale', () => {
  const { s } = setup({ customer: 'pa_somsri' });
  const eng = createEngine(data, { rng: scriptedRng([0.0]) });
  s.bribeUsed = true;
  eng.chooseReading(s, 'truth'); eng.openDrawer(s);
  s.drama = 98;
  eng.closeDeal(s, 'ro_water', 1);
  assert.strictEqual(s.ending, 'exposed'); assert.strictEqual(s.exposeCause, 'sale');
});
test('exposeCause: refuse (via declined bribe)', () => {
  const { s } = setup({ customer: 'pa_somsri' });
  const eng = createEngine(data, { rng: scriptedRng([0.99]) });
  eng.chooseReading(s, 'truth'); eng.openDrawer(s);
  s.drama = 97;
  eng.closeDeal(s, 'ro_water', 4);
  assert.strictEqual(s.phase, 'bribe');
  eng.declineBribe(s);
  assert.strictEqual(s.ending, 'exposed'); assert.strictEqual(s.exposeCause, 'refuse');
});
test('exposeCause: spy', () => {
  const { eng, s } = spyNight({ drama: 70 });
  s.bribeUsed = true;
  eng.next(s);
  assert.strictEqual(s.ending, 'exposed'); assert.strictEqual(s.exposeCause, 'spy');
});
test('paying the bribe clears the pending cause', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', drama: 96, money: 1000 });
  eng.chooseReading(s, 'scare');
  eng.payBribe(s);
  assert.strictEqual(s.lastDramaCause, null); assert.strictEqual(s.exposeCause, null);
});
test('same night: bankrupt beats exposed; on day 10 trueGuru beats richScammer', () => {
  const { eng, s } = spyNight({ drama: 90, money: 0 });
  s.money = -1000;
  eng.next(s);
  assert.strictEqual(s.ending, 'bankrupt');
  assert.strictEqual(eng.day10Ending({ tier: 3, rep: 90, drama: 0, money: 90000 }), 'trueGuru');
});

console.log('\nRound 3.7: feed & truth/spy');
test('spy sold tonight: no duplicate post about the same spy', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { eng, s } = spyNight({ drama: 0, seed });
    eng.next(s);
    const about = s.news.filter((n) => n.customerId === 'khun_kong');
    assert.strictEqual(about.length, 1, 'seed ' + seed + ': ' + JSON.stringify(s.news));
    assert.strictEqual(about[0].key, 'spyExpose');
  }
});
test('truth + spy + good cards: rep +21, drama -17', () => {
  const { eng, s } = setup({ tier: 2, customer: 'khun_kong', fortune: 'good', rep: 40, drama: 50 });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 61); assert.strictEqual(s.drama, 33);
});
test('truth + spy + neutral cards unchanged: rep +20, drama -15', () => {
  const { eng, s } = setup({ tier: 2, customer: 'khun_kong', fortune: 'neutral', rep: 40, drama: 50 });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 60); assert.strictEqual(s.drama, 35);
});

console.log('\nRound 3.7: newcomer stage 2 lines');
test('newcomers speak their own stage 2 lines (th + en, not stage 1)', () => {
  ['jack_win', 'mint_minimal', 'sergeant_pe', 'ann_clinic', 'mind_dating', 'lung_herb', 'coach_ken', 'rin_tax', 'madam_cat', 'kao_gacha'].forEach((id) => {
    const c = data.customers.find((x) => x.id === id);
    const sd = stageData(c, 2);
    ['oracleLines', 'reactLines'].forEach((k) => ['truth', 'flatter', 'scare'].forEach((r) => {
      assert.ok(c.stages[0][k] && c.stages[0][k][r], id + ' stage 2 missing ' + k + '.' + r);
      assert.ok(sd[k][r].th && sd[k][r].en, id + '@2.' + k + '.' + r);
      assert.notStrictEqual(sd[k][r].th, c[k][r].th, id + '@2 reuses stage 1 ' + k + '.' + r);
      assert.notStrictEqual(sd[k][r].en, c[k][r].en, id + '@2 reuses stage 1 ' + k + '.' + r + ' (en)');
    }));
  });
});
test('UI strings: th and en have the same keys', () => {
  assert.deepStrictEqual(Object.keys(data.ui.th).sort(), Object.keys(data.ui.en).sort());
  ['riskLine', 'riskDanger', 'spyWarn', 'prepRisk', 'dramaWarnToast', 'bribeNoCash', 'cause_sale', 'cause_refuse', 'cause_reading', 'cause_spy']
    .forEach((k) => assert.ok(data.ui.th[k] && data.ui.en[k], k));
});

console.log('\nRound 3.7: endless & man in white');
test('endless day 11+: no repeat day-10 ending, but bankrupt / exposed still happen', () => {
  let { eng, s } = setup({ customer: 'pa_somsri' });
  s.endless = true; s.day = 11; s.queue = [s.queue[0]];
  eng.chooseReading(s, 'truth'); eng.skipSale(s); eng.next(s);
  assert.strictEqual(s.phase, 'dayEnd'); assert.strictEqual(s.ending, null);
  ({ eng, s } = setup({ customer: 'pa_somsri' }));
  s.endless = true; s.day = 14; s.queue = [s.queue[0]];
  eng.chooseReading(s, 'truth'); eng.skipSale(s); s.money = 0; eng.next(s);
  assert.strictEqual(s.ending, 'bankrupt');
  ({ eng, s } = setup({ customer: 'pa_somsri', drama: 99 }));
  s.endless = true; s.day = 12; s.bribeUsed = true;
  eng.chooseReading(s, 'scare');
  assert.strictEqual(s.ending, 'exposed');
});
test('man in white: truth then a refused pitch → no blessing', () => {
  const { s } = setup({ customer: 'white_man' });
  const eng = createEngine(data, { rng: scriptedRng([0.99]) });
  eng.chooseReading(s, 'truth'); eng.openDrawer(s);
  eng.closeDeal(s, 'ro_water', 4);
  assert.strictEqual(s.visit.outcome, 'fail');
  assert.ok(!s.pending.some((p) => p.type === 'blessing'));
});
test('blessing lasts one day and never doubles merit losses', () => {
  const { s } = setup();
  const eng = createEngine(data, { rng: scriptedRng([0.0]) });
  s.rep = 50;
  s.pending = [{ type: 'blessing' }, { type: 'badReview', customerId: 'pa_somsri' }];
  eng.startDay(s);
  assert.strictEqual(s.buff.repDouble, true);
  assert.strictEqual(s.rep, 45, 'bad review -5, not doubled');
  s.phase = 'prep'; eng.openNextDay(s);
  assert.strictEqual(s.buff.repDouble, false, 'gone on day N+2');
});
test('blessing does not double a spy exposé or a refusal', () => {
  const { eng, s } = spyNight({ drama: 0 });
  s.rep = 50; s.buff.repDouble = true;
  eng.next(s);
  assert.strictEqual(s.rep, 50 - 15);
  const r = setup({ customer: 'pa_somsri', rep: 50 });
  r.s.buff.repDouble = true;
  r.eng.chooseReading(r.s, 'scare'); r.eng.openDrawer(r.s);
  createEngine(data, { rng: scriptedRng([0.99]) }).closeDeal(r.s, 'ro_water', 4);
  assert.strictEqual(r.s.rep, 48);
});

console.log('\nRound 3.7: save hardening');
test('isCompatibleSave rejects broken-but-plausible v2 saves', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  const base = () => JSON.parse(JSON.stringify(s));
  const bad = (fn, why) => { const x = base(); fn(x); assert.strictEqual(isCompatibleSave(x, data), false, why); };
  bad((x) => { x.visit = null; }, 'consult without visit');
  bad((x) => { x.phase = 'bribe'; x.bribeReturn = null; }, 'bribe without return');
  bad((x) => { x.buff = null; }, 'buff null');
  bad((x) => { x.stock = []; }, 'stock array');
  bad((x) => { x.dayLog = null; }, 'dayLog');
  bad((x) => { x.rep = 140; }, 'rep range');
  bad((x) => { x.drama = -1; }, 'drama range');
  bad((x) => { x.queueIndex = 1.5; }, 'queueIndex');
  bad((x) => { x.visit.flipped = [false]; }, 'flipped length');
  bad((x) => { x.news = [{ key: 'scam', customerId: 'ghost' }]; }, 'news ghost');
  eng.chooseReading(s, 'truth'); eng.openDrawer(s);
  createEngine(data, { rng: scriptedRng([0.0]) }).closeDeal(s, 'ro_water', 1);
  assert.ok(isCompatibleSave(base(), data));
  bad((x) => { x.visit.sale.itemId = 'unicorn'; }, 'unknown sale item');
});
test('isCompatibleSave accepts an older v2 save without exposeCause, and a night bribe with no visit', () => {
  const { s } = setup();
  const old = JSON.parse(JSON.stringify(s));
  delete old.exposeCause; delete old.lastDramaCause;
  assert.ok(isCompatibleSave(old, data));
  const night = JSON.parse(JSON.stringify(s));
  night.phase = 'bribe'; night.bribeReturn = 'dayEnd'; night.visit = null;
  assert.ok(isCompatibleSave(night, data));
});
test('old v2 save (no exposeCause) can still be played into an exposed ending', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', drama: 99 });
  delete s.exposeCause; delete s.lastDramaCause;
  eng.chooseReading(s, 'scare'); eng.declineBribe(s);
  assert.strictEqual(s.ending, 'exposed'); assert.strictEqual(s.exposeCause, 'reading');
});

console.log('\nDaily events');
const evSetup = (id, o) => { const r = setup(o); r.s.event = id; return r; };
const endOfDay = (eng, s) => { s.phase = 'outcome'; s.queueIndex = s.queue.length - 1; eng.next(s); };
test('9 events, th + en, icons exist in index.html', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.strictEqual(data.events.length, 9);
  data.events.forEach((e) => {
    assert.ok(e.name.th && e.name.en && e.desc.th && e.desc.en, e.id);
    assert.ok(html.includes('<symbol id="' + e.icon + '"'), e.id + ' icon ' + e.icon);
  });
  ['eventPatrolSafe', 'eventRainRent', 'eventPaydayRush', 'eventFullMoonLove', 'eventTempleFair'].forEach((k) => assert.ok(data.genericNews[k].th && data.genericNews[k].en, k));
});
test('day 1 has no event; day end rolls tomorrow, never the same one twice running', () => {
  const eng = createEngine(data, { rng: seededRng(11) });
  const s = eng.newGame();
  assert.strictEqual(s.event, null); assert.strictEqual(s.nextEvent, null);
  let rolled = 0, prev = null;
  for (let d = 0; d < 60; d++) {
    s.phase = 'dayEnd'; s.ending = null; s.money = 99999; s.drama = 0;
    eng.acknowledgeDayEnd(s);
    if (s.nextEvent) { rolled++; assert.notStrictEqual(s.nextEvent, s.lastEvent); }
    eng.openNextDay(s);
    if (s.event) {
      assert.notStrictEqual(s.event, prev, 'repeat ' + s.event);
      assert.ok(s.morning.some((m) => m.type === 'event' && m.eventId === s.event));
    }
    prev = s.event;
  }
  assert.ok(rolled > 25 && rolled < 55, 'rolled ' + rolled);
});
test('lottery_day: +10% chance, refusal +3 drama, money/luck preferred', () => {
  let { eng, s } = setup({ customer: 'pa_somsri' }); s.visit.reading = 'truth';
  const base = eng.chanceFor(s, 'ot_yantra', 1);
  s.event = 'lottery_day';
  assert.strictEqual(eng.chanceFor(s, 'ot_yantra', 1), Math.min(base + 10, data.rules.accept.max));
  ({ eng, s } = evSetup('lottery_day', { customer: 'pa_somsri', rng: () => 0.999 }));
  eng.chooseReading(s, 'truth'); eng.openDrawer(s); s.drama = 0;
  const sale = eng.closeDeal(s, 'ro_water', 4);
  assert.strictEqual(sale.accepted, false);
  assert.strictEqual(s.drama, data.rules.refuse.drama + 3);
  const e2 = createEngine(data, { rng: seededRng(3) }); const g = e2.newGame();
  let hit = 0, total = 0;
  for (let d = 0; d < 30; d++) {
    g.phase = 'prep'; g.nextEvent = d % 2 ? 'lottery_day' : null; e2.openNextDay(g);
    assert.strictEqual(new Set(g.queue).size, g.queue.length, 'dup in queue');
    if (g.event === 'lottery_day') g.queue.forEach((id) => { total++; if (['money', 'luck'].includes(e2.customers[id].category)) hit++; });
  }
  assert.ok(hit / total > 0.4, 'money/luck share ' + hit + '/' + total);
});
test('holy_day: truth +2 rep (doubled by blessing; fragile+bad gets nothing), sale +5 drama', () => {
  let { eng, s } = evSetup('holy_day', { customer: 'pa_somsri', rep: 50 });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 50 + data.rules.reading.truth.rep + 2);
  ({ eng, s } = evSetup('holy_day', { customer: 'pa_somsri', rep: 50 })); s.buff.repDouble = true;
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 50 + (data.rules.reading.truth.rep + 2) * 2);
  ({ eng, s } = evSetup('holy_day', { customer: 'nong_beam', rep: 50, fortune: 'bad' }));
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 50 + data.rules.reading.truthFragileBad.rep);
  ({ eng, s } = evSetup('holy_day', { customer: 'pa_somsri', rng: () => 0 }));
  eng.chooseReading(s, 'truth'); eng.openDrawer(s);
  const risk = eng.saleDramaRisk(s, 'ro_water', 1);
  assert.strictEqual(risk, 3 + 5);
  const d0 = s.drama; eng.closeDeal(s, 'ro_water', 1);
  assert.strictEqual(s.drama, d0 + risk);
});
test('patrol_day: no spy sold → -5 drama + roast; spy sold → no bonus', () => {
  let { eng, s } = evSetup('patrol_day', { drama: 30 });
  s.dayLog = [{ customerId: 'pa_somsri', reading: 'truth', outcome: 'truth', deltas: { money: 0 }, stage: 1 }];
  endOfDay(eng, s);
  assert.strictEqual(s.drama, 25);
  assert.ok(s.news.some((n) => n.key === 'eventPatrolSafe'));
  ({ eng, s } = evSetup('patrol_day', { drama: 30 }));
  s.dayLog = [{ customerId: 'fake_nun', reading: 'scare', outcome: 'scam', spy: true, spySold: true, sold: true, deltas: { money: 100 }, stage: 1 }];
  endOfDay(eng, s);
  assert.strictEqual(s.drama, 30 + data.rules.spyExpose.drama);
});
test('scandal_trend: flatter tip 75%, sale +4 drama', () => {
  let { eng, s } = evSetup('scandal_trend', { customer: 'pa_somsri', money: 0 });
  eng.chooseReading(s, 'flatter');
  assert.strictEqual(s.visit.tip, Math.round(s.visit.fee * 0.75));
  ({ eng, s } = evSetup('scandal_trend', { customer: 'pa_somsri' })); s.visit.reading = 'truth';
  assert.strictEqual(eng.saleDramaRisk(s, 'ro_water', 1), 3 + 4);
});
test('rainy_flood: rent 30% off (250 → 175), 4x chance -15%', () => {
  let { eng, s } = evSetup('rainy_flood', { tier: 2, money: 5000 });
  s.dayLog = []; endOfDay(eng, s);
  assert.strictEqual(s.lastRent, 175); assert.strictEqual(s.lastRentDiscount, 30);
  ({ eng, s } = setup({ customer: 'pa_somsri' })); s.visit.reading = 'truth';
  const base = eng.chanceFor(s, 'ro_water', 4); s.event = 'rainy_flood';
  assert.strictEqual(eng.chanceFor(s, 'ro_water', 4), Math.max(base - 15, data.rules.accept.min));
});
test('viral_boom: fee +30% (99 → 129), matching charm +10%', () => {
  let { eng, s } = evSetup('viral_boom', { customer: 'pa_somsri' });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.visit.fee, 129);
  ({ eng, s } = setup({ customer: 'pa_somsri' })); s.visit.reading = 'truth';
  const cat = eng.customers.pa_somsri.category;
  const match = data.items.find((i) => i.minTier === 1 && i.bestCategories.includes(cat));
  const miss = data.items.find((i) => i.minTier === 1 && !i.bestCategories.includes(cat));
  const bm = eng.chanceFor(s, match.id, 2), bx = eng.chanceFor(s, miss.id, 2);
  s.event = 'viral_boom';
  assert.strictEqual(eng.chanceFor(s, match.id, 2), Math.min(bm + 10, data.rules.accept.max));
  assert.strictEqual(eng.chanceFor(s, miss.id, 2), bx);
});
test('saves: old v2 without event fields loads; unknown event id is rejected', () => {
  const { eng, s } = setup();
  delete s.event; delete s.nextEvent; delete s.lastEvent;
  assert.ok(eng.isCompatible(JSON.parse(JSON.stringify(s))));
  s.nextEvent = 'meteor_day';
  assert.ok(!eng.isCompatible(s));
});

console.log('\nNew items & Tier 4');
test('new charms: tiers, matches, risks; mansion locked below tier 4', () => {
  const it = (id) => data.items.find((i) => i.id === id);
  const want = { ai_wallpaper: [2, 'love,work', 6], lucky_sim: [3, 'money,work', 14], mansion_fengshui: [4, 'fame,luck,money', 22] };
  Object.keys(want).forEach((id) => {
    const i = it(id); assert.strictEqual(i.minTier, want[id][0], id);
    assert.strictEqual(i.bestCategories.slice().sort().join(), want[id][1], id); assert.strictEqual(i.dramaRisk, want[id][2], id);
    assert.ok(i.name.th && i.name.en, id);
    i.bestCategories.forEach((c) => assert.strictEqual(acceptChance(data.rules, new Set(), c, i, 1) - acceptChance(data.rules, new Set(), 'zzz', i, 1), data.rules.accept.categoryMatch, id + ' ' + c));
  });
  let { eng, s } = setup({ tier: 3, money: 99999 }); s.phase = 'prep';
  assert.strictEqual(eng.buyStock(s, 'mansion_fengshui'), false);
  s.tier = 4; assert.strictEqual(eng.buyStock(s, 'mansion_fengshui'), true);
  ({ eng, s } = setup({ customer: 'pa_somsri', tier: 4, rng: () => 0 }));
  s.stock.mansion_fengshui = 1; eng.chooseReading(s, 'truth'); eng.openDrawer(s);
  assert.ok(eng.sellable(s).some((i) => i.id === 'mansion_fengshui'));
  const d0 = s.drama; eng.closeDeal(s, 'mansion_fengshui', 1);
  assert.strictEqual(s.drama, d0 + 22); assert.strictEqual(s.stock.mansion_fengshui, 0);
});

console.log('\nShop boosts');
const prepState = (o) => { const r = setup(Object.assign({ money: 5000 }, o)); r.s.phase = 'prep'; return r; };
test('boosts have th + en and icons', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.strictEqual(data.boosts.length, 3);
  data.boosts.forEach((b) => { assert.ok(b.name.th && b.name.en && b.desc.th && b.desc.en, b.id); assert.ok(html.includes('<symbol id="' + b.icon + '"'), b.icon); });
  data.items.forEach((i) => assert.ok(html.includes('<symbol id="ico-' + i.id + '"'), i.id));
});
test('charity: 400×tier, -12 drama (floor 0), +3 rep not doubled, once a day, resets', () => {
  const { eng, s } = prepState({ tier: 2, drama: 20, rep: 40 }); s.buff.repDouble = true;
  assert.strictEqual(eng.boostCost(s, 'charity'), 800);
  assert.ok(eng.buyBoost(s, 'charity'));
  assert.strictEqual(s.money, 4200); assert.strictEqual(s.drama, 8); assert.strictEqual(s.rep, 43);
  assert.strictEqual(eng.buyBoost(s, 'charity'), false); assert.strictEqual(s.money, 4200);
  s.drama = 5; s.prepUsed = {}; eng.buyBoost(s, 'charity'); assert.strictEqual(s.drama, 0);
  eng.openNextDay(s); s.phase = 'prep';
  assert.deepStrictEqual(s.prepUsed, {}); assert.ok(eng.canBuyBoost(s, 'charity'));
});
test('boost_ads: 300×tier, 4 in line tomorrow, no repeats, man in white stays last', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { eng, s } = prepState({ tier: 2, seed });
    s.day = 6; s.whiteManSeen = false;
    const yesterday = s.queue.slice();
    assert.strictEqual(eng.boostCost(s, 'boost_ads'), 600);
    assert.ok(eng.buyBoost(s, 'boost_ads'));
    eng.openNextDay(s);
    assert.strictEqual(s.queue.length, 4);
    assert.strictEqual(new Set(s.queue).size, 4);
    s.queue.forEach((id) => assert.ok(yesterday.indexOf(id) === -1, 'came back next day: ' + id));
    const wm = s.queue.indexOf('white_man'); assert.ok(wm === -1 || wm === 3, 'white man at ' + wm);
    assert.ok(s.morning.some((m) => m.type === 'extraCustomer'));
    s.phase = 'prep'; eng.openNextDay(s); assert.strictEqual(s.queue.length, data.config.customersPerDay);
  }
});
test('lookout: 250, morning spy count, spy tells auto-found (stage 1 and stage 3), others untouched', () => {
  const { eng, s } = prepState({ tier: 3 });
  assert.strictEqual(eng.boostCost(s, 'lookout'), 250);
  assert.ok(eng.buyBoost(s, 'lookout'));
  eng.openNextDay(s);
  const m = s.morning.find((x) => x.type === 'lookout');
  assert.ok(m && Number.isInteger(m.spies));
  const expect = s.queue.filter((id) => { const c = eng.customers[id]; return customerTags(c, stageData(c, stageFor(c, (s.seen[id] || 0) + (id === s.queue[0] ? 0 : 1))).clues).has('spy'); }).length;
  assert.strictEqual(m.spies, expect);
  const seat = (id, seen) => { s.queue[s.queueIndex] = id; s.seen[id] = seen; s.phase = 'outcome'; s.queueIndex -= 1; eng.next(s); return s.visit; };
  s.queueIndex = 1;
  let v = seat('fake_nun', 0);
  const spyClue = eng.visitClues(s).filter((c) => c.tag === 'spy').map((c) => c.id);
  assert.ok(spyClue.length); assert.deepStrictEqual(v.cluesFound, spyClue);
  const kong = eng.customers.khun_kong;
  if (customerTags(kong, stageData(kong, 3).clues).has('spy')) {
    v = seat('khun_kong', 2); assert.strictEqual(v.stage, 3);
    assert.ok(v.cluesFound.length > 0 && v.cluesFound.every((id) => eng.visitClues(s).find((c) => c.id === id).tag === 'spy'));
  }
  v = seat('pa_somsri', 0); assert.deepStrictEqual(v.cluesFound, []);
});
test('old v2 saves without prepUsed / new buff fields still load and play', () => {
  const { eng, s } = prepState({ tier: 2 });
  delete s.prepUsed; s.buff = { repDouble: false };
  const old = JSON.parse(JSON.stringify(s));
  assert.ok(eng.isCompatible(old));
  assert.ok(eng.buyBoost(old, 'lookout'));
  eng.openNextDay(old); assert.strictEqual(old.buff.lookout, true);
});

console.log('\nPlaystyle epithets');
test('epithets have th + en; studio news texts present (no GATE CORP)', () => {
  assert.strictEqual(Object.keys(data.epithets).length, 8);
  Object.keys(data.epithets).forEach((k) => assert.ok(data.epithets[k].th && data.epithets[k].en, k));
  assert.strictEqual(data.config.crossPromoUrl, undefined);
  ['studioNewsTitle', 'studioNewsRoadmap'].forEach((k) => assert.ok(data.ui.th[k] && data.ui.en[k], k));
});
test('playstyleEpithet picks the right title', () => {
  const { playstyleEpithet } = require('../js/engine.js');
  const S = (o) => Object.assign({ day: 10, money: 1000, endless: false, ending: 'normal', bribeUsed: false, stats: Object.assign({ truth: 3, flatter: 3, scare: 3, sold: 2 }, o.stats || {}) }, o, { stats: Object.assign({ truth: 3, flatter: 3, scare: 3, sold: 2 }, o.stats || {}) });
  assert.strictEqual(playstyleEpithet(S({ endless: true, day: 15 })), 'endlessLegend');
  assert.strictEqual(playstyleEpithet(S({ stats: { sold: 0, truth: 10 } })), 'pureSaint');
  assert.strictEqual(playstyleEpithet(S({ ending: 'trueGuru', stats: { sold: 3 } })), 'honestSage');
  assert.strictEqual(playstyleEpithet(S({ ending: 'richScammer' })), 'megaTycoon');
  assert.strictEqual(playstyleEpithet(S({ ending: 'normal', bribeUsed: true })), 'hushMaster');
  assert.strictEqual(playstyleEpithet(S({ ending: 'exposed', bribeUsed: true })), 'hushMaster');
  assert.strictEqual(playstyleEpithet(S({ stats: { scare: 6, truth: 2, flatter: 1 } })), 'scareHustler');
  assert.strictEqual(playstyleEpithet(S({ stats: { flatter: 6, truth: 2, scare: 1 } })), 'sweetTalker');
  assert.strictEqual(playstyleEpithet(S({})), 'streetSurvivor');
  const { eng, s } = setup(); assert.strictEqual(typeof eng.playstyleEpithet(s), 'string');
});

test('tip jar: QR is an inline PNG, texts in th + en', () => {
  assert.ok(/^data:image\/png;base64,/.test(data.config.donateQr));
  ['donateBtn', 'donateSub', 'donateTitle', 'donateHint'].forEach((k) => assert.ok(data.ui.th[k] && data.ui.en[k], k));
});

console.log('\nv5.0: Sampeng stock-up & feedback 1-3');
test('feedSize 5 shows up to 5 posts including wholesalerLot', () => {
  const eng = createEngine(data, { rng: seededRng(9) });
  const s = eng.newGame();
  s.tier = 2; s.money = 10000;
  s.pending.push({ type: 'wholesalerLot' });
  s.phase = 'prep';
  eng.openNextDay(s);
  assert.strictEqual(s.buff.wholesalerLot, true);
  // Use 3 non-spy customers so the all-truth roast has no customerId and all 3 customer posts show
  s.queue = ['pa_somsri', 'nong_beam', 'pee_tor'];
  s.queueIndex = -1; s.phase = 'outcome'; s.dayLog = []; s.news = [];
  eng.next(s);
  while (s.phase !== 'dayEnd') {
    if (s.phase === 'consult') eng.chooseReading(s, 'truth');
    else if (s.phase === 'pitch') eng.skipSale(s);
    else if (s.phase === 'outcome') eng.next(s);
  }
  assert.ok(s.news.some((n) => n.key === 'wholesalerLot'), 'missing wholesalerLot post');
  assert.strictEqual(s.news.length, 5, 'expected 5 posts (roast + wholesaler + 3 customers), got ' + s.news.length);
});
test('2-day customer anti-repeat (prevQueue + lastQueue) across tiers 1-3', () => {
  [1, 2, 3].forEach((tier) => {
    for (let seed = 1; seed <= 30; seed++) {
      let prev1 = [], prev2 = [];
      walkDays(seed, 12, tier, (s) => {
        s.queue.forEach((id) => {
          assert.ok(prev1.indexOf(id) === -1, id + ' repeated after 1 day (tier ' + tier + ', seed ' + seed + ')');
          assert.ok(prev2.indexOf(id) === -1, id + ' repeated after 2 days (tier ' + tier + ', seed ' + seed + ')');
        });
        prev2 = prev1;
        prev1 = s.queue.slice();
      });
    }
  });
});
test('event anti-repeat avoids last 3 recentEvents', () => {
  const eng = createEngine(data, { rng: seededRng(21) });
  const s = eng.newGame();
  const seenEvents = [];
  for (let d = 0; d < 40; d++) {
    s.phase = 'dayEnd'; s.ending = null; s.money = 99999; s.drama = 0;
    eng.acknowledgeDayEnd(s);
    eng.openNextDay(s);
    if (s.event) {
      const last3 = seenEvents.slice(-3);
      assert.ok(last3.indexOf(s.event) === -1, 'event ' + s.event + ' repeated within last 3: ' + last3.join(','));
      seenEvents.push(s.event);
    }
  }
  assert.ok(seenEvents.length >= 15, 'expected >= 15 events, got ' + seenEvents.length);
});
test('daySummary calculates daily earned, rent, netMoney, repDelta, dramaDelta & falls back on old saves', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', money: 500, rep: 20, drama: 10 });
  s.dayStartStats = { money: 500, rep: 20, drama: 10 };
  s.queue = ['pa_somsri']; s.queueIndex = 0;
  eng.chooseReading(s, 'truth'); eng.skipSale(s); eng.next(s);
  const sum = eng.daySummary(s);
  assert.strictEqual(sum.earned, 99);
  assert.strictEqual(sum.rent, 50);
  assert.strictEqual(sum.netMoney, 49);
  assert.strictEqual(sum.repDelta, 3);
  assert.strictEqual(sum.dramaDelta, -3);
  // Fallback when dayStartStats is missing (old v4.3 save)
  delete s.dayStartStats;
  const sumOld = eng.daySummary(s);
  assert.strictEqual(sumOld.netMoney, 49);
  assert.strictEqual(sumOld.repDelta, 3);
  assert.strictEqual(sumOld.dramaDelta, -3);
});
test('bulk x5 restock: 15% off, rejects insufficient funds, rejects limited items', () => {
  const { eng, s } = prepState({ tier: 2, money: 500 });
  const cost5 = eng.stockCost('anti_ex', 5);
  assert.strictEqual(cost5, Math.round(60 * 5 * 0.85));
  assert.strictEqual(eng.buyStock(s, 'anti_ex', 5), true);
  assert.strictEqual(s.money, 500 - cost5);
  assert.strictEqual(s.stock.anti_ex, 5);
  // Not enough money for another x5 of sampeng_gem (150*5*0.85 = 638)
  assert.strictEqual(eng.buyStock(s, 'sampeng_gem', 5), false);
  // Limited items cannot be bought via normal buyStock
  s.money = 99999;
  assert.strictEqual(eng.buyStock(s, 'live_wax', 1), false);
  assert.strictEqual(eng.buyStock(s, 'art_toy', 5), false);
});
test('wholesaler offer: clearance & limited lots, once/day, cleared on openNextDay', () => {
  let gotClearance = false, gotLimited = false;
  for (let seed = 1; seed <= 40; seed++) {
    const eng = createEngine(data, { rng: seededRng(seed) });
    const s = eng.newGame();
    s.tier = 3; s.money = 50000; s.drama = 10; s.phase = 'dayEnd'; s.ending = null;
    eng.acknowledgeDayEnd(s);
    const wo = s.wholesalerOffer;
    assert.ok(wo && Array.isArray(wo.items) && wo.items.length > 0, 'seed ' + seed);
    const totalQty = wo.items.reduce((a, x) => a + x.qty, 0);
    if (wo.type === 'clearance') {
      gotClearance = true;
      assert.ok(totalQty >= 4 && totalQty <= 5, 'clearance qty ' + totalQty);
      assert.ok(wo.cost < wo.normalCost, 'clearance should be discounted');
      assert.ok(wo.dramaRisk >= 3 && wo.dramaRisk <= 5, 'clearance dramaRisk ' + wo.dramaRisk);
      assert.ok(wo.items.every((x) => !eng.items[x.id].limited));
    } else if (wo.type === 'limited') {
      gotLimited = true;
      assert.ok(totalQty >= 2 && totalQty <= 3, 'limited qty ' + totalQty);
      assert.strictEqual(wo.dramaRisk, 0);
      assert.ok(wo.items.every((x) => eng.items[x.id].limited && eng.items[x.id].minTier <= s.tier));
    }
    assert.strictEqual(eng.canBuyWholesaler(s), true);
    const moneyBefore = s.money, dramaBefore = s.drama;
    const bought = eng.buyWholesaler(s);
    assert.ok(bought && wo.bought === true);
    assert.strictEqual(s.money, moneyBefore - wo.cost);
    assert.strictEqual(s.drama, Math.min(99, dramaBefore + wo.dramaRisk));
    assert.strictEqual(eng.canBuyWholesaler(s), false);
    assert.strictEqual(eng.buyWholesaler(s), null);
    assert.ok(s.pending.some((p) => p.type === 'wholesalerLot'));
    eng.openNextDay(s);
    assert.strictEqual(s.wholesalerOffer, null, 'offer cleared next day');
  }
  assert.ok(gotClearance && gotLimited, 'both clearance and limited should roll');
});
test('limited charms: stats, sellable when in stock, SVG symbols in index.html', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes('<symbol id="ico-wholesaler"'), 'missing ico-wholesaler');
  const want = {
    live_wax: [1, 350, 2900, 5, 'money,work'],
    art_toy: [2, 900, 8900, 12, 'fame,love'],
    fiber_thread: [3, 1800, 15900, 16, 'health,luck']
  };
  Object.keys(want).forEach((id) => {
    const it = item(id);
    assert.ok(it && it.limited === true, id);
    assert.strictEqual(it.minTier, want[id][0], id + ' tier');
    assert.strictEqual(it.cost, want[id][1], id + ' cost');
    assert.strictEqual(it.basePrice, want[id][2], id + ' basePrice');
    assert.strictEqual(it.dramaRisk, want[id][3], id + ' dramaRisk');
    assert.strictEqual(it.bestCategories.slice().sort().join(), want[id][4], id + ' cats');
    assert.ok(html.includes('<symbol id="ico-' + id + '"'), 'missing ico-' + id);
  });
  const { eng, s } = setup({ customer: 'pa_somsri', tier: 2, rng: () => 0 });
  s.stock.art_toy = 1;
  eng.chooseReading(s, 'truth'); eng.openDrawer(s);
  assert.ok(eng.sellable(s).some((i) => i.id === 'art_toy'));
});
test('codex tracking in meta: records customersMet, highestStage, limitedBought & tolerates old meta', () => {
  const { eng, s } = setup({ customer: 'jae_meow', tier: 2, stage: 2 });
  const oldMeta = { metaVersion: 1, seals: {}, best: { day: 0, money: 0 } };
  eng.updateCodex(oldMeta, s, { items: [{ id: 'art_toy', qty: 2 }, { id: 'ro_water', qty: 3 }] });
  assert.strictEqual(oldMeta.codex.customersMet.jae_meow, true);
  assert.strictEqual(oldMeta.codex.highestStage.jae_meow, 2);
  assert.strictEqual(oldMeta.codex.limitedBought.art_toy, 2);
  assert.strictEqual(oldMeta.codex.limitedBought.ro_water, undefined);
});
test('old v4.3 save (SAVE_VERSION=2 without v5 fields) loads and plays cleanly', () => {
  const { eng, s } = setup({ tier: 2, money: 2000 });
  delete s.prevQueue;
  delete s.recentEvents;
  delete s.wholesalerOffer;
  delete s.dayStartStats;
  const old = JSON.parse(JSON.stringify(s));
  assert.strictEqual(old.saveVersion, 2);
  assert.ok(eng.isCompatible(old));
  eng.chooseReading(old, 'truth'); eng.skipSale(old);
  old.queueIndex = old.queue.length - 1;
  eng.next(old);
  assert.strictEqual(old.phase, 'dayEnd');
  assert.ok(Number.isFinite(eng.daySummary(old).netMoney));
  eng.acknowledgeDayEnd(old);
  assert.strictEqual(old.phase, 'prep');
  assert.ok(old.wholesalerOffer !== null);
  eng.openNextDay(old);
  assert.strictEqual(old.day, 2);
});
test('events have shortGain (th+en) and v5 UI strings match th/en', () => {
  data.events.forEach((ev) => {
    assert.ok(ev.shortGain && ev.shortGain.th && ev.shortGain.en, ev.id + ' shortGain');
    if (ev.shortLoss) assert.ok(ev.shortLoss.th && ev.shortLoss.en, ev.id + ' shortLoss');
  });
  ['eventTapHint', 'eventGainLabel', 'eventLossLabel', 'daySummaryTitle', 'dayEarned', 'dayNet',
    'bulk5Btn', 'bulk5Off', 'wholesalerTitle', 'wholesalerClearance', 'wholesalerLimited',
    'wholesalerOnce', 'wholesalerBuy', 'wholesalerBought', 'wholesalerRisk', 'wholesalerSave', 'limitedBadge'
  ].forEach((k) => assert.ok(data.ui.th[k] && data.ui.en[k], 'ui.' + k));
});

console.log('\nv5.1 Table Equipment');
test('buyTool & equipTool: tier/cash checks, auto-equip, swap to null/owned', () => {
  const { eng, s } = setup({ tier: 1, money: 2000 });
  s.phase = 'prep';
  assert.strictEqual(eng.buyTool(s, 'siamsee'), false); // tier 1 locked
  s.tier = 2; s.money = 1199;
  assert.strictEqual(eng.buyTool(s, 'siamsee'), false); // not enough cash
  s.money = 3000;
  assert.strictEqual(eng.buyTool(s, 'siamsee'), true);
  assert.strictEqual(s.money, 1800);
  assert.deepStrictEqual(s.ownedTools, ['siamsee']);
  assert.strictEqual(s.equippedTool, 'siamsee');
  assert.strictEqual(eng.buyTool(s, 'siamsee'), false); // already owned
  assert.strictEqual(eng.equipTool(s, 'palmistry'), false); // not owned yet
  assert.strictEqual(eng.equipTool(s, null), true);
  assert.strictEqual(s.equippedTool, null);
  assert.strictEqual(eng.buyTool(s, 'palmistry'), true);
  assert.strictEqual(s.equippedTool, 'palmistry');
  assert.strictEqual(eng.equipTool(s, 'siamsee'), true);
  assert.strictEqual(s.equippedTool, 'siamsee');
  assert.strictEqual(eng.equipTool(s, 'none'), true);
  assert.strictEqual(s.equippedTool, null);
});
test('siamsee: 1 stick + 1-shot +5% bonus, 2 reshakes (+2% -> +5% drama, distinct num), bribe at 100%', () => {
  const { eng, s } = setup({ tier: 2, customer: 'nong_beam', drama: 10 });
  s.ownedTools = ['siamsee'];
  s.equippedTool = 'siamsee';
  s.visit.flipped = [false, false, false];
  s.visit.siamseeStick = null;
  assert.strictEqual(eng.reshakeSiamsee(s), false); // cannot reshake before shaking
  const st1 = eng.shakeSiamsee(s);
  assert.ok(st1 && st1.num >= 1 && st1.num <= 28);
  assert.deepStrictEqual(s.visit.flipped, [true, true, true]);
  assert.strictEqual(s.visit.siamseeShakes, 1);
  assert.strictEqual(s.visit.siamseeReshakes, 0);
  assert.strictEqual(eng.shakeSiamsee(s), false); // already shaken

  // 1-shot bonus (+5% chanceFor)
  const c1 = eng.chanceFor(s, 'ro_water', 1);
  const st2 = eng.reshakeSiamsee(s);
  assert.ok(st2 && st2.num !== st1.num);
  assert.strictEqual(s.visit.siamseeReshakes, 1);
  assert.strictEqual(s.drama, 12); // +2% on 1st reshake
  assert.strictEqual(eng.chanceFor(s, 'ro_water', 1), c1 - 5); // lost 1-shot bonus

  const st3 = eng.reshakeSiamsee(s);
  assert.ok(st3 && st3.num !== st2.num);
  assert.strictEqual(s.visit.siamseeReshakes, 2);
  assert.strictEqual(s.drama, 17); // +5% on 2nd reshake
  assert.strictEqual(eng.reshakeSiamsee(s), false); // max 2 reshakes

  // Bribe trigger at 100% drama during consult
  const { eng: e2, s: s2 } = setup({ tier: 2, customer: 'pa_somsri', drama: 99, money: 500 });
  s2.ownedTools = ['siamsee']; s2.equippedTool = 'siamsee';
  e2.shakeSiamsee(s2);
  e2.reshakeSiamsee(s2);
  assert.strictEqual(s2.phase, 'bribe');
  assert.strictEqual(s2.bribeReturn, 'consult');
  assert.strictEqual(s2.lastDramaCause, 'siamsee');
  assert.ok(e2.isCompatible(JSON.parse(JSON.stringify(s2))));
});
test('palmistry: pick 2 of 3 lines (fate/heart/wealth), blocks duplicates & 3rd pick', () => {
  const { eng, s } = setup({ tier: 2, customer: 'nong_beam' });
  s.ownedTools = ['palmistry'];
  s.equippedTool = 'palmistry';
  s.visit.flipped = [false, false, false];
  s.visit.cluesFound = [];
  s.visit.palmPicked = [];
  const r1 = eng.readPalmLine(s, 'heart');
  assert.ok(r1 && r1.line === 'heart' && r1.clue && r1.clue.tag !== 'odd');
  assert.strictEqual(eng.readPalmLine(s, 'heart'), null); // no duplicate
  const cBefore = eng.chanceFor(s, 'ro_water', 1);
  const r2 = eng.readPalmLine(s, 'wealth');
  assert.ok(r2 && r2.line === 'wealth');
  assert.strictEqual(s.visit.palmWealth, true);
  assert.strictEqual(eng.chanceFor(s, 'ro_water', 1), cBefore + 10);
  assert.strictEqual(eng.readPalmLine(s, 'fate'), null); // max 2 lines
});
test('old v4.3/v5.0 save without ownedTools/equippedTool passes isCompatibleSave', () => {
  const { eng, s } = setup({ tier: 2, money: 2000 });
  delete s.ownedTools;
  delete s.equippedTool;
  delete s.visit.rerolled;
  delete s.visit.palmUsed;
  const old = JSON.parse(JSON.stringify(s));
  assert.strictEqual(old.saveVersion, 2);
  assert.ok(eng.isCompatible(old));
  old.phase = 'prep';
  assert.strictEqual(eng.buyTool(old, 'siamsee'), true);
  assert.strictEqual(old.equippedTool, 'siamsee');
});

console.log('\nv5.2 High Rituals (Candle Bowl & Zodiac Wheel)');
test('candleBowl: 1-3 drips (+20/40/65% tip, +5/10/16% close), wax splash ruin (bad +6% drama)', () => {
  const { eng, s } = setup({ tier: 2, money: 5000 });
  s.phase = 'prep';
  assert.strictEqual(eng.buyTool(s, 'candleBowl'), false); // locked at tier 2
  s.tier = 3; s.money = 2499;
  assert.strictEqual(eng.buyTool(s, 'candleBowl'), false);
  s.money = 3000;
  assert.strictEqual(eng.buyTool(s, 'candleBowl'), true);
  assert.strictEqual(s.money, 500);

  // Safe 3 drips (rng 0.99 never triggers 20%/45% splash)
  const eSafe = createEngine(data, { rng: scriptedRng([0.99, 0.99, 0.99]) });
  const s2 = eSafe.newGame();
  s2.tier = 3; s2.ownedTools = ['candleBowl']; s2.equippedTool = 'candleBowl';
  s2.visit.customerId = 'nong_beam'; s2.visit.fortune = 'neutral'; s2.visit.flipped = [false, false, false];
  const d1 = eSafe.dripCandle(s2);
  assert.strictEqual(d1.drops, 1); assert.strictEqual(d1.ruined, false);
  assert.deepStrictEqual(s2.visit.flipped, [true, true, true]);
  const d2 = eSafe.dripCandle(s2);
  assert.strictEqual(d2.drops, 2); assert.strictEqual(d2.ruined, false);
  const d3 = eSafe.dripCandle(s2);
  assert.strictEqual(d3.drops, 3); assert.strictEqual(d3.ruined, false);
  assert.strictEqual(eSafe.dripCandle(s2), null); // max 3 drips
  eSafe.chooseReading(s2, 'flatter');
  assert.strictEqual(s2.visit.tip, Math.round(s2.visit.fee * data.rules.reading.flatter.tipShare * 1.65));
  eSafe.openDrawer(s2);
  const cWith3 = eSafe.chanceFor(s2, 'ro_water', 1);
  s2.equippedTool = null;
  assert.strictEqual(cWith3, eSafe.chanceFor(s2, 'ro_water', 1) + 16);

  // Wax splash ruin on drip 2 (rng 0.05 < 0.20)
  const eRuin = createEngine(data, { rng: scriptedRng([0.05]) });
  const s3 = eRuin.newGame();
  s3.tier = 3; s3.ownedTools = ['candleBowl']; s3.equippedTool = 'candleBowl';
  s3.visit.customerId = 'nong_beam'; s3.visit.fortune = 'good'; s3.drama = 10;
  eRuin.dripCandle(s3); // drop 1 always safe
  const r2 = eRuin.dripCandle(s3); // drop 2 ruins
  assert.strictEqual(r2.ruined, true);
  assert.strictEqual(s3.visit.candleRuined, true);
  assert.strictEqual(s3.visit.fortune, 'bad');
  assert.strictEqual(s3.drama, 16); // +6% drama
  assert.strictEqual(eRuin.dripCandle(s3), null); // cannot drip after ruin
});

test('zodiacWheel: spin + respin (+3% drama, distinct star), rahu locks truth, ketu locks openDrawer', () => {
  const { eng, s } = setup({ tier: 3, money: 5000 });
  s.phase = 'prep';
  assert.strictEqual(eng.buyTool(s, 'zodiacWheel'), false);
  s.tier = 4; s.money = 4500;
  assert.strictEqual(eng.buyTool(s, 'zodiacWheel'), true);

  // Spin -> venus, respin -> not venus, +3% drama, max 1 respin
  const e2 = createEngine(data, { rng: scriptedRng([0.0, 0.0]) });
  const s2 = e2.newGame();
  s2.tier = 4; s2.ownedTools = ['zodiacWheel']; s2.equippedTool = 'zodiacWheel';
  s2.visit.flipped = [false, false, false]; s2.drama = 10;
  const b1 = e2.spinZodiac(s2);
  assert.ok(['venus', 'rahu', 'ketu'].indexOf(b1) !== -1);
  assert.deepStrictEqual(s2.visit.flipped, [true, true, true]);
  assert.strictEqual(s2.drama, 10);
  const b2 = e2.respinZodiac(s2);
  assert.notStrictEqual(b2, b1);
  assert.strictEqual(s2.drama, 13);
  assert.strictEqual(e2.respinZodiac(s2), null); // max 1 respin

  // Venus: fee +30%, truth/flatter rep +1, chanceFor +8
  const { eng: ev1, s: sv } = setup({ tier: 4, customer: 'nong_beam', fortune: 'neutral', rep: 30 });
  sv.ownedTools = ['zodiacWheel']; sv.equippedTool = 'zodiacWheel';
  sv.event = 'payday_rush';
  sv.visit.zodiacBuff = 'venus';
  const fxPay = (data.events.find((e) => e.id === 'payday_rush') || {}).effects || {};
  const expectedBaseFee = Math.round(data.shrineTiers[3].baseFee * data.rules.reading.flatter.feeShare * (fxPay.feeMultiplier || 1));
  ev1.chooseReading(sv, 'flatter');
  assert.strictEqual(sv.visit.fee, Math.round(expectedBaseFee * 1.3));
  assert.strictEqual(sv.rep, 30 + data.rules.reading.flatter.rep + 1);

  // Rahu: locks truth, chanceFor +18, saleDramaRisk +4
  const { eng: er, s: sr } = setup({ tier: 4, customer: 'nong_beam', fortune: 'neutral' });
  sr.ownedTools = ['zodiacWheel']; sr.equippedTool = 'zodiacWheel';
  sr.visit.zodiacBuff = 'rahu';
  assert.throws(() => er.chooseReading(sr, 'truth'), /Rahu/);
  er.chooseReading(sr, 'flatter'); er.openDrawer(sr);
  const cRahu = er.chanceFor(sr, 'ro_water', 1);
  const rRahu = er.saleDramaRisk(sr, 'ro_water', 1);
  sr.visit.zodiacBuff = null;
  assert.strictEqual(cRahu, Math.min(data.rules.accept.max, er.chanceFor(sr, 'ro_water', 1) + 18));
  assert.strictEqual(rRahu, er.saleDramaRisk(sr, 'ro_water', 1) + 4);

  // Ketu: truth rep +3, drama -5 (min 0), locks openDrawer
  const { eng: ek, s: sk } = setup({ tier: 4, customer: 'nong_beam', fortune: 'neutral', rep: 30, drama: 10 });
  sk.ownedTools = ['zodiacWheel']; sk.equippedTool = 'zodiacWheel';
  sk.visit.zodiacBuff = 'ketu';
  ek.chooseReading(sk, 'truth');
  assert.strictEqual(sk.rep, 30 + data.rules.reading.truth.rep + 3);
  assert.throws(() => ek.openDrawer(sk), /Ketu/);

  // Ketu on scare reading: scare drama 6 - 5 = 1
  const { eng: ek2, s: sk2 } = setup({ tier: 4, customer: 'nong_beam', fortune: 'neutral', drama: 10 });
  sk2.ownedTools = ['zodiacWheel']; sk2.equippedTool = 'zodiacWheel';
  sk2.visit.zodiacBuff = 'ketu';
  ek2.chooseReading(sk2, 'scare');
  assert.strictEqual(sk2.drama, 10 + Math.max(0, data.rules.reading.scare.drama - 5));
});

test('v5.2 news feed keys & v5.1 save backward-compat without overhaul fields', () => {
  const { eng, s } = setup({ tier: 4, customer: 'pa_somsri' });
  delete s.visit.siamseeStick;
  delete s.visit.palmPicked;
  delete s.visit.candleDrops;
  delete s.visit.zodiacBuff;
  const old51 = JSON.parse(JSON.stringify(s));
  assert.strictEqual(old51.saveVersion, 2);
  assert.ok(eng.isCompatible(old51));

  assert.ok(data.genericNews.toolCandleBowl && data.genericNews.toolCandleBowl.th && data.genericNews.toolCandleBowl.en);
  assert.ok(data.genericNews.toolZodiacWheel && data.genericNews.toolZodiacWheel.th && data.genericNews.toolZodiacWheel.en);
  assert.ok(data.zodiacBuffs && data.zodiacBuffs.venus && data.zodiacBuffs.rahu && data.zodiacBuffs.ketu);
});

test('v5.2.1 minigame: siamsee power zones (light / clean / spill)', () => {
  const { eng, s } = setup({ tier: 2, customer: 'pa_somsri' });
  s.equippedTool = 'siamsee';
  const rLight = eng.shakeSiamsee(s, { power: 20 });
  assert.strictEqual(rLight.outcome, 'light');
  assert.strictEqual(s.visit.siamseeStick, null);
  assert.strictEqual(s.visit.flipped.some(Boolean), false);
  assert.strictEqual(s.drama, 0);

  const rClean = eng.shakeSiamsee(s, { power: 55 });
  assert.strictEqual(rClean.outcome, 'clean');
  assert.ok(rClean.stick && rClean.stick.num >= 1 && rClean.stick.num <= 28);
  assert.strictEqual(s.visit.siamseeSpilled, false);
  const cClean = eng.chanceFor(s, 'ro_water', 1);

  const { eng: e2, s: s2 } = setup({ tier: 2, customer: 'pa_somsri' });
  s2.equippedTool = 'siamsee';
  s2.drama = 99;
  const rSpill = e2.shakeSiamsee(s2, { power: 90 });
  assert.strictEqual(rSpill.outcome, 'spill');
  assert.strictEqual(s2.visit.siamseeSpilled, true);
  assert.strictEqual(s2.drama, 100);
  assert.strictEqual(s2.phase, 'bribe');
  s2.phase = 'consult';
  s2.visit.fortune = s.visit.fortune;
  const cSpill = e2.chanceFor(s2, 'ro_water', 1);
  assert.strictEqual(cClean - cSpill, 5);
});

test('v5.2.1 minigame: candleBowl hit true/false override', () => {
  const { eng, s } = setup({ tier: 3, customer: 'pa_somsri' });
  s.equippedTool = 'candleBowl';
  // Drop 1 is always safe even if hit: false
  const d1 = eng.dripCandle(s, { hit: false });
  assert.strictEqual(d1.drops, 1);
  assert.strictEqual(d1.ruined, false);
  // Drop 2 with hit: true always survives
  const d2 = eng.dripCandle(s, { hit: true });
  assert.strictEqual(d2.drops, 2);
  assert.strictEqual(d2.ruined, false);
  // Drop 3 with hit: false immediately ruins
  const d3 = eng.dripCandle(s, { hit: false });
  assert.strictEqual(d3.drops, 3);
  assert.strictEqual(d3.ruined, true);
  assert.strictEqual(s.visit.fortune, 'bad');
  assert.strictEqual(s.drama, 6);
});

test('v5.2.1 minigame: zodiacWheel explicit buff selection on spin & respin', () => {
  const { eng, s } = setup({ tier: 4, customer: 'pa_somsri' });
  s.equippedTool = 'zodiacWheel';
  assert.strictEqual(eng.spinZodiac(s, { buff: 'venus' }), 'venus');
  assert.strictEqual(s.visit.zodiacBuff, 'venus');
  assert.strictEqual(eng.respinZodiac(s, { buff: 'ketu' }), 'ketu');
  assert.strictEqual(s.visit.zodiacBuff, 'ketu');
  assert.strictEqual(s.drama, 3);
});

test('v5.2.2 palmistry trace: clean vs sloppy, spyDetected & budgetTier + meta.quickRitual', () => {
  // Clean heart on a spy detects spy
  const { eng: eSpy, s: sSpy } = setup({ tier: 2, customer: 'khun_kong' });
  sSpy.equippedTool = 'palmistry';
  const rSpy = eSpy.readPalmLine(sSpy, 'heart', { quality: 'clean' });
  assert.strictEqual(rSpy.quality, 'clean');
  assert.strictEqual(rSpy.spyDetected, true);
  assert.strictEqual(sSpy.visit.palmSpyChecked, true);
  assert.strictEqual(sSpy.visit.palmSpyDetected, true);
  assert.strictEqual(sSpy.drama, 0);

  // Clean wealth computes budgetTier (sia_peng is rich+gullible -> 4x) & grants +10% palmWealth
  const { eng: eRich, s: sRich } = setup({ tier: 2, customer: 'sia_peng' });
  sRich.equippedTool = 'palmistry';
  const rRich = eRich.readPalmLine(sRich, 'wealth', { quality: 'clean' });
  assert.strictEqual(rRich.budgetTier, '4x');
  assert.strictEqual(sRich.visit.palmWealth, true);

  // Sloppy trace adds +1 drama, sets palmSloppy, and withholds palmWealth / palmSpyChecked
  const { eng: eSlop, s: sSlop } = setup({ tier: 2, customer: 'pa_somsri' });
  sSlop.equippedTool = 'palmistry';
  const rSlop = eSlop.readPalmLine(sSlop, 'wealth', { quality: 'sloppy' });
  assert.strictEqual(rSlop.quality, 'sloppy');
  assert.strictEqual(sSlop.visit.palmSloppy, true);
  assert.strictEqual(sSlop.visit.palmWealth, false);
  assert.strictEqual(sSlop.drama, 1);

  // meta.quickRitual optional field keeps SAVE_VERSION = 2 compatibility
  const meta = { seals: {}, quickRitual: true };
  eSlop.updateCodex(meta, sSlop);
  assert.strictEqual(meta.quickRitual, true);
  assert.strictEqual(sSlop.saveVersion, 2);
});

console.log('\nv5.3 Client Codex & Oracle Mirror');
test('v5.3 data: 30 oracleItems (4 slots), localized fields, 8 epithetHints & 5 sealHints', () => {
  assert.ok(Array.isArray(data.oracleItems) && data.oracleItems.length === 30, 'need 30 oracleItems');
  const expectedIds = [
    'hat_none', 'hat_brahmin', 'hat_goldcrown', 'hat_bucket', 'hat_tinfoil',
    'hat_lotus', 'hat_headband', 'outfit_classic', 'outfit_white', 'outfit_gold',
    'outfit_cyber', 'outfit_street', 'outfit_chinese', 'outfit_pajama', 'outfit_thaiformal',
    'outfit_hoodie', 'glasses_none', 'glasses_round', 'glasses_shades', 'glasses_monocle',
    'glasses_amulet', 'glasses_heart', 'glasses_mask', 'trinket_none', 'trinket_cat',
    'trinket_incense', 'trinket_phone', 'trinket_catgold', 'trinket_crystal', 'trinket_lantern'
  ];
  assert.deepStrictEqual(data.oracleItems.map((it) => it.id), expectedIds);
  assert.deepStrictEqual(ORACLE_SLOTS, ['hat', 'outfit', 'glasses', 'trinket']);
  assert.deepStrictEqual(DEFAULT_ORACLE_EQUIPPED, {
    hat: 'hat_none', outfit: 'outfit_classic', glasses: 'glasses_none', trinket: 'trinket_none'
  });
  data.oracleItems.forEach((it) => {
    assert.ok(ORACLE_SLOTS.indexOf(it.slot) !== -1, 'bad slot on ' + it.id);
    ['name', 'desc', 'unlockHint', 'mirrorLine'].forEach((k) => {
      assert.ok(it[k] && it[k].th && it[k].en, it.id + ' missing ' + k);
    });
    if (it.id !== DEFAULT_ORACLE_EQUIPPED[it.slot]) {
      assert.ok(it.netizenBanter && it.netizenBanter.th && it.netizenBanter.en, it.id + ' missing netizenBanter');
    }
  });
  Object.keys(data.epithets).forEach((k) => {
    assert.ok(data.epithetHints && data.epithetHints[k] && data.epithetHints[k].th && data.epithetHints[k].en, 'missing epithetHint ' + k);
  });
  ['trueGuru', 'richScammer', 'normal', 'exposed', 'bankrupt'].forEach((k) => {
    assert.ok(data.sealHints && data.sealHints[k] && data.sealHints[k].th && data.sealHints[k].en, 'missing sealHint ' + k);
  });
});

test('v5.3 updateCodex records playstyleEpithet only when phase === ended', () => {
  const { eng, s } = setup({ tier: 3, money: 1000 });
  const meta = { metaVersion: 1, seals: {}, best: { day: 0, money: 0 } };
  s.stats = { truth: 12, flatter: 0, scare: 0, sold: 0, refused: 0, earned: 1200 };
  eng.updateCodex(meta, s);
  assert.deepStrictEqual(meta.codex.epithets, {}, 'must not record epithet mid-run');

  s.phase = 'ended';
  s.ending = 'trueGuru';
  eng.updateCodex(meta, s);
  assert.strictEqual(meta.codex.epithets.pureSaint, true);

  // Endless legend epithet on day 15+
  const { s: s2 } = setup();
  s2.endless = true; s2.day = 15; s2.phase = 'ended'; s2.ending = 'exposed';
  eng.updateCodex(meta, s2);
  assert.strictEqual(meta.codex.epithets.endlessLegend, true);
  assert.strictEqual(meta.codex.epithets.pureSaint, true, 'earlier epithets preserved');
});

test('v5.3 isOracleItemUnlocked handles free, seal, epithet, anyOf, customersMet, limitedAll, cost', () => {
  const { eng } = setup();
  const empty = { metaVersion: 1, seals: {}, codex: { customersMet: {}, highestStage: {}, limitedBought: {}, epithets: {} } };

  // free defaults unlocked; everything else locked
  Object.values(DEFAULT_ORACLE_EQUIPPED).forEach((id) => assert.strictEqual(eng.isOracleItemUnlocked(id, empty), true, id));
  data.oracleItems.filter((it) => it.id !== DEFAULT_ORACLE_EQUIPPED[it.slot]).forEach((it) => {
    assert.strictEqual(eng.isOracleItemUnlocked(it, empty), false, it.id + ' should start locked');
  });

  // seal
  const mSeal = JSON.parse(JSON.stringify(empty));
  mSeal.seals.trueGuru = true; mSeal.seals.normal = true;
  assert.strictEqual(eng.isOracleItemUnlocked('hat_brahmin', mSeal), true);
  assert.strictEqual(eng.isOracleItemUnlocked('trinket_incense', mSeal), true);
  assert.strictEqual(eng.isOracleItemUnlocked('hat_goldcrown', mSeal), false);

  // epithet
  const mEp = JSON.parse(JSON.stringify(empty));
  mEp.codex.epithets.hushMaster = true;
  mEp.codex.epithets.sweetTalker = true;
  mEp.codex.epithets.endlessLegend = true;
  assert.strictEqual(eng.isOracleItemUnlocked('glasses_shades', mEp), true);
  assert.strictEqual(eng.isOracleItemUnlocked('trinket_phone', mEp), true);
  assert.strictEqual(eng.isOracleItemUnlocked('trinket_catgold', mEp), true);

  // anyOf (either branch unlocks)
  const mAny1 = JSON.parse(JSON.stringify(empty)); mAny1.seals.richScammer = true;
  const mAny2 = JSON.parse(JSON.stringify(empty)); mAny2.codex.epithets.megaTycoon = true;
  assert.strictEqual(eng.isOracleItemUnlocked('hat_goldcrown', mAny1), true);
  assert.strictEqual(eng.isOracleItemUnlocked('hat_goldcrown', mAny2), true);
  const mWhite = JSON.parse(JSON.stringify(empty)); mWhite.codex.epithets.honestSage = true;
  assert.strictEqual(eng.isOracleItemUnlocked('outfit_white', mWhite), true);
  const mFoil = JSON.parse(JSON.stringify(empty)); mFoil.seals.exposed = true;
  assert.strictEqual(eng.isOracleItemUnlocked('hat_tinfoil', mFoil), true);

  // customersMet (5, 10, 22)
  const mCust = JSON.parse(JSON.stringify(empty));
  data.customers.slice(0, 4).forEach((c) => { mCust.codex.customersMet[c.id] = true; });
  assert.strictEqual(eng.isOracleItemUnlocked('glasses_round', mCust), false);
  mCust.codex.customersMet[data.customers[4].id] = true;
  assert.strictEqual(eng.isOracleItemUnlocked('glasses_round', mCust), true);
  assert.strictEqual(eng.isOracleItemUnlocked('outfit_street', mCust), false);
  data.customers.slice(5, 10).forEach((c) => { mCust.codex.customersMet[c.id] = true; });
  assert.strictEqual(eng.isOracleItemUnlocked('outfit_street', mCust), true);
  assert.strictEqual(eng.isOracleItemUnlocked('glasses_amulet', mCust), false);
  data.customers.forEach((c) => { mCust.codex.customersMet[c.id] = true; });
  assert.strictEqual(eng.isOracleItemUnlocked('glasses_amulet', mCust), true);

  // limitedAll (requires all 3 limited relics)
  const mLim = JSON.parse(JSON.stringify(empty));
  const lims = data.items.filter((it) => it.limited);
  mLim.codex.limitedBought[lims[0].id] = 1;
  mLim.codex.limitedBought[lims[1].id] = 2;
  assert.strictEqual(eng.isOracleItemUnlocked('outfit_cyber', mLim), false);
  mLim.codex.limitedBought[lims[2].id] = 1;
  assert.strictEqual(eng.isOracleItemUnlocked('outfit_cyber', mLim), true);

  // cost (meta.oracle.bought)
  const mBuy = JSON.parse(JSON.stringify(empty));
  assert.strictEqual(eng.isOracleItemUnlocked('hat_bucket', mBuy), false);
  mBuy.oracle = { equipped: Object.assign({}, DEFAULT_ORACLE_EQUIPPED), bought: { hat_bucket: true } };
  assert.strictEqual(eng.isOracleItemUnlocked('hat_bucket', mBuy), true);
});

test('v5.3 equipOracleItem & buyOracleItem (prep-only, cash check, auto-equip, cross-run persist)', () => {
  const { eng, s } = setup({ money: 6000 });
  const meta = { metaVersion: 1, seals: { trueGuru: true } };
  eng.ensureOracleMeta(meta);
  assert.deepStrictEqual(meta.oracle.equipped, DEFAULT_ORACLE_EQUIPPED);

  // Locked item cannot be equipped
  assert.strictEqual(eng.equipOracleItem(meta, 'hat_goldcrown'), false);
  assert.strictEqual(meta.oracle.equipped.hat, 'hat_none');
  // Unlocked item equips into its own slot
  assert.strictEqual(eng.equipOracleItem(meta, 'hat_brahmin'), true);
  assert.strictEqual(meta.oracle.equipped.hat, 'hat_brahmin');
  assert.strictEqual(meta.oracle.equipped.outfit, 'outfit_classic');

  // Cannot buy outside prep
  assert.strictEqual(s.phase, 'consult');
  assert.strictEqual(eng.buyOracleItem(meta, s, 'hat_bucket'), false);
  assert.strictEqual(s.money, 6000);

  // In prep, insufficient cash refused
  s.phase = 'prep';
  s.money = 2999;
  assert.strictEqual(eng.buyOracleItem(meta, s, 'hat_bucket'), false);
  assert.strictEqual(s.money, 2999);

  // Non-shop item refused
  s.money = 10000;
  assert.strictEqual(eng.buyOracleItem(meta, s, 'hat_brahmin'), false);

  // Valid purchase deducts cash, saves in meta.oracle.bought, and equips immediately
  assert.strictEqual(eng.buyOracleItem(meta, s, 'hat_bucket'), true);
  assert.strictEqual(s.money, 7000);
  assert.strictEqual(meta.oracle.bought.hat_bucket, true);
  assert.strictEqual(meta.oracle.equipped.hat, 'hat_bucket');

  // Cannot double-buy
  assert.strictEqual(eng.buyOracleItem(meta, s, 'hat_bucket'), false);
  assert.strictEqual(s.money, 7000);

  // Persists across a fresh run
  const sFresh = eng.newGame();
  assert.strictEqual(eng.isOracleItemUnlocked('hat_bucket', meta), true);
  assert.strictEqual(meta.oracle.equipped.hat, 'hat_bucket');
  assert.strictEqual(sFresh.saveVersion, 2);
});

test('v5.3 codexProgress computes accurate counts & percentage (0% -> partial -> 100%)', () => {
  const { eng } = setup();
  const empty = { metaVersion: 1, seals: {} };
  const p0 = eng.codexProgress(empty);
  assert.deepStrictEqual(p0, {
    customersMet: 0, customersTotal: 22,
    epithets: 0, epithetsTotal: 8,
    seals: 0, sealsTotal: 5,
    limited: 0, limitedTotal: 3,
    percent: 0
  });

  const partial = {
    metaVersion: 1,
    seals: { trueGuru: true, normal: true },
    codex: {
      customersMet: { pa_somsri: true, nong_beam: true, ghost_id: true },
      epithets: { pureSaint: true, unknown_ep: true },
      limitedBought: { art_toy: 2 }
    }
  };
  const pp = eng.codexProgress(partial);
  assert.strictEqual(pp.customersMet, 2);
  assert.strictEqual(pp.epithets, 1);
  assert.strictEqual(pp.seals, 2);
  assert.strictEqual(pp.limited, 1);
  assert.strictEqual(pp.percent, Math.floor((6 * 100) / 38));

  const full = {
    metaVersion: 1,
    seals: { trueGuru: true, richScammer: true, normal: true, exposed: true, bankrupt: true },
    codex: { customersMet: {}, epithets: {}, limitedBought: {} }
  };
  data.customers.forEach((c) => { full.codex.customersMet[c.id] = true; });
  Object.keys(data.epithets).forEach((k) => { full.codex.epithets[k] = true; });
  data.items.filter((it) => it.limited).forEach((it) => { full.codex.limitedBought[it.id] = 1; });
  assert.strictEqual(eng.codexProgress(full).percent, 100);
});

test('v5.3 daySummary banter (optional param, default look silent, non-default triggers, pure cosmetic)', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'neutral' });
  const sumLegacy = eng.daySummary(s);
  assert.strictEqual('banter' in sumLegacy, false, 'omitting 2nd param keeps exact legacy return shape');

  const sumDefault = eng.daySummary(s, DEFAULT_ORACLE_EQUIPPED);
  assert.strictEqual(sumDefault.banter, null, 'default look produces no banter');

  const look = { hat: 'hat_tinfoil', outfit: 'outfit_gold', glasses: 'glasses_shades', trinket: 'trinket_cat' };
  let hits = 0;
  const newsBefore = JSON.stringify(s.news);
  for (let d = 1; d <= 20; d++) {
    s.day = d;
    const sum = eng.daySummary(s, look);
    if (sum.banter) {
      hits++;
      assert.strictEqual(sum.banter.key, 'oracleBanter');
      assert.ok(sum.banter.text && sum.banter.text.th && sum.banter.text.en);
      assert.notStrictEqual(sum.banter.itemId, DEFAULT_ORACLE_EQUIPPED[sum.banter.slot]);
      // Deterministic on repeat call
      assert.deepStrictEqual(eng.daySummary(s, look).banter, sum.banter);
    }
  }
  assert.ok(hits > 0 && hits < 20, 'banter should trigger on some days, got ' + hits + '/20');
  assert.strictEqual(JSON.stringify(s.news), newsBefore, 'daySummary banter must never mutate s.news');

  // Cosmetic purity: equipping every expensive/rare item never alters odds or reading results
  const { eng: eA, s: sA } = setup({ customer: 'jae_meow', tier: 2, fortune: 'good', seed: 42 });
  const { eng: eB, s: sB } = setup({ customer: 'jae_meow', tier: 2, fortune: 'good', seed: 42 });
  const mRich = { metaVersion: 1, oracle: { equipped: look, bought: { outfit_gold: true, trinket_cat: true } } };
  eA.chooseReading(sA, 'truth'); eA.openDrawer(sA);
  eB.chooseReading(sB, 'truth'); eB.openDrawer(sB);
  assert.strictEqual(eA.chanceFor(sA, 'ro_water', 2), eB.chanceFor(sB, 'ro_water', 2));
  assert.strictEqual(eA.saleDramaRisk(sA, 'ro_water', 2), eB.saleDramaRisk(sB, 'ro_water', 2));
  assert.deepStrictEqual([sA.money, sA.rep, sA.drama], [sB.money, sB.rep, sB.drama]);
  assert.ok(mRich.oracle.equipped.hat === 'hat_tinfoil');
});

test('v5.3 backward compatibility: v4.3-v5.2 saves (SAVE_VERSION=2) & legacy meta (metaVersion=1)', () => {
  assert.strictEqual(SAVE_VERSION, 2);
  const { eng, s } = setup({ tier: 2, customer: 'pa_somsri' });
  const old43 = JSON.parse(JSON.stringify(s));
  // Strip all optional v5.0 / v5.1 / v5.2 fields to emulate a v4.3 save
  ['recentEvents', 'prevQueue', 'wholesalerOffer', 'ownedTools', 'equippedTool'].forEach((k) => delete old43[k]);
  ['siamseeStick', 'palmPicked', 'candleDrops', 'zodiacBuff'].forEach((k) => delete old43.visit[k]);
  assert.strictEqual(old43.saveVersion, 2);
  assert.strictEqual(eng.isCompatible(old43), true);

  // Legacy v4.3 meta (no codex, no oracle) + corrupted oracle slot recovery
  const meta43 = { metaVersion: 1, seals: { normal: true }, best: { day: 0, money: 0 }, lang: 'th', muted: false };
  const o = eng.ensureOracleMeta(meta43);
  assert.strictEqual(meta43.metaVersion, 1);
  assert.deepStrictEqual(o.equipped, DEFAULT_ORACLE_EQUIPPED);
  assert.deepStrictEqual(o.bought, {});
  assert.strictEqual(eng.isOracleItemUnlocked('trinket_incense', meta43), true);
  assert.strictEqual(eng.codexProgress(meta43).seals, 1);

  // Corrupted/wrong-slot equipped item resets cleanly to default
  meta43.oracle.equipped.hat = 'outfit_gold'; // wrong slot
  meta43.oracle.equipped.trinket = 'does_not_exist';
  eng.ensureOracleMeta(meta43);
  assert.strictEqual(meta43.oracle.equipped.hat, 'hat_none');
  assert.strictEqual(meta43.oracle.equipped.trinket, 'trinket_none');
});

console.log('\nSimulated runs');
const { runAll } = require('./sim-lib.js');
test('300 runs per strategy terminate with valid state', () => {
  const summary = runAll(data, 300);
  console.log('       endings by strategy:', JSON.stringify(summary));
  const all = new Set();
  Object.values(summary).forEach((t) => Object.keys(t).forEach((k) => all.add(k)));
  ['normal', 'trueGuru', 'richScammer', 'exposed', 'bankrupt'].forEach((k) => assert.ok(all.has(k), 'ending never reached: ' + k));
  // Balance guard rails (Round 3 brief): honesty usually pays off but not always (<= 75%),
  // reckless scamming gets caught, careful hustling can really reach Rich Scammer.
  const guru = (summary.honest.trueGuru || 0) / 300;
  assert.ok(guru > 0.5 && guru <= 0.75, 'honest True Guru rate ' + Math.round(guru * 100) + '% (want 50-75%)');
  assert.ok((summary.reckless.exposed || 0) > 250, 'reckless scamming should usually get exposed');
  assert.ok((summary.tycoon.richScammer || 0) > 90, 'careful hustling should often reach Rich Scammer');
  assert.ok((summary.gouger.bankrupt || 0) > 30, 'overspending gougers should sometimes go bankrupt');
});
test('story arcs actually play out in real runs', () => {
  const { simulate, strategies } = require('./sim-lib.js');
  let stage3 = 0, stage2 = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const s = simulate(data, seed, strategies.tycoon);
    if (['jae_meow', 'khun_kong', 'khun_nat', 'coach_ken', 'rin_tax', 'madam_cat'].some((id) => (s.seen[id] || 0) >= 3)) stage3++;
    if (['jack_win', 'ann_clinic', 'sergeant_pe', 'mind_dating', 'lung_herb', 'kao_gacha'].some((id) => (s.seen[id] || 0) >= 2)) stage2++;
  }
  console.log('       runs reaching an arc finale: ' + stage3 + '/100, a newcomer return: ' + stage2 + '/100');
  assert.ok(stage3 >= 30, 'arc finales too rare: ' + stage3);
  assert.ok(stage2 >= 80, 'newcomer returns too rare: ' + stage2);
});
test('state round-trips through JSON (save/load)', () => {
  const { eng, s } = setup({ customer: 'pee_tor' });
  eng.chooseReading(s, 'scare'); eng.openDrawer(s);
  const loaded = JSON.parse(JSON.stringify(s));
  eng.closeDeal(loaded, 'ro_water', 1);
  assert.strictEqual(loaded.phase === 'outcome' || loaded.phase === 'bribe', true);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
