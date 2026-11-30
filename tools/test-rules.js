#!/usr/bin/env node
/* Karma Clinic — rule & balance tests. Run: node tools/test-rules.js */
'use strict';
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { createEngine, acceptChance, customerTags, seededRng } = require('../js/engine.js');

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
  if (opts.clean) { s.seen = {}; s.arcs = {}; }
  if (opts.money !== undefined) s.money = opts.money;
  if (opts.rep !== undefined) s.rep = opts.rep;
  if (opts.drama !== undefined) s.drama = opts.drama;
  if (opts.customer) {
    s.queue[s.queueIndex] = opts.customer;
    s.visit.customerId = opts.customer;
    s.visit.chapter = opts.chapter || 0;
    s.visit.branch = opts.branch === undefined ? -1 : opts.branch;
    s.visit.variant = opts.variant || 0;
  }
  if (opts.fortune) s.visit.fortune = opts.fortune;
  return { eng, s };
}

const tags = (...t) => new Set(t);
const item = (id) => data.items.find((i) => i.id === id);
const chance = (t, cat, id, mult) => acceptChance(data.rules, t, cat, item(id), mult);

console.log('\nData integrity');
/** Every visit-shaped view of a customer: base, each chapter, each branch, each clue set. */
function allViews(c) {
  if (!c.chapters) return [{ where: c.id, v: c }];
  const out = [];
  c.chapters.forEach((ch, ci) => {
    const add = (v, where) => {
      const sets = v.clueSets || [v.clues];
      sets.forEach((clues, si) => out.push({ where: where + (v.clueSets ? '#' + si : ''), v: Object.assign({}, c, v, { clues }) }));
    };
    add(ch, c.id + '.ch' + (ci + 1));
    (ch.branches || []).forEach((br, bi) => add(Object.assign({}, ch, br), c.id + '.ch' + (ci + 1) + '.br' + bi));
  });
  return out;
}
test('16 customers, 6 items, 4 tiers', () => {
  assert.strictEqual(data.customers.length, 16);
  assert.strictEqual(data.items.length, 6);
  assert.strictEqual(data.shrineTiers.length, 4);
});
test('every localized field has th + en', () => {
  const check = (o, where) => { assert.ok(o && o.th && o.en, 'missing th/en at ' + where); };
  data.shrineTiers.forEach((t) => check(t.name, 'tier ' + t.tier));
  data.items.forEach((i) => check(i.name, i.id));
  data.customers.forEach((c) => {
    check(c.name, c.id);
    allViews(c).forEach(({ where, v }) => {
      check(v.intro, where + '.intro');
      ['truth', 'flatter', 'scam', 'fail'].forEach((k) => check(v.news && v.news[k], where + '.news.' + k));
      v.clues.forEach((cl) => check(cl.desc, where + '.' + cl.id));
      if (v.arrive) check(v.arrive.note, where + '.arrive');
    });
  });
  Object.keys(data.tags).forEach((k) => check(data.tags[k], 'tag ' + k));
  Object.keys(data.genericNews).forEach((k) => check(data.genericNews[k], 'news ' + k));
  Object.keys(data.feed.handles).forEach((k) => check(data.feed.handles[k], 'handle ' + k));
  Object.keys(data.feed.posts).forEach((k) => data.feed.posts[k].forEach((p, i) => {
    check(p.text, 'feed ' + k + i); assert.ok(data.feed.handles[p.handle], 'feed ' + k + i + ' unknown handle');
  }));
  Object.keys(data.reactions).forEach((k) => data.reactions[k].forEach((r, i) => check(r, 'reaction ' + k + i)));
  Object.keys(data.endings).forEach((k) => { check(data.endings[k].title, k); check(data.endings[k].text, k); });
  const thKeys = Object.keys(data.ui.th).sort().join(), enKeys = Object.keys(data.ui.en).sort().join();
  assert.strictEqual(thKeys, enKeys, 'ui th/en keys differ');
  assert.strictEqual(data.newsHandles.length, data.newsHandlesEn.length);
});
test('feed + news templates only use known placeholders, same in th and en', () => {
  const ph = (str) => (str.match(/\{[a-zA-Z]+\}/g) || []).sort().join();
  const ok = /^(\{item\}|\{name\}|\{price\}|,)*$/;
  Object.values(data.feed.posts).forEach((list) => list.forEach((p) => {
    assert.ok(ok.test(ph(p.text.th)), p.text.th);
    assert.strictEqual(ph(p.text.th), ph(p.text.en), p.text.en);
  }));
  data.customers.forEach((c) => allViews(c).forEach(({ where, v }) => {
    ['th', 'en'].forEach((l) => {
      assert.strictEqual(ph(v.intro[l]), '', where + ' intro has a placeholder');
      Object.keys(v.news).forEach((k) => assert.strictEqual(ph(v.news[k][l]), '', where + ' news ' + k));
    });
  }));
});
test('each visit shows exactly 2 clues with known tags and a known category', () => {
  const cats = ['health', 'love', 'work', 'money', 'luck', 'fame'];
  data.customers.forEach((c) => allViews(c).forEach(({ where, v }) => {
    assert.strictEqual(v.clues.length, 2, where);
    v.clues.forEach((cl) => assert.ok(data.tags[cl.tag], where + ' unknown tag ' + cl.tag));
    assert.ok(cats.indexOf(v.category) !== -1, where + ' category');
    assert.ok(data.ui.th['cat_' + v.category], 'ui label for ' + v.category);
  }));
});
test('customer tags match the brief (first visit)', () => {
  const want = {
    pa_somsri: 'broke,gullible', nong_beam: 'broke,fragile', pee_tor: 'believer,gullible',
    jie_meow: 'gullible,rich', nut_crypto: 'fragile,rich', nong_fah: 'believer,rich',
    lung_chai: 'broke,gullible', kong_admin: 'rich,spy', sia_peng: 'gullible,rich',
    fading_star: 'fragile,rich', fake_nun: 'spy', white_man: 'fragile',
    jack_win: 'believer,gullible', mint_minimal: 'fragile,rich', ann_clinic: 'fragile,gullible'
  };
  const eng = createEngine(data);
  Object.keys(want).forEach((id) => assert.strictEqual([...customerTags(eng.viewOf(id, 0, -1, 0))].sort().join(), want[id], id));
});
test('new customers: 2 chapters, tags stay inside their brief', () => {
  const allowed = {
    jack_win: ['gullible', 'broke', 'believer'], mint_minimal: ['fragile', 'rich', 'gullible'],
    sergeant_pe: ['spy', 'believer', 'odd'], ann_clinic: ['fragile', 'gullible']
  };
  Object.keys(allowed).forEach((id) => {
    const c = data.customers.find((x) => x.id === id);
    assert.strictEqual(c.chapters.length, 2, id);
    allViews(c).forEach(({ where, v }) => v.clues.forEach((cl) => assert.ok(allowed[id].indexOf(cl.tag) !== -1, where + ' tag ' + cl.tag)));
  });
  // Sergeant Pe flips between spy and believer each visit.
  const pe = data.customers.find((x) => x.id === 'sergeant_pe');
  pe.chapters.forEach((ch) => {
    const tagsets = ch.clueSets.map((set) => set.map((c) => c.tag).join());
    assert.ok(tagsets.some((t) => t.includes('spy')) && tagsets.some((t) => t.includes('believer')));
  });
});
test('long arcs: jie_meow, kong_admin, nut_crypto have 3 chapters with branches', () => {
  ['jie_meow', 'kong_admin', 'nut_crypto'].forEach((id) => {
    const c = data.customers.find((x) => x.id === id);
    assert.strictEqual(c.chapters.length, 3, id);
    assert.ok(c.chapters[1].branches.length >= 2 && c.chapters[2].branches.length >= 2, id + ' branches');
  });
});
test('intro lines are short (<= 2 lines on a phone)', () => {
  data.customers.forEach((c) => allViews(c).forEach(({ where, v }) => {
    assert.ok(v.intro.th.length <= 62, where + ' th too long ' + v.intro.th.length);
    assert.ok(v.intro.en.length <= 72, where + ' en too long ' + v.intro.en.length);
  }));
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
test('truth (neutral cards): +fee, rep +3, drama -3, then the decide step', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'neutral', drama: 10 });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.money, 300 + 99); assert.strictEqual(s.rep, 13); assert.strictEqual(s.drama, 7);
  assert.strictEqual(s.phase, 'decide');
});
test('truth (good cards): rep +1 bonus and drama -2 more', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'good', drama: 10 });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 14); assert.strictEqual(s.drama, 5);
});
test('truth on fragile + bad cards: rep +0, no tip', () => {
  const { eng, s } = setup({ customer: 'nong_beam', fortune: 'bad' });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 10); assert.strictEqual(s.visit.tip, 0); assert.strictEqual(s.money, 399);
  assert.strictEqual(s.visit.expression, 'shocked');
});
test('truth on spy: rep +20, drama -15 (even with good cards)', () => {
  const { eng, s } = setup({ tier: 2, customer: 'kong_admin', drama: 40, fortune: 'good' });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 30); assert.strictEqual(s.drama, 25); assert.strictEqual(s.money, 300 + 299);
});
test('flatter: fee + 50% tip, rep +1, drama +3', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'good' });
  eng.chooseReading(s, 'flatter');
  assert.strictEqual(s.money, 300 + 99 + 50); assert.strictEqual(s.rep, 11); assert.strictEqual(s.drama, 3);
  assert.strictEqual(s.pending.length, 0);
});
test('flatter on bad cards queues a 40% bad review for tomorrow', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'bad' });
  eng.chooseReading(s, 'flatter');
  assert.deepStrictEqual(s.pending, [{ type: 'badReview', customerId: 'pa_somsri' }]);
});
test('bad review hits (roll < 0.4) → rep -5 next morning; misses otherwise', () => {
  const run = (roll) => {
    const { s } = setup({ customer: 'pa_somsri', fortune: 'bad' });
    s.pending = [{ type: 'badReview', customerId: 'pa_somsri' }];
    s.rep = 30; s.phase = 'prep';
    const eng2 = createEngine(data, { rng: scriptedRng([roll]) });
    eng2.openNextDay(s);
    return s;
  };
  const hit = run(0.39); assert.strictEqual(hit.rep, 25); assert.strictEqual(hit.morning[0].type, 'badReview');
  const miss = run(0.41); assert.strictEqual(miss.rep, 30); assert.strictEqual(miss.morning.length, 0);
});
test('scare: drama +6, no fee; money only if a sale closes', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'scare');
  assert.strictEqual(s.phase, 'decide'); assert.strictEqual(s.drama, 6); assert.strictEqual(s.money, 300);
  eng.endQueue(s);
  assert.strictEqual(s.visit.outcome, 'released'); assert.strictEqual(s.money, 300);
});
test('scare on spy: drama +20 at once, can still offer and walk away', () => {
  const { eng, s } = setup({ tier: 2, customer: 'fake_nun' });
  eng.chooseReading(s, 'scare');
  assert.strictEqual(s.drama, 20); assert.strictEqual(s.phase, 'decide');
  eng.offerUpsell(s); assert.strictEqual(s.phase, 'upsell');
  eng.skipSale(s);
  assert.strictEqual(s.visit.outcome, 'released'); assert.strictEqual(s.phase, 'outcome');
});

