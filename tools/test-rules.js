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
  if (opts.money !== undefined) s.money = opts.money;
  if (opts.rep !== undefined) s.rep = opts.rep;
  if (opts.drama !== undefined) s.drama = opts.drama;
  if (opts.customer) {
    s.queue[s.queueIndex] = opts.customer;
    s.visit.customerId = opts.customer;
  }
  if (opts.fortune) s.visit.fortune = opts.fortune;
  return { eng, s };
}

const tags = (...t) => new Set(t);
const item = (id) => data.items.find((i) => i.id === id);
const chance = (t, cat, id, mult) => acceptChance(data.rules, t, cat, item(id), mult);

console.log('\nData integrity');
test('12 customers, 6 items, 4 tiers', () => {
  assert.strictEqual(data.customers.length, 12);
  assert.strictEqual(data.items.length, 6);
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
  });
  Object.keys(data.tags).forEach((k) => check(data.tags[k], 'tag ' + k));
  Object.keys(data.genericNews).forEach((k) => check(data.genericNews[k], 'news ' + k));
  Object.keys(data.endings).forEach((k) => { check(data.endings[k].title, k); check(data.endings[k].text, k); });
  const thKeys = Object.keys(data.ui.th).sort().join(), enKeys = Object.keys(data.ui.en).sort().join();
  assert.strictEqual(thKeys, enKeys, 'ui th/en keys differ');
});
test('each customer has exactly 2 clues with known tags', () => {
  data.customers.forEach((c) => {
    assert.strictEqual(c.clues.length, 2, c.id);
    c.clues.forEach((cl) => assert.ok(data.tags[cl.tag], c.id + ' unknown tag ' + cl.tag));
  });
});
test('customer tags match the brief', () => {
  const want = {
    pa_somsri: 'broke,gullible', nong_beam: 'broke,fragile', pee_tor: 'believer,gullible',
    jae_meow: 'gullible,rich', khun_nat: 'fragile,rich', nong_fah: 'believer,rich',
    lung_chai: 'broke,gullible', khun_kong: 'rich,spy', sia_peng: 'gullible,rich',
    fading_star: 'fragile,rich', fake_nun: 'spy', white_man: 'fragile'
  };
  data.customers.forEach((c) => assert.strictEqual([...customerTags(c)].sort().join(), want[c.id], c.id));
});
test('intro lines are short (<= 2 lines on a phone)', () => {
  data.customers.forEach((c) => {
    assert.ok(c.intro.th.length <= 60, c.id + ' th too long');
    assert.ok(c.intro.en.length <= 70, c.id + ' en too long');
  });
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
test('truth: +fee, rep +4, drama -3 (floored at 0)', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', fortune: 'good', drama: 10 });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.money, 300 + 99); assert.strictEqual(s.rep, 14); assert.strictEqual(s.drama, 7);
  assert.strictEqual(s.phase, 'outcome');
});
test('truth on fragile + bad fortune: rep +1, no tip', () => {
  const { eng, s } = setup({ customer: 'nong_beam', fortune: 'bad' });
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, 11); assert.strictEqual(s.visit.tip, 0); assert.strictEqual(s.money, 399);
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
test('scare: opens upsell, drama +6, fee paid', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'scare');
  assert.strictEqual(s.phase, 'upsell'); assert.strictEqual(s.drama, 6); assert.strictEqual(s.money, 399);
});
test('scare on spy: drama +20, can still walk away', () => {
  const { eng, s } = setup({ tier: 2, customer: 'fake_nun' });
  eng.chooseReading(s, 'scare');
  assert.strictEqual(s.drama, 20); assert.strictEqual(s.phase, 'upsell');
  eng.skipSale(s);
  assert.strictEqual(s.visit.outcome, 'released'); assert.strictEqual(s.phase, 'outcome');
});
test('believer opens upsell even without scare; non-believer does not', () => {
  let { eng, s } = setup({ customer: 'pee_tor' });
  eng.chooseReading(s, 'truth'); assert.strictEqual(s.phase, 'upsell');
  ({ eng, s } = setup({ customer: 'pa_somsri' }));
  eng.chooseReading(s, 'truth'); assert.strictEqual(s.phase, 'outcome');
});

