/*
 * Karma Clinic — game engine.
 * Pure rules + state. No DOM access. Works in the browser (window.KarmaEngine)
 * and in Node (require('./js/engine.js')) so the rules can be tested headless.
 *
 * Phases:
 *   consult  → (1) inspect: flip cards / spot tells, then (2) choose a reading
 *   decide   → (3) customer reacted; player picks "offer an upsell" or "end the queue here"
 *   upsell   → pick a charm + price, ring the bell or let them go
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
  function acceptChance(rules, tags, category, item, mult, bonus) {
    const A = rules.accept;
    const has = (t) => tags.has(t);
    let c = A.base;
    if (has('gullible') || has('believer')) c += A.gullibleOrBeliever;
    if (has('rich')) c += A.rich;
    if (item.bestCategories.indexOf(category) !== -1) c += A.categoryMatch;
    if (mult === 2 && !has('rich')) c += A.price2x;
    if (mult === 4) c += (has('rich') && has('gullible')) ? A.price4xRichGullible : A.price4x;
    if (has('broke') && mult > 1) c += A.brokeOverpriced;
    if (bonus) c += bonus;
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
    const READINGS = ['truth', 'flatter', 'scare'];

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

    // ---------- story chapters ----------
    const chapterCount = (c) => (c.chapters ? c.chapters.length : 1);

    /**
     * The customer as they appear on one visit: base record merged with the
     * chapter, the chapter branch that matched, and the clue variant rolled.
     * Single-chapter customers are returned as-is.
     */
    function viewOf(id, chapter, branch, variant) {
      const c = CUST[id];
      if (!c || !c.chapters) return c;
      const ch = c.chapters[Math.max(0, Math.min(chapter || 0, c.chapters.length - 1))];
      const br = ch.branches && branch >= 0 ? ch.branches[branch] : null;
      const v = Object.assign({}, c, ch, br || {});
      delete v.chapters; delete v.branches; delete v.when;
      if (v.clueSets) v.clues = v.clueSets[variant >= 0 ? variant : 0];
      v.chapter = Math.min(chapter || 0, c.chapters.length - 1);
      v.chapterCount = c.chapters.length;
      return v;
    }

    /** Does a branch condition hold for this player/customer history? */
    function branchMatches(s, when, memo) {
      if (!when) return true;
      if (when.prev && !when.prev.some((t) => memo.indexOf(t) !== -1)) return false;
      if (when.dramaMin !== undefined && s.drama < when.dramaMin) return false;
      if (when.dramaMax !== undefined && s.drama > when.dramaMax) return false;
      if (when.repMin !== undefined && s.rep < when.repMin) return false;
      if (when.repMax !== undefined && s.rep > when.repMax) return false;
      return true;
    }

    /** Tokens describing how the last visit with this customer went. */
    function memoTokens(v) {
      const t = [v.reading];
      if (!v.offered) t.push('nooffer');
      if (v.sale && v.sale.accepted) { t.push('sold'); if (v.sale.mult === 4) t.push('sold4x'); }
      if (v.sale && !v.sale.accepted) t.push('refused');
      if (v.offered && !v.sale) t.push('letgo');
      return t;
    }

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
        version: 2,
        day: 0,
        money: C.startMoney,
        rep: C.startRep,
        drama: C.startDrama,
        tier: 1,
        stock: Object.assign({}, C.startStock),
        bribeUsed: false,
        bribeReturn: null,
        bribedToday: false,
        endless: false,
        ending: null,
        phase: 'consult',
        queue: [],
        prevQueue: [],
        queueIndex: 0,
        visit: null,
        dayLog: [],
        news: [],
        morning: [],
        pending: [],
        buff: { repDouble: false },
        seen: {},
        arcs: {},
        lastFeed: {},
        whiteManSeen: false,
        lastRent: 0,
        stats: { truth: 0, flatter: 0, scare: 0, sold: 0, refused: 0, earned: 0, offered: 0, skipped: 0 }
      };
      startDay(s);
      return s;
    }

    /** Long story arcs (3+ chapters) that still have chapters to tell jump the line. */
    function queueKey(s, c) {
      const seen = s.seen[c.id] || 0;
      const boost = chapterCount(c) >= 3 && seen < chapterCount(c) ? R.queue.longArcBoost : 0;
      return seen - boost;
    }

    function buildQueue(s) {
      const n = C.customersPerDay;
      const eligible = data.customers.filter((c) => c.minTier <= s.tier && !c.lastInQueue);
      // No immediate repeat: nobody from yesterday's queue, unless the pool is too small.
      const fresh = eligible.filter((c) => s.prevQueue.indexOf(c.id) === -1);
      const pool = fresh.length >= n ? fresh : eligible;
      // Least-seen first (long arcs boosted), random tie-break.
      const ranked = shuffle(pool).sort((a, b) => queueKey(s, a) - queueKey(s, b));
      const q = ranked.slice(0, n).map((c) => c.id);

      const specials = data.customers.filter((c) => c.lastInQueue && c.minTier <= s.tier);
      specials.forEach((sp) => {
        let comes;
        if (!s.endless && s.day <= C.maxDays) {
          comes = !s.whiteManSeen && s.day >= 3 && (rng() < 0.35 || s.day >= 7);
        } else {
          comes = s.prevQueue.indexOf(sp.id) === -1 && rng() < 0.1;
        }
        if (comes) { q[n - 1] = sp.id; s.whiteManSeen = true; }
      });
      return q;
    }

    function startDay(s) {
      s.day += 1;
      s.morning = [];
      s.buff.repDouble = false;
      s.bribedToday = false;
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
      s.prevQueue = s.queue.slice();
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
      const base = CUST[id];
      const seenBefore = s.seen[id] || 0;
      s.seen[id] = seenBefore + 1;
      let chapter = 0, branch = -1, variant = -1;
      if (base.chapters) {
        chapter = Math.min(seenBefore, base.chapters.length - 1);
        const ch = base.chapters[chapter];
        const memo = (s.arcs[id] && s.arcs[id].memo) || [];
        if (ch.branches) branch = ch.branches.findIndex((b) => branchMatches(s, b.when, memo));
        const sets = (branch >= 0 && ch.branches[branch].clueSets) || ch.clueSets;
        if (sets) variant = Math.floor(rng() * sets.length);
      }
      const cust = viewOf(id, chapter, branch, variant);
      const rolled = rollCards(cust);
      s.visit = {
        customerId: id,
        chapter, branch, variant,
        fortune: rolled.fortune,
        cards: rolled.cards,
        flipped: [false, false, false],
        cluesFound: [],
        reading: null,
        expression: 'normal',
        deltas: { money: 0, rep: 0, drama: 0 },
        fee: 0,
        tip: 0,
        offered: false,
        sale: null,
        outcome: null,
        spySold: false,
        arrive: null
      };
      s.phase = 'consult';
      // Story beats can hit the stats the moment someone walks in.
      if (cust.arrive) {
        s.visit.arrive = cust.arrive;
        apply(s, { rep: cust.arrive.rep || 0, drama: cust.arrive.drama || 0 }, s.visit.deltas);
        checkDrama(s, 'consult');
      }
    }

    function current(s) {
      const v = s.visit;
      return v ? viewOf(v.customerId, v.chapter, v.branch, v.variant) : null;
    }

    // ---------- (1) inspect ----------
    function flipCard(s, i) {
      if (s.phase !== 'consult' || i < 0 || i > 2) return false;
      if (s.visit.flipped[i]) return false;
      s.visit.flipped[i] = true;
      return s.visit.cards[i];
    }

    function findClue(s, clueId) {
      if (['consult', 'decide', 'upsell'].indexOf(s.phase) === -1) return null;
      const cust = current(s);
      const clue = cust.clues.find((c) => c.id === clueId);
      if (!clue || s.visit.cluesFound.indexOf(clueId) !== -1) return null;
      s.visit.cluesFound.push(clueId);
      return clue;
    }

    // ---------- (2) reading ----------
    function chooseReading(s, type) {
      if (s.phase !== 'consult') throw new Error('Not in consult phase');
      if (READINGS.indexOf(type) === -1) throw new Error('Bad reading: ' + type);
      const cust = current(s);
      const v = s.visit;
      const tags = customerTags(cust);
      const RR = R.reading;
      const F = R.fortune;
      // Truth/flatter collect the teacher's fee; a scare earns only through a sale.
      const fee = cust.noFee ? 0 : Math.round(tierData(s).baseFee * RR[type].feeShare);
      let rep = RR[type].rep;
      let drama = RR[type].drama;
      let tip = Math.round(fee * RR[type].tipShare);

      if (type === 'truth') {
        if (v.fortune === 'good') { rep += F.good.truthRep; drama += F.good.truthDrama; }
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

      // (3) Always hand the choice to the player: upsell or close the queue.
      s.phase = 'decide';
      checkDrama(s, 'decide');
      return v;
    }

    // ---------- (3) decide: upsell or not ----------
    function offerUpsell(s) {
      if (s.phase !== 'decide') throw new Error('Not in decide phase');
      s.visit.offered = true;
      s.stats.offered += 1;
      s.phase = 'upsell';
    }

    /** Close this customer without opening the drawer: no charm spent, no extra risk. */
    function endQueue(s) {
      if (s.phase !== 'decide') throw new Error('Not in decide phase');
      s.stats.skipped += 1;
      finishVisit(s, readingOutcome(s.visit.reading));
    }

    const readingOutcome = (reading) => (reading === 'scare' ? 'released' : reading);

    /** Extra % chance to close from the cards (good: matching charm; bad: after a scare). */
    function fortuneBonus(s, itemId) {
      const v = s.visit;
      const F = R.fortune;
      const item = ITEMS[itemId];
      if (!v || !item) return 0;
      if (v.fortune === 'good' && item.bestCategories.indexOf(current(s).category) !== -1) return F.good.matchChance;
      if (v.fortune === 'bad' && v.reading === 'scare') return F.bad.scareChance;
      return 0;
    }

    function chanceFor(s, itemId, mult) {
      const cust = current(s);
      return acceptChance(R, customerTags(cust), cust.category, ITEMS[itemId], mult, fortuneBonus(s, itemId));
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
      const bonus = fortuneBonus(s, itemId);
      const accepted = tags.has('spy') || rng() * 100 < chance;
      const price = item.basePrice * mult;
      v.sale = { itemId, mult, price, chance, bonus, accepted };

      if (accepted) {
        s.stock[itemId] -= 1;
        s.stats.sold += 1;
        s.stats.earned += price;
        let drama = item.dramaRisk + (mult === 4 ? R.sale.price4xExtraDrama : 0);
        // Selling on the back of a "your luck is cursed" scare leaves a trail.
        if (v.fortune === 'bad' && v.reading === 'scare') drama += R.fortune.bad.scareSaleDrama;
        apply(s, { money: price, drama }, v.deltas);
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
      finishVisit(s, readingOutcome(s.visit.reading));
    }

    function finishVisit(s, outcome) {
      const cust = current(s);
      const v = s.visit;
      v.outcome = outcome;
      if (cust.blessing && v.reading === 'truth' && !v.sale) {
        s.pending.push({ type: 'blessing' });
        v.blessed = true;
      }
      s.arcs[cust.id] = { memo: memoTokens(v), lastDay: s.day, chapter: v.chapter };
      s.dayLog.push({
        customerId: cust.id, chapter: v.chapter, branch: v.branch, variant: v.variant,
        reading: v.reading, outcome, offered: v.offered, fortune: v.fortune,
        sale: v.sale ? Object.assign({}, v.sale) : null,
        spy: customerTags(cust).has('spy'), spySold: v.spySold,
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
      s.bribedToday = true;
      const ret = s.bribeReturn;
      s.bribeReturn = null;
      if (ret === 'dayEnd') { s.news.unshift({ key: 'bribe', generic: true }); finalizeDay(s); }
      else s.phase = ret;
      return cost;
    }

    function declineBribe(s) {
      if (s.phase !== 'bribe') throw new Error('No bribe offered');
      s.bribeReturn = null;
      s.ending = 'exposed';
      s.phase = 'ended';
    }

    // ---------- (4) day flow ----------
    function next(s) {
      if (s.phase !== 'outcome') throw new Error('Not in outcome phase');
      s.queueIndex += 1;
      if (s.queueIndex < s.queue.length) beginVisit(s);
      else endDay(s);
    }

    /** Pick a variant of a themed post, never the same one twice in a row. */
    function feedPost(s, key, extra) {
      const list = data.feed.posts[key];
      let i = Math.floor(rng() * list.length);
      if (list.length > 1 && s.lastFeed[key] === i) i = (i + 1) % list.length;
      s.lastFeed[key] = i;
      return Object.assign({ feed: key, v: i }, extra || {});
    }

    const OUTCOME_WEIGHT = { scam: 4, fail: 3, truth: 2, flatter: 2, released: 1 };

    /**
     * Netizen feed: 2–3 posts that roast what actually happened today.
     * Exposé alerts always run; then up to two themed posts; then the
     * juiciest customer story fills the rest.
     */
    function buildFeed(s) {
      const log = s.dayLog;
      const posts = [];
      log.forEach((e) => {
        if (e.spySold) posts.push({ key: 'spyExpose', generic: true, customerId: e.customerId, alert: true });
      });
      const sum = (f) => log.reduce((a, e) => a + f(e), 0);
      const dramaGain = sum((e) => Math.max(0, e.deltas.drama));
      const repGain = sum((e) => e.deltas.rep);
      const sold = log.filter((e) => e.sale && e.sale.accepted);
      const pricey = sold.filter((e) => e.sale.mult === 4 || ITEMS[e.sale.itemId].dramaRisk >= R.feed.riskyItemDrama)
        .sort((a, b) => b.sale.price - a.sale.price)[0];
      const refused = log.find((e) => e.sale && !e.sale.accepted);
      const noOffer = log.filter((e) => !e.offered).length;
      const themes = [];
      if (s.bribedToday) themes.push(feedPost(s, 'hushed'));
      if (log.some((e) => e.spy) || dramaGain >= R.feed.dramaSpike) themes.push(feedPost(s, 'watch'));
      if (pricey) themes.push(feedPost(s, 'ripoff', { customerId: pricey.customerId, itemId: pricey.sale.itemId, price: pricey.sale.price }));
      if (log.some((e) => e.reading === 'truth') && repGain > 0) themes.push(feedPost(s, 'praise'));
      if (noOffer >= R.feed.quietSkips || (log.length && !log.some((e) => e.offered))) themes.push(feedPost(s, 'quiet'));
      if (refused) themes.push(feedPost(s, 'flop', { customerId: refused.customerId }));

      const cap = R.feed.maxPosts;
      themes.slice(0, Math.max(0, Math.min(2, cap - posts.length - 1))).forEach((p) => posts.push(p));
      // Customer stories: juiciest first, fill to at least the minimum (max 3).
      const stories = shuffle(log).sort((a, b) => OUTCOME_WEIGHT[b.outcome] - OUTCOME_WEIGHT[a.outcome]);
      for (let i = 0; i < stories.length && posts.length < cap; i++) {
        if (posts.length >= R.feed.minPosts && i > 0) break;
        const e = stories[i];
        if (e.outcome === 'released') posts.push({ key: 'released', generic: true, customerId: e.customerId });
        else posts.push({ key: e.outcome, customerId: e.customerId, chapter: e.chapter, branch: e.branch, variant: e.variant });
      }
      // Still short (e.g. an empty log)? Pad with themes, then a quiet day.
      themes.slice(2).forEach((p) => { if (posts.length < R.feed.minPosts) posts.push(p); });
      if (!posts.length) posts.push({ key: 'quiet', generic: true });
      return posts;
    }

    function endDay(s) {
      s.visit = null;
      // Spies who were sold to post their footage tonight
      s.dayLog.forEach((e) => {
        if (e.spySold) apply(s, { drama: R.spyExpose.drama, rep: R.spyExpose.rep });
      });
      s.news = buildFeed(s);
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
      newGame, startDay, current, viewOf, flipCard, findClue, chooseReading,
      offerUpsell, endQueue, fortuneBonus,
      chanceFor, sellable, closeDeal, skipSale, payBribe, declineBribe,
      next, acknowledgeDayEnd, buyStock, upgradeStatus, upgrade, openNextDay,
      continueEndless, day10Ending, tierData, buildFeed,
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