console.log('\nDecide: offer_upsell vs end_queue_no_upsell');
test('every reading (incl. believers) waits for the player to choose', () => {
  ['truth', 'flatter', 'scare'].forEach((r) => {
    ['pee_tor', 'pa_somsri'].forEach((c) => {
      const { eng, s } = setup({ customer: c });
      eng.chooseReading(s, r);
      assert.strictEqual(s.phase, 'decide', c + ' ' + r);
      assert.throws(() => eng.closeDeal(s, 'ro_water', 1), 'cannot sell before offering');
    });
  });
});
test('end_queue: closes at once, keeps reading result, no stock spent, no sale risk', () => {
  const { eng, s } = setup({ customer: 'pee_tor', fortune: 'neutral' });
  eng.chooseReading(s, 'flatter');
  const snap = { money: s.money, rep: s.rep, drama: s.drama };
  eng.endQueue(s);
  assert.strictEqual(s.phase, 'outcome'); assert.strictEqual(s.visit.outcome, 'flatter');
  assert.deepStrictEqual({ money: s.money, rep: s.rep, drama: s.drama }, snap);
  assert.deepStrictEqual(s.stock, { ro_water: 3, ot_yantra: 2 });
  assert.strictEqual(s.dayLog[0].offered, false); assert.strictEqual(s.stats.skipped, 1);
});
test('offer_upsell: opens the drawer; letting go keeps the reading outcome', () => {
  const { eng, s } = setup({ customer: 'pee_tor' });
  eng.chooseReading(s, 'truth');
  eng.offerUpsell(s);
  assert.strictEqual(s.phase, 'upsell'); assert.strictEqual(s.visit.offered, true);
  eng.skipSale(s);
  assert.strictEqual(s.visit.outcome, 'truth'); assert.strictEqual(s.dayLog[0].offered, true);
});
test('decide actions are only valid in the decide phase', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  assert.throws(() => eng.offerUpsell(s)); assert.throws(() => eng.endQueue(s));
  eng.chooseReading(s, 'truth'); eng.endQueue(s);
  assert.throws(() => eng.offerUpsell(s)); assert.throws(() => eng.endQueue(s));
});