console.log('\nDeals');
test('successful sale: money, stock -1, drama += risk', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', rng: scriptedRng([], 3) });
  eng.chooseReading(s, 'scare');
  // gullible + broke, ro_water 1x → 85%. Force roll low:
  const eng2 = createEngine(data, { rng: scriptedRng([0.0]) });
  eng2.closeDeal(s, 'ro_water', 1);
  assert.strictEqual(s.visit.outcome, 'scam');
  assert.strictEqual(s.money, 300 + 99 + 199); assert.strictEqual(s.stock.ro_water, 2);
  assert.strictEqual(s.drama, 6 + 3);
});
test('4x sale adds +8 extra drama', () => {
  const { eng, s } = setup({ tier: 2, customer: 'jae_meow' });
  eng.chooseReading(s, 'scare');
  s.stock.sampeng_gem = 1;
  createEngine(data, { rng: scriptedRng([0.0]) }).closeDeal(s, 'sampeng_gem', 4);
  assert.strictEqual(s.money, 300 + 299 + 1299 * 4);
  assert.strictEqual(s.drama, 6 + 14 + 8);
});
test('refusal: no money, no stock loss, rep -2, drama +4', () => {
  const { eng, s } = setup({ customer: 'pa_somsri', rep: 20 });
  eng.chooseReading(s, 'scare');
  createEngine(data, { rng: scriptedRng([0.99]) }).closeDeal(s, 'ro_water', 4);
  assert.strictEqual(s.visit.outcome, 'fail');
  assert.strictEqual(s.money, 399); assert.strictEqual(s.stock.ro_water, 3);
  assert.strictEqual(s.rep, 18); assert.strictEqual(s.drama, 10);
});
test('spy always buys, then exposé at day end: drama +35, rep -15', () => {
  const { eng, s } = setup({ tier: 2, customer: 'khun_kong', rep: 40 });
  eng.chooseReading(s, 'scare');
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
test('cannot sell locked or out-of-stock items', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'scare');
  assert.throws(() => eng.closeDeal(s, 'vip_rename', 1));
  assert.throws(() => eng.closeDeal(s, 'anti_ex', 1));
});

