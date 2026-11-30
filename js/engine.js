/*
 * Karma Clinic — game engine.
 * Pure rules + state. No DOM access. Works in the browser (window.KarmaEngine)
 * and in Node (require('./js/engine.js')) so the rules can be tested headless.
 *
 * Phases:
 *   consult  → flip cards / spot tells, then choose a reading
 *   upsell   → (after "scare", or any reading for a believer) pick a charm + price
 *   outcome  → result of this customer, waiting for "next"
 *   bribe    → drama hit 100%, one-time offer to bury the story
 *   dayEnd   → netizen feed + rent; may carry an ending
 *   prep     → restock / upgrade, then open the next day
 *   ended    → an ending is showing
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KarmaEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FORTUNES = ['good', 'neutral', 'bad'];
  const DAY10_ENDINGS = ['trueGuru', 'richScammer', 'normal'];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function byId(list) { const m = {}; list.forEach((x) => { m[x.id] = x; }); return m; }

  /** Tags a customer actually has (from their clues). "odd" is flavour only. */
  function customerTags(customer) {
    const set = new Set();
    customer.clues.forEach((c) => { if (c.tag && c.tag !== 'odd') set.add(c.tag); });
    return set;
  }

  /**
   * acceptChance — % chance a customer buys `item` at price multiplier `mult`.
   * Pure; follows the design formula exactly.
   */
  function acceptChance(rules, tags, category, item, mult) {
    const A = rules.accept;
    const has = (t) => tags.has(t);
    let c = A.base;
    if (has('gullible') || has('believer')) c += A.gullibleOrBeliever;
    if (has('rich')) c += A.rich;
    if (item.bestCategories.indexOf(category) !== -1) c += A.categoryMatch;
    if (mult === 2 && !has('rich')) c += A.price2x;
    if (mult === 4) c += (has('rich') && has('gullible')) ? A.price4xRichGullible : A.price4x;
    if (has('broke') && mult > 1) c += A.brokeOverpriced;
    return clamp(c, A.min, A.max);
  }

  function createEngine(data, opts) {
    opts = opts || {};
    const rng = opts.rng || Math.random;
    const C = data.config;
    const R = data.rules;
    const ITEMS = byId(data.items);
    const CUST = byId(data.customers);
    const TIERS = data.shrineTiers;

    const pick = (arr) => arr[Math.floor(rng() * arr.length)];
    function shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    }
    const tierData = (s) => TIERS[s.tier - 1];

    // ---------- stat helpers ----------
    /** Apply deltas, respecting the merit x2 buff and clamps. Returns what really changed. */
    function apply(s, d, track) {
      const out = { money: 0, rep: 0, drama: 0 };
      if (d.money) { s.money += d.money; out.money = d.money; }
      if (d.rep) {
        let r = d.rep;
        if (r > 0 && s.buff.repDouble) r *= 2;
        const before = s.rep;
        s.rep = clamp(s.rep + r, 0, 100);
        out.rep = s.rep - before;
      }
      if (d.drama) {
        const before = s.drama;
        s.drama = clamp(s.drama + d.drama, 0, 100);
        out.drama = s.drama - before;
      }
      if (track) {
        track.money += out.money; track.rep += out.rep; track.drama += out.drama;
      }
      return out;
    }

    // ---------- game lifecycle ----------
    function newGame() {
      const s = {
        version: 1,
        day: 0,
        money: C.startMoney,
        rep: C.startRep,
        drama: C.startDrama,
        tier: 1,
        stock: Object.assign({}, C.startStock),
        bribeUsed: false,
        bribeReturn: null,
        endless: false,
        ending: null,
        phase: 'consult',
        queue: [],
        queueIndex: 0,
        visit: null,
        dayLog: [],
        news: [],
        morning: [],
        pending: [],
        buff: { repDouble: false },
        seen: {},
        whiteManSeen: false,
        lastRent: 0,
        stats: { truth: 0, flatter: 0, scare: 0, sold: 0, refused: 0, earned: 0 }
      };
      startDay(s);
      return s;
    }

    function buildQueue(s) {
      const n = C.customersPerDay;
      const pool = data.customers.filter((c) => c.minTier <= s.tier && !c.lastInQueue);
      // Least-seen first, random tie-break → everybody shows up before repeats.
      const ranked = shuffle(pool).sort((a, b) => (s.seen[a.id] || 0) - (s.seen[b.id] || 0));
      const q = ranked.slice(0, n).map((c) => c.id);

      const specials = data.customers.filter((c) => c.lastInQueue && c.minTier <= s.tier);
      specials.forEach((sp) => {
        let comes;
        if (!s.endless && s.day <= C.maxDays) {
          comes = !s.whiteManSeen && s.day >= 3 && (rng() < 0.35 || s.day >= 7);
        } else {
          comes = rng() < 0.1;
        }
        if (comes) { q[n - 1] = sp.id; s.whiteManSeen = true; }
      });
      return q;
    }

    function startDay(s) {
      s.day += 1;
      s.morning = [];
      s.buff.repDouble = false;
      const pending = s.pending;
      s.pending = [];
      pending.forEach((p) => {
        if (p.type === 'badReview') {
          if (rng() < R.reading.flatterBadReview.chance) {
            apply(s, { rep: R.reading.flatterBadReview.rep });
            s.morning.push({ type: 'badReview', customerId: p.customerId });
          }
        } else if (p.type === 'blessing') {
          s.buff.repDouble = true;
          s.morning.push({ type: 'blessing' });
        }
      });
      s.dayLog = [];
      s.news = [];
      s.queue = buildQueue(s);
      s.queueIndex = 0;
      beginVisit(s);
    }

    function rollCards(customer) {
      let fortune = pick(FORTUNES);
      if (customer.realFortune && FORTUNES.indexOf(customer.realFortune) !== -1 && rng() < C.fortuneBias) {
        fortune = customer.realFortune;
      }
      const cards = shuffle([fortune, fortune, pick(FORTUNES)]);
      return { fortune, cards };
    }

    function beginVisit(s) {
      const id = s.queue[s.queueIndex];
      const cust = CUST[id];
      s.seen[id] = (s.seen[id] || 0) + 1;
      const rolled = rollCards(cust);
      s.visit = {
        customerId: id,
        fortune: rolled.fortune,
        cards: rolled.cards,
        flipped: [false, false, false],
        cluesFound: [],
        reading: null,
        expression: 'normal',
        deltas: { money: 0, rep: 0, drama: 0 },
        fee: 0,
        tip: 0,
        sale: null,
        outcome: null,
        spySold: false
      };
      s.phase = 'consult';
    }

    function current(s) { return s.visit ? CUST[s.visit.customerId] : null; }

    // ---------- consult ----------
    function flipCard(s, i) {
      if (s.phase !== 'consult' || i < 0 || i > 2) return false;
      if (s.visit.flipped[i]) return false;
      s.visit.flipped[i] = true;
      return s.visit.cards[i];
    }

    function findClue(s, clueId) {
      if (s.phase !== 'consult' && s.phase !== 'upsell') return null;
      const cust = current(s);
      const clue = cust.clues.find((c) => c.id === clueId);
      if (!clue || s.visit.cluesFound.indexOf(clueId) !== -1) return null;
      s.visit.cluesFound.push(clueId);
      return clue;
    }

    function chooseReading(s, type) {
      if (s.phase !== 'consult') throw new Error('Not in consult phase');
      if (['truth', 'flatter', 'scare'].indexOf(type) === -1) throw new Error('Bad reading: ' + type);
      const cust = current(s);
      const v = s.visit;
      const tags = customerTags(cust);
      const RR = R.reading;
      // Truth/flatter collect the teacher's fee; a scare earns only through a sale.
      const fee = cust.noFee ? 0 : Math.round(tierData(s).baseFee * RR[type].feeShare);
      let rep = RR[type].rep;
      let drama = RR[type].drama;
      let tip = Math.round(fee * RR[type].tipShare);

      if (type === 'truth') {
        if (tags.has('fragile') && v.fortune === 'bad') { rep = RR.truthFragileBad.rep; tip = 0; }
        if (tags.has('spy')) { rep = RR.truthSpy.rep; drama = RR.truthSpy.drama; }
        v.expression = v.fortune === 'good' ? 'happy' : (tags.has('fragile') && v.fortune === 'bad' ? 'shocked' : 'normal');
      } else if (type === 'flatter') {
        if (v.fortune === 'bad') s.pending.push({ type: 'badReview', customerId: cust.id });
        v.expression = 'happy';
      } else {
        if (tags.has('spy')) drama = RR.scareSpy.drama;
        v.expression = tags.has('spy') ? 'suspicious' : 'shocked';
      }

      v.reading = type;
      v.fee = fee;
      v.tip = tip;
      s.stats[type] += 1;
      s.stats.earned += fee + tip;
      apply(s, { money: fee + tip, rep, drama }, v.deltas);

      if (type === 'scare' || tags.has('believer')) {
        s.phase = 'upsell';
        // Drama can already be maxed from the reading itself.
        checkDrama(s, 'upsell');
      } else {
        finishVisit(s, type);
      }
      return v;
    }

    // ---------- upsell ----------
    function chanceFor(s, itemId, mult) {
      const cust = current(s);
      return acceptChance(R, customerTags(cust), cust.category, ITEMS[itemId], mult);
    }

    function sellable(s) {
      return data.items.filter((it) => it.minTier <= s.tier && (s.stock[it.id] || 0) > 0);
    }

    function closeDeal(s, itemId, mult) {
      if (s.phase !== 'upsell') throw new Error('Not in upsell phase');
      const item = ITEMS[itemId];
      if (!item) throw new Error('Unknown item ' + itemId);
      if (C.priceTiers.indexOf(mult) === -1) throw new Error('Bad price tier ' + mult);
      if (item.minTier > s.tier) throw new Error('Item locked');
      if (!(s.stock[itemId] > 0)) throw new Error('Out of stock');
      const cust = current(s);
      const v = s.visit;
      const tags = customerTags(cust);
      const chance = chanceFor(s, itemId, mult);
      const accepted = tags.has('spy') || rng() * 100 < chance;
      const price = item.basePrice * mult;
      v.sale = { itemId, mult, price, chance, accepted };

      if (accepted) {
        s.stock[itemId] -= 1;
        s.stats.sold += 1;
        s.stats.earned += price;
        apply(s, { money: price, drama: item.dramaRisk + (mult === 4 ? R.sale.price4xExtraDrama : 0) }, v.deltas);
        if (tags.has('spy')) v.spySold = true;
        v.expression = 'happy';
        finishVisit(s, 'scam');
      } else {
        s.stats.refused += 1;
        apply(s, { rep: R.refuse.rep, drama: R.refuse.drama }, v.deltas);
        v.expression = 'suspicious';
        finishVisit(s, 'fail');
      }
      return v.sale;
    }

    function skipSale(s) {
      if (s.phase !== 'upsell') throw new Error('Not in upsell phase');
      finishVisit(s, s.visit.reading === 'scare' ? 'released' : s.visit.reading);
    }

    function finishVisit(s, outcome) {
      const cust = current(s);
      const v = s.visit;
      v.outcome = outcome;
      if (cust.blessing && v.reading === 'truth' && !v.sale) {
        s.pending.push({ type: 'blessing' });
        v.blessed = true;
      }
      s.dayLog.push({
        customerId: cust.id, reading: v.reading, outcome, spySold: v.spySold,
        deltas: Object.assign({}, v.deltas)
      });
      s.phase = 'outcome';
      checkDrama(s, 'outcome');
    }

    // ---------- drama / bribe ----------
    function checkDrama(s, returnPhase) {
      if (s.drama < 100) return false;
      if (!s.bribeUsed) {
        s.bribeReturn = returnPhase;
        s.phase = 'bribe';
      } else {
        s.ending = 'exposed';
        s.phase = 'ended';
      }
      return true;
    }

    function payBribe(s) {
      if (s.phase !== 'bribe') throw new Error('No bribe offered');
      const cost = Math.floor(s.money * C.bribe.moneyShare);
      s.money -= cost;
      s.drama = C.bribe.dramaAfter;
      s.bribeUsed = true;
      s.news.push({ key: 'bribe', generic: true });
      const ret = s.bribeReturn;
      s.bribeReturn = null;
      if (ret === 'dayEnd') finalizeDay(s);
      else s.phase = ret;
      return cost;
    }

    function declineBribe(s) {
      if (s.phase !== 'bribe') throw new Error('No bribe offered');
      s.bribeReturn = null;
      s.ending = 'exposed';
      s.phase = 'ended';
    }

    // ---------- day flow ----------
    function next(s) {
      if (s.phase !== 'outcome') throw new Error('Not in outcome phase');
      s.queueIndex += 1;
      if (s.queueIndex < s.queue.length) beginVisit(s);
      else endDay(s);
    }

    function endDay(s) {
      s.visit = null;
      s.news = [];
      // Netizen posts for each customer
      s.dayLog.forEach((e) => {
        if (e.outcome === 'released') s.news.push({ key: 'released', generic: true, customerId: e.customerId });
        else s.news.push({ key: e.outcome, customerId: e.customerId });
      });
      // Spies who were sold to post their footage tonight
      s.dayLog.forEach((e) => {
        if (e.spySold) {
          apply(s, { drama: R.spyExpose.drama, rep: R.spyExpose.rep });
          s.news.push({ key: 'spyExpose', generic: true, customerId: e.customerId, alert: true });
        }
      });
      // Rent
      s.lastRent = tierData(s).rent;
      s.money -= s.lastRent;
      s.phase = 'dayEnd';
      if (s.money < 0) { s.ending = 'bankrupt'; return; }
      if (checkDrama(s, 'dayEnd')) return;
      finalizeDay(s);
    }

    function finalizeDay(s) {
      s.phase = 'dayEnd';
      if (!s.endless && s.day >= C.maxDays) s.ending = day10Ending(s);
    }

    function day10Ending(s) {
      const E = C.endings;
      if (s.tier >= E.trueGuru.minTier && s.rep >= E.trueGuru.minRep && s.drama <= E.trueGuru.maxDrama) return 'trueGuru';
      if (s.money >= E.richScammer.minMoney) return 'richScammer';
      return 'normal';
    }

    function acknowledgeDayEnd(s) {
      if (s.phase !== 'dayEnd') throw new Error('Not in dayEnd phase');
      s.phase = s.ending ? 'ended' : 'prep';
    }

    // ---------- prep ----------
    function buyStock(s, itemId, qty) {
      qty = qty || 1;
      if (s.phase !== 'prep') return false;
      const item = ITEMS[itemId];
      if (!item || item.minTier > s.tier) return false;
      const cost = item.cost * qty;
      if (s.money < cost) return false;
      s.money -= cost;
      s.stock[itemId] = (s.stock[itemId] || 0) + qty;
      return true;
    }

    function upgradeStatus(s) {
      const nxt = TIERS[s.tier];
      if (!nxt) return { ok: false, reason: 'max' };
      if (s.rep < nxt.minRep) return { ok: false, reason: 'rep', next: nxt };
      if (s.money < nxt.upgradeCost) return { ok: false, reason: 'money', next: nxt };
      return { ok: true, next: nxt };
    }

    function upgrade(s) {
      if (s.phase !== 'prep') return false;
      const st = upgradeStatus(s);
      if (!st.ok) return false;
      s.money -= st.next.upgradeCost;
      s.tier += 1;
      return true;
    }

    function openNextDay(s) {
      if (s.phase !== 'prep') throw new Error('Not in prep phase');
      startDay(s);
    }

    function continueEndless(s) {
      if (s.phase !== 'ended' || DAY10_ENDINGS.indexOf(s.ending) === -1) return false;
      s.endless = true;
      s.ending = null;
      s.phase = 'prep';
      return true;
    }

    return {
      data, items: ITEMS, customers: CUST, tiers: TIERS,
      newGame, startDay, current, flipCard, findClue, chooseReading,
      chanceFor, sellable, closeDeal, skipSale, payBribe, declineBribe,
      next, acknowledgeDayEnd, buyStock, upgradeStatus, upgrade, openNextDay,
      continueEndless, day10Ending, tierData,
      tagsOf: (s) => customerTags(current(s))
    };
  }

  /** Small seeded RNG (mulberry32) — used by tests and optional deterministic runs. */
  function seededRng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  return { createEngine, acceptChance, customerTags, seededRng, FORTUNES, DAY10_ENDINGS };
});