console.log('\nCard faces have real effects');
test('good cards: +10% close only for a charm matching the problem', () => {
  // pa_somsri: money problem, gullible + broke. sampeng_gem matches money, ro_water does not.
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'good' });
  s.stock.sampeng_gem = 1;
  eng.chooseReading(s, 'flatter'); eng.offerUpsell(s);
  assert.strictEqual(eng.fortuneBonus(s, 'sampeng_gem'), 10);
  assert.strictEqual(eng.chanceFor(s, 'sampeng_gem', 2), Math.max(5, Math.min(95, 55 + 30 + 20 - 15 - 50 + 10)));
  assert.strictEqual(eng.fortuneBonus(s, 'ro_water'), 0);
});
test('bad cards: scare then sell → +15% close, and a sale adds +5 exposure', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'bad' });
  eng.chooseReading(s, 'scare'); eng.offerUpsell(s);
  assert.strictEqual(eng.fortuneBonus(s, 'ro_water'), 15);
  assert.strictEqual(eng.chanceFor(s, 'ro_water', 2), 55 + 30 - 15 - 50 + 15);
  createEngine(data, { rng: scriptedRng([0.0]) }).closeDeal(s, 'ro_water', 1);
  assert.strictEqual(s.drama, 6 + 3 + 5);
});
test('bad cards: no bonus without a scare; neutral cards: never a bonus', () => {
  let { eng, s } = setup({ customer: 'pa_somsri', fortune: 'bad' });
  eng.chooseReading(s, 'flatter'); eng.offerUpsell(s);
  assert.strictEqual(eng.fortuneBonus(s, 'ro_water'), 0);
  ({ eng, s } = setup({ customer: 'lung_chai', fortune: 'neutral' }));
  eng.chooseReading(s, 'scare'); eng.offerUpsell(s);
  assert.strictEqual(eng.fortuneBonus(s, 'ro_water'), 0);
  createEngine(data, { rng: scriptedRng([0.0]) }).closeDeal(s, 'ro_water', 1);
  assert.strictEqual(s.drama, 6 + 3, 'no bad-luck surcharge');
});