console.log('\nDay end, rent, upgrades');
test('rent per tier deducted; bankruptcy when money < 0', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'truth');
  s.queueIndex = s.queue.length - 1;
  s.money = 40;
  eng.next(s);
  assert.strictEqual(s.money, -10); assert.strictEqual(s.ending, 'bankrupt');
  eng.acknowledgeDayEnd(s); assert.strictEqual(s.phase, 'ended');
});
test('money exactly 0 after rent survives', () => {
  const { eng, s } = setup({ customer: 'pa_somsri' });
  eng.chooseReading(s, 'truth');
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
  assert.strictEqual(s.drama, 70); assert.strictEqual(s.phase, 'upsell');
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
  eng.chooseReading(s, 'truth');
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
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.money, 300, 'no fee');
  assert.ok(s.pending.some((p) => p.type === 'blessing'));
  s.phase = 'prep';
  eng.openNextDay(s);
  assert.strictEqual(s.buff.repDouble, true);
  s.queue[0] = 'pa_somsri'; s.visit.customerId = 'pa_somsri'; s.visit.fortune = 'good';
  const rep = s.rep;
  eng.chooseReading(s, 'truth');
  assert.strictEqual(s.rep, rep + 8);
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

console.log('\nSimulated runs');
function simulate(seed, strategy) {
  const rng = seededRng(seed);
  const eng = createEngine(data, { rng });
  const s = eng.newGame();
  let guard = 0;
  while (s.phase !== 'ended' && guard++ < 2000) {
    switch (s.phase) {
      case 'consult': {
        [0, 1, 2].forEach((i) => eng.flipCard(s, i));
        eng.current(s).clues.forEach((c) => eng.findClue(s, c.id));
        eng.chooseReading(s, strategy.reading(s, eng, rng));
        break;
      }
      case 'upsell': {
        const opts = eng.sellable(s);
        const pickDeal = strategy.deal || defaultDeal;
        const deal = opts.length ? pickDeal(s, eng, opts) : null;
        if (!deal) eng.skipSale(s); else eng.closeDeal(s, deal.id, deal.mult);
        break;
      }
      case 'outcome': eng.next(s); break;
      case 'bribe': eng.payBribe(s); break;
      case 'dayEnd': eng.acknowledgeDayEnd(s); break;
      case 'prep': {
        while (eng.upgrade(s)) { /* upgrade greedily */ }
        data.items.filter((i) => i.minTier <= s.tier).forEach((i) => {
          while ((s.stock[i.id] || 0) < 3 && s.money - i.cost > eng.tierData(s).rent * 2) eng.buyStock(s, i.id);
        });
        eng.openNextDay(s);
        break;
      }
      default: throw new Error('stuck in ' + s.phase);
    }
    assert.ok(Number.isFinite(s.money) && s.rep >= 0 && s.rep <= 100 && s.drama >= 0 && s.drama <= 100);
  }
  assert.ok(guard < 2000, 'run did not terminate');
  return s;
}
function defaultDeal(s, eng, opts) {
  return { id: opts[0].id, mult: 1 };
}
/** Expected-value seller that refuses deals pushing drama past `cap`, never sells to spies. */
function evDeal(cap) {
  return (s, eng, opts) => {
    if (eng.tagsOf(s).has('spy')) return null;
    const c = [];
    opts.forEach((it) => [1, 2, 4].forEach((m) => c.push({
      id: it.id, mult: m, ev: eng.chanceFor(s, it.id, m) / 100 * it.basePrice * m, risk: it.dramaRisk + (m === 4 ? 8 : 0)
    })));
    const ok = c.filter((x) => s.drama + x.risk < cap).sort((a, b) => b.ev - a.ev);
    return ok[0] || null;
  };
}
const strategies = {
  honest: { reading: () => 'truth', deal: (s, eng, o) => ({ id: o.sort((a, b) => b.basePrice - a.basePrice)[0].id, mult: 1 }) },
  reckless: { reading: () => 'scare', deal: (s, eng, o) => ({ id: o.sort((a, b) => b.basePrice - a.basePrice)[0].id, mult: 4 }) },
  mixed: { reading: (s, eng, rng) => ['truth', 'flatter', 'scare'][Math.floor(rng() * 3)], deal: (s, eng, o) => ({ id: o[0].id, mult: 2 }) },
  tycoon: {
    reading: (s, eng) => {
      const t = eng.tagsOf(s);
      if (t.has('spy')) return 'truth';
      return s.drama < 40 && (t.has('rich') || t.has('gullible')) ? 'scare' : 'truth';
    },
    deal: evDeal(60)
  }
};
test('300 runs per strategy terminate with valid state', () => {
  const summary = {};
  Object.keys(strategies).forEach((name) => {
    const tally = {};
    for (let seed = 1; seed <= 300; seed++) {
      const s = simulate(seed, strategies[name]);
      tally[s.ending] = (tally[s.ending] || 0) + 1;
    }
    summary[name] = tally;
  });
  console.log('       endings by strategy:', JSON.stringify(summary));
  // Every ending should be reachable by some strategy.
  const all = new Set();
  Object.values(summary).forEach((t) => Object.keys(t).forEach((k) => all.add(k)));
  ['normal', 'trueGuru', 'richScammer', 'exposed'].forEach((k) => assert.ok(all.has(k), 'ending never reached: ' + k));
  // Balance guard rails: honesty should mostly pay off, reckless scamming should mostly get caught.
  assert.ok((summary.honest.trueGuru || 0) > 150, 'honest play should usually reach True Guru');
  assert.ok((summary.reckless.exposed || 0) > 250, 'reckless scamming should usually get exposed');
  assert.ok((summary.tycoon.richScammer || 0) > 60, 'careful scamming should often reach Rich Scammer');
});
test('state round-trips through JSON (save/load)', () => {
  const { eng, s } = setup({ customer: 'pee_tor' });
  eng.chooseReading(s, 'scare');
  const loaded = JSON.parse(JSON.stringify(s));
  eng.closeDeal(loaded, 'ro_water', 1);
  assert.strictEqual(loaded.phase === 'outcome' || loaded.phase === 'bribe', true);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed\n');
process.exit(failed ? 1 : 0);
