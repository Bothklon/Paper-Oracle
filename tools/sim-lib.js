/* Shared bot strategies + headless run loop, used by test-rules.js and simulate.js. */
'use strict';
const { createEngine, seededRng } = require('../js/engine.js');

/** Play one full game with a bot. Returns the final state. Throws on invalid state. */
function simulate(data, seed, strategy) {
  const rng = seededRng(seed);
  const eng = createEngine(data, { rng });
  const s = eng.newGame();
  let guard = 0;
  while (s.phase !== 'ended' && guard++ < 3000) {
    switch (s.phase) {
      case 'consult': {
        [0, 1, 2].forEach((i) => eng.flipCard(s, i));
        eng.current(s).clues.forEach((c) => eng.findClue(s, c.id));
        eng.chooseReading(s, strategy.reading(s, eng, rng));
        break;
      }
      case 'decide': {
        // (3) offer_upsell vs end_queue_no_upsell — the bot decides after seeing the reaction.
        const wants = (strategy.offer || defaultOffer)(s, eng, rng);
        if (wants && eng.sellable(s).length) eng.offerUpsell(s); else eng.endQueue(s);
        break;
      }
      case 'upsell': {
        const opts = eng.sellable(s);
        const deal = opts.length ? (strategy.deal || defaultDeal)(s, eng, opts) : null;
        if (!deal) eng.skipSale(s); else eng.closeDeal(s, deal.id, deal.mult);
        break;
      }
      case 'outcome': eng.next(s); break;
      case 'bribe': eng.payBribe(s); break;
      case 'dayEnd': eng.acknowledgeDayEnd(s); break;
      case 'prep': (strategy.prep || defaultPrep)(s, eng, data); eng.openNextDay(s); break;
      default: throw new Error('stuck in ' + s.phase);
    }
    if (!(Number.isFinite(s.money) && s.rep >= 0 && s.rep <= 100 && s.drama >= 0 && s.drama <= 100)) {
      throw new Error('invalid state on seed ' + seed + ': ' + JSON.stringify({ money: s.money, rep: s.rep, drama: s.drama }));
    }
  }
  if (guard >= 3000) throw new Error('run did not terminate (seed ' + seed + ')');
  return s;
}

function defaultDeal(s, eng, opts) { return { id: opts[0].id, mult: 1 }; }

/** Old-school habit: pitch after a scare, or to a true believer. */
function defaultOffer(s, eng) { return s.visit.reading === 'scare' || eng.tagsOf(s).has('believer'); }

function defaultPrep(s, eng, data) {
  while (eng.upgrade(s)) { /* upgrade greedily */ }
  data.items.filter((i) => i.minTier <= s.tier).forEach((i) => {
    while ((s.stock[i.id] || 0) < 3 && s.money - i.cost > eng.tierData(s).rent * 2) eng.buyStock(s, i.id);
  });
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

const byPrice = (o) => o.slice().sort((a, b) => b.basePrice - a.basePrice)[0].id;

const strategies = {
  honest: { reading: () => 'truth', deal: (s, eng, o) => ({ id: byPrice(o), mult: 1 }) },
  // Scares everyone for free, only sometimes remembers to pitch (at rip-off prices).
  scaremonger: { reading: () => 'scare', offer: (s, eng, rng) => rng() < 0.35, deal: (s, eng, o) => ({ id: byPrice(o), mult: 4 }) },
  reckless: { reading: () => 'scare', deal: (s, eng, o) => ({ id: byPrice(o), mult: 4 }) },
  mixed: { reading: (s, eng, rng) => ['truth', 'flatter', 'scare'][Math.floor(rng() * 3)], deal: (s, eng, o) => ({ id: o[0].id, mult: 2 }) },
  tycoon: {
    reading: (s, eng) => {
      const t = eng.tagsOf(s);
      if (t.has('spy')) return 'truth';
      return s.drama < 40 && (t.has('rich') || t.has('gullible')) ? 'scare' : 'truth';
    },
    deal: evDeal(60)
  },
  // Plays the cards: good → truth, so-so → flatter, bad → scare + sell (skips spies and the fragile).
  cardReader: {
    reading: (s, eng) => {
      const t = eng.tagsOf(s);
      const f = s.visit.fortune;
      if (t.has('spy') || f === 'good') return 'truth';
      if (f === 'bad' && s.drama < 55 && !t.has('broke')) return 'scare';
      return 'flatter';
    },
    offer: (s) => s.visit.reading === 'scare',
    deal: evDeal(70)
  }
};

function runAll(data, runs, names) {
  const summary = {};
  (names || Object.keys(strategies)).forEach((name) => {
    const tally = {};
    for (let seed = 1; seed <= runs; seed++) {
      const s = simulate(data, seed, strategies[name]);
      tally[s.ending] = (tally[s.ending] || 0) + 1;
    }
    summary[name] = tally;
  });
  return summary;
}

module.exports = { simulate, strategies, evDeal, runAll };