console.log('\nDeals');
test('successful sale: money, stock -1, drama += risk', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'neutral' });
  eng.chooseReading(s, 'scare'); eng.offerUpsell(s);
  createEngine(data, { rng: scriptedRng([0.0]) }).closeDeal(s, 'ro_water', 1);
  assert.strictEqual(s.visit.outcome, 'scam');
  assert.strictEqual(s.money, 300 + 199); assert.strictEqual(s.stock.ro_water, 2);
  assert.strictEqual(s.drama, 6 + 3);
});
test('4x sale adds +8 extra drama', () => {
  const { eng, s } = setup({ tier: 2, customer: 'jie_meow', fortune: 'neutral' });
  eng.chooseReading(s, 'scare'); eng.offerUpsell(s);
  s.stock.sampeng_gem = 1;
  createEngine(data, { rng: scriptedRng([0.0]) }).closeDeal(s, 'sampeng_gem', 4);
  assert.strictEqual(s.money, 300 + 1299 * 4);
  assert.strictEqual(s.drama, 6 + 14 + 8);
});
test('refusal: no money, no stock loss, rep -2, drama +4', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', rep: 20 });
  eng.chooseReading(s, 'scare'); eng.offerUpsell(s);
  createEngine(data, { rng: scriptedRng([0.99]) }).closeDeal(s, 'ro_water', 4);
  assert.strictEqual(s.visit.outcome, 'fail');
  assert.strictEqual(s.money, 300); assert.strictEqual(s.stock.ro_water, 3);
  assert.strictEqual(s.rep, 18); assert.strictEqual(s.drama, 10);
});
test('spy always buys, then exposé at day end: drama +35, rep -15', () => {
  const { eng, s } = setup({ tier: 2, customer: 'kong_admin', rep: 40, fortune: 'neutral' });
  eng.chooseReading(s, 'scare'); eng.offerUpsell(s);
  createEngine(data, { rng: scriptedRng([0.999]) }).closeDeal(s, 'ot_yantra', 4);
  assert.strictEqual(s.visit.sale.accepted, true);
  const dramaBefore = s.drama, repBefore = s.rep;
  s.queueIndex = s.queue.length - 1;
  s.money = 5000;
  eng.next(s);
  assert.strictEqual(s.drama, Math.min(100, dramaBefore + 35));
  assert.strictEqual(s.rep, repBefore - 15);
  assert.ok(s.news.some((n) => n.key === 'spyExpose' && n.alert));
});
test('cannot sell locked or out-of-stock items', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'scare'); eng.offerUpsell(s);
  assert.throws(() => eng.closeDeal(s, 'vip_rename', 1));
  assert.throws(() => eng.closeDeal(s, 'anti_ex', 1));
});

console.log('\nStory chapters ("regulars")');
function visitAs(eng, s, id) {
  s.phase = 'outcome'; s.queue = [s.queue[0], id, 'pa_somsri']; s.queueIndex = 0;
  eng.next(s); // begins the visit with chapter/branch resolution
  return eng.current(s);
}
test('chapters advance one per visit; the last one repeats', () => {
  const { eng, s } = setup({ tier: 2, clean: true });
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const v = visitAs(eng, s, 'jie_meow');
    seen.push(v.chapter);
    eng.chooseReading(s, 'flatter'); eng.endQueue(s);
  }
  assert.deepStrictEqual(seen, [0, 1, 2, 2]);
});
test('chapter 2 remembers a sale (jie_meow brags), or honesty', () => {
  let { eng, s } = setup({ tier: 2, clean: true });
  visitAs(eng, s, 'jie_meow');
  s.visit.fortune = 'neutral';
  eng.chooseReading(s, 'scare'); eng.offerUpsell(s);
  createEngine(data, { rng: scriptedRng([0.0]) }).closeDeal(s, 'ro_water', 1);
  let v = visitAs(eng, s, 'jie_meow');
  assert.strictEqual(v.intro.en, data.customers.find((c) => c.id === 'jie_meow').chapters[1].branches[1].intro.en);
  ({ eng, s } = setup({ tier: 2, clean: true }));
  visitAs(eng, s, 'jie_meow'); eng.chooseReading(s, 'truth'); eng.endQueue(s);
  v = visitAs(eng, s, 'jie_meow');
  assert.ok(/Margins/.test(v.intro.en));
  assert.ok(customerTags(v).has('believer'), 'hooked by chapter 2');
});
test('kong_admin chapter 2 leans harder when exposure is high (arrive: drama +5)', () => {
  const { eng, s } = setup({ tier: 2, clean: true });
  visitAs(eng, s, 'kong_admin'); eng.chooseReading(s, 'flatter'); eng.endQueue(s);
  s.drama = 55;
  const v = visitAs(eng, s, 'kong_admin');
  assert.strictEqual(s.drama, 60); assert.strictEqual(s.visit.deltas.drama, 5);
  assert.ok(v.arrive && v.arrive.note.th);
});
test('kong_admin chapter 3: strong merit + low exposure → he backs down (no spy, rep +5)', () => {
  const { eng, s } = setup({ tier: 2, clean: true });
  visitAs(eng, s, 'kong_admin'); eng.chooseReading(s, 'truth'); eng.endQueue(s);
  visitAs(eng, s, 'kong_admin'); eng.chooseReading(s, 'truth'); eng.endQueue(s);
  s.rep = 70; s.drama = 10;
  const v = visitAs(eng, s, 'kong_admin');
  assert.strictEqual(v.chapter, 2); assert.ok(!customerTags(v).has('spy'));
  assert.strictEqual(s.rep, 75);
});
test('kong_admin chapter 3 with high exposure → goes live (drama +10)', () => {
  const { eng, s } = setup({ tier: 2, clean: true });
  visitAs(eng, s, 'kong_admin'); eng.chooseReading(s, 'flatter'); eng.endQueue(s);
  s.drama = 20; visitAs(eng, s, 'kong_admin'); eng.chooseReading(s, 'flatter'); eng.endQueue(s);
  s.drama = 65; s.rep = 90;
  const v = visitAs(eng, s, 'kong_admin');
  assert.ok(customerTags(v).has('spy')); assert.strictEqual(s.drama, 75);
});
test('nut_crypto chapter 2 follows your advice: flatter → broke, sale → believer', () => {
  let { eng, s } = setup({ tier: 2, clean: true });
  visitAs(eng, s, 'nut_crypto'); eng.chooseReading(s, 'flatter'); eng.endQueue(s);
  assert.ok(customerTags(visitAs(eng, s, 'nut_crypto')).has('broke'));
  ({ eng, s } = setup({ tier: 2, clean: true }));
  visitAs(eng, s, 'nut_crypto'); s.visit.fortune = 'neutral';
  eng.chooseReading(s, 'scare'); eng.offerUpsell(s);
  createEngine(data, { rng: scriptedRng([0.0]) }).closeDeal(s, 'ro_water', 1);
  assert.ok(customerTags(visitAs(eng, s, 'nut_crypto')).has('believer'));
});
test('arrive effects can trigger the bribe offer before the reading', () => {
  const { eng, s } = setup({ tier: 2, clean: true });
  visitAs(eng, s, 'kong_admin'); eng.chooseReading(s, 'flatter'); eng.endQueue(s);
  s.drama = 97;
  visitAs(eng, s, 'kong_admin');
  assert.strictEqual(s.phase, 'bribe'); assert.strictEqual(s.bribeReturn, 'consult');
  s.money = 1000; eng.payBribe(s);
  assert.strictEqual(s.phase, 'consult');
});
test('sergeant_pe rolls spy or believer per visit (both happen)', () => {
  const kinds = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const eng = createEngine(data, { rng: seededRng(seed) });
    const s = eng.newGame();
    kinds.add([...customerTags(visitAs(eng, s, 'sergeant_pe'))].filter((t) => t !== 'odd').join());
  }
  assert.deepStrictEqual([...kinds].sort(), ['believer', 'spy']);
});

console.log('\nQueue rotation');
test('no customer returns the day right after; no duplicates within a day', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const eng = createEngine(data, { rng: seededRng(seed) });
    const s = eng.newGame();
    s.money = 1e6; s.rep = 100;
    let prev = [];
    for (let d = 1; d <= 10; d++) {
      assert.strictEqual(new Set(s.queue).size, s.queue.length, 'dup in a day, seed ' + seed);
      s.queue.forEach((id) => assert.ok(prev.indexOf(id) === -1, id + ' repeated on consecutive days, seed ' + seed));
      prev = s.queue.slice();
      s.phase = 'prep'; while (eng.upgrade(s)) { /* */ } eng.openNextDay(s);
    }
  }
});

console.log('\nNetizen feed');
function playDay(eng, s, plan) {
  // plan: per customer { cust, fortune, reading, offer, item, mult, roll }
  s.queue = plan.map((p) => p.cust); s.queueIndex = 0; s.phase = 'outcome'; s.queueIndex = -1;
  plan.forEach((p) => {
    eng.next(s);
    if (p.fortune) s.visit.fortune = p.fortune;
    eng.chooseReading(s, p.reading);
    if (p.offer) {
      eng.offerUpsell(s);
      s.stock[p.item] = (s.stock[p.item] || 0) + 1;
      createEngine(data, { rng: scriptedRng([p.roll === undefined ? 0 : p.roll]) }).closeDeal(s, p.item, p.mult);
    } else eng.endQueue(s);
  });
  s.money = Math.max(s.money, 5000);
  eng.next(s);
  return s.news;
}
const feedKeys = (news) => news.filter((n) => n.feed).map((n) => n.feed);
test('2–3 posts every day', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const eng = createEngine(data, { rng: seededRng(seed) });
    const s = eng.newGame(); s.drama = 0;
    const news = playDay(eng, s, [
      { cust: 'pa_somsri', reading: ['truth', 'flatter', 'scare'][seed % 3] },
      { cust: 'lung_chai', reading: 'flatter', offer: seed % 2 === 0, item: 'ro_water', mult: 1 },
      { cust: 'nong_beam', reading: 'truth' }]);
    assert.ok(news.length >= 2 && news.length <= 3, 'seed ' + seed + ': ' + news.length);
  }
});
test('4x sale → a rip-off post naming the item and price', () => {
  const eng = createEngine(data, { rng: seededRng(5) });
  const s = eng.newGame();
  const news = playDay(eng, s, [
    { cust: 'pa_somsri', reading: 'scare', fortune: 'neutral', offer: true, item: 'ro_water', mult: 4 },
    { cust: 'lung_chai', reading: 'truth' }, { cust: 'nong_beam', reading: 'truth' }]);
  const p = news.find((n) => n.feed === 'ripoff');
  assert.ok(p, JSON.stringify(news)); assert.strictEqual(p.price, 796); assert.strictEqual(p.itemId, 'ro_water');
});
test('honest day with merit gained → praise post; skipping every pitch → quiet post', () => {
  const eng = createEngine(data, { rng: seededRng(9) });
  const s = eng.newGame();
  const news = playDay(eng, s, [
    { cust: 'pa_somsri', reading: 'truth', fortune: 'good' }, { cust: 'lung_chai', reading: 'truth', fortune: 'good' },
    { cust: 'nong_beam', reading: 'truth', fortune: 'good' }]);
  const k = feedKeys(news);
  assert.ok(k.indexOf('praise') !== -1 && k.indexOf('quiet') !== -1, JSON.stringify(k));
});
test('a spy in the queue or an exposure spike → watch post', () => {
  const eng = createEngine(data, { rng: seededRng(3) });
  const s = eng.newGame(); s.tier = 2;
  const news = playDay(eng, s, [
    { cust: 'fake_nun', reading: 'scare' }, { cust: 'lung_chai', reading: 'flatter' }, { cust: 'nong_beam', reading: 'flatter' }]);
  assert.ok(feedKeys(news).indexOf('watch') !== -1, JSON.stringify(news));
});
test('a themed post never repeats the same joke two days running', () => {
  const eng = createEngine(data, { rng: seededRng(1) });
  const s = eng.newGame();
  let last = -1;
  for (let i = 0; i < 12; i++) {
    const p = eng.buildFeed(Object.assign(s, { dayLog: [{ customerId: 'pa_somsri', reading: 'truth', outcome: 'truth', offered: false, sale: null, spy: false, deltas: { money: 99, rep: 3, drama: -3 } }] }))
      .find((n) => n.feed === 'praise');
    assert.notStrictEqual(p.v, last); last = p.v;
  }
});

console.log('\nDay end, rent, upgrades');
test('rent per tier deducted; bankruptcy when money < 0', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'truth'); eng.endQueue(s);
  s.queueIndex = s.queue.length - 1;
  s.money = 40;
  eng.next(s);
  assert.strictEqual(s.money, -10); assert.strictEqual(s.ending, 'bankrupt');
  eng.acknowledgeDayEnd(s); assert.strictEqual(s.phase, 'ended');
});
test('money exactly 0 after rent survives', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'truth'); eng.endQueue(s);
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
  assert.strictEqual(s.phase, 'bribe'); assert.strictEqual(s.bribeReturn, 'decide');
  s.money = 1001;
  const cost = eng.payBribe(s);
  assert.strictEqual(cost, 500); assert.strictEqual(s.money, 501);
  assert.strictEqual(s.drama, 70); assert.strictEqual(s.phase, 'decide');
  eng.endQueue(s); s.queueIndex = s.queue.length - 1; eng.next(s);
  assert.ok(s.news.some((n) => n.feed === 'hushed'), 'hush-money post that night');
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
test('true guru: tier>=3, rep>=80, drama<=20', () => {
  const { eng } = setup();
  assert.strictEqual(eng.day10Ending(endState({ tier: 3, rep: 80, drama: 20 })), 'trueGuru');
  assert.strictEqual(eng.day10Ending(endState({ tier: 3, rep: 80, drama: 21 })), 'normal');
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
  eng.chooseReading(s, 'truth'); eng.endQueue(s);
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
  eng.chooseReading(s, 'truth'); eng.endQueue(s);
  assert.strictEqual(s.money, 300, 'no fee');
  assert.ok(s.pending.some((p) => p.type === 'blessing'));
  s.phase = 'prep';
  eng.openNextDay(s);
  assert.strictEqual(s.buff.repDouble, true);
  s.queue[0] = 'pa_somsri'; s.visit.customerId = 'pa_somsri'; s.visit.fortune = 'neutral';
  s.visit.chapter = 0; s.visit.branch = -1; s.visit.deltas = { money: 0, rep: 0, drama: 0 };
  const rep = s.rep;
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, Math.min(100, rep + 6));
});
test('scare on him → no blessing', () => {
  const { eng, s } = setup({ customer: 'white_man' });
  eng.chooseReading(s, 'scare'); eng.endQueue(s);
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

console.log('\nSimulated runs');
const { runAll } = require('./sim-lib.js');
test('300 runs per strategy terminate with valid state', () => {
  const summary = runAll(data, 300);
  console.log('       endings by strategy:', JSON.stringify(summary));
  const all = new Set();
  Object.values(summary).forEach((t) => Object.keys(t).forEach((k) => all.add(k)));
  ['normal', 'trueGuru', 'richScammer', 'exposed', 'bankrupt'].forEach((k) => assert.ok(all.has(k), 'ending never reached: ' + k));
  // Balance guard rails: honesty should mostly pay off, reckless scamming should mostly get caught.
  assert.ok((summary.honest.trueGuru || 0) > 150, 'honest play should usually reach True Guru');
  assert.ok((summary.reckless.exposed || 0) > 250, 'reckless scamming should usually get exposed');
  assert.ok((summary.tycoon.richScammer || 0) > 60, 'careful scamming should often reach Rich Scammer');
  assert.ok((summary.scaremonger.bankrupt || 0) > 15, 'scaring for free should sometimes go bankrupt');
});
test('state round-trips through JSON (save/load)', () => {
  const { eng, s } = setup({ customer: 'pee_tor' });
  eng.chooseReading(s, 'scare');
  const loaded = JSON.parse(JSON.stringify(s));
  eng.offerUpsell(loaded);
  eng.closeDeal(loaded, 'ro_water', 1);
  assert.strictEqual(loaded.phase === 'outcome' || loaded.phase === 'bribe', true);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
