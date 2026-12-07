/*
 * Karma Clinic — game engine.
 * Pure rules + state. No DOM access. Works in the browser (window.KarmaEngine)
 * and in Node (require('./js/engine.js')) so the rules can be tested headless.
 *
 * Phases:
 *   consult  → flip cards / spot tells, then choose a reading
 *   pitch    → the customer reacts; pitch a charm or end the visit here
 *   upsell   → pick a charm + price, ring the bell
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
  const ENDINGS = ['trueGuru', 'richScammer', 'normal', 'exposed', 'bankrupt'];
  const SAVE_VERSION = 2;
  const PHASES = ['consult', 'pitch', 'upsell', 'outcome', 'bribe', 'dayEnd', 'prep', 'ended'];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function byId(list) { const m = {}; list.forEach((x) => { m[x.id] = x; }); return m; }

  /** Tags a customer actually has (from their clues). "odd" is flavour only. */
  function customerTags(customer, clues) {
    const set = new Set();
    (clues || customer.clues).forEach((c) => { if (c.tag && c.tag !== 'odd') set.add(c.tag); });
    return set;
  }

  /**
   * Story stage for a visit number (1 = first meeting). Stage 1 is the base
   * customer; stages 2+ come from customer.stages. "storyCycle" customers loop.
   */
  function stageFor(customer, visitNo) {
    const total = 1 + (customer.stages ? customer.stages.length : 0);
    if (total === 1) return 1;
    if (customer.storyCycle) return ((visitNo - 1) % total) + 1;
    return Math.min(Math.max(visitNo, 1), total);
  }

  /** Merged view of a customer at a story stage: intro lines, clues, news. */
  function stageData(customer, stage) {
    const st = stage > 1 && customer.stages ? customer.stages[stage - 2] : null;
    return {
      intro: (st && st.intro) || customer.intro,
      lines: (st && st.lines) || {},
      clues: (st && st.clues) || customer.clues,
      news: Object.assign({}, customer.news, (st && st.news) || {}),
      // what the oracle says for each reading, and how this customer answers back
      oracleLines: Object.assign({}, customer.oracleLines, (st && st.oracleLines) || {}),
      reactLines: Object.assign({}, customer.reactLines, (st && st.reactLines) || {}),
      // the look can change by stage too (props, badges, outfit colour)
      avatar: Object.assign({}, customer.avatar, (st && st.avatar) || {})
    };
  }

  /**
   * Card-face modifier on top of acceptChance:
   *   good fortune + charm matches the problem → +goodCategoryChance
   *   bad fortune after a scare               → +badScareChance
   */
  function fortuneChanceBonus(rules, fortune, reading, category, item) {
    const F = rules.fortune;
    let b = 0;
    if (fortune === 'good' && item.bestCategories.indexOf(category) !== -1) b += F.goodCategoryChance;
    if (fortune === 'bad' && reading === 'scare') b += F.badScareChance;
    return b;
  }

  /** Scaring the customer makes any charm easier to close, on every card face. */
  function readingChanceBonus(rules, reading) {
    return reading === 'scare' ? ((rules.reading && rules.reading.scareSaleBonus) || 0) : 0;
  }

  const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const VISIT_PHASES = ['consult', 'pitch', 'upsell', 'outcome'];

  /** Is a parsed save something this build can resume? */
  /** Run title from how the run was actually played (shown on the ending + result card). */
  function playstyleEpithet(s) {
    const st = (s && s.stats) || {};
    const sold = st.sold || 0, truth = st.truth || 0, flatter = st.flatter || 0, scare = st.scare || 0;
    if (s.endless && s.day >= 15) return 'endlessLegend';
    if (sold === 0 && truth >= 10) return 'pureSaint';
    if (s.ending === 'trueGuru') return 'honestSage';
    if (s.ending === 'richScammer' || s.money >= 50000) return 'megaTycoon';
    if (s.bribeUsed) return 'hushMaster';
    if (scare >= truth && scare >= flatter && scare >= 6) return 'scareHustler';
    if (flatter > truth && flatter > scare && flatter >= 6) return 'sweetTalker';
    return 'streetSurvivor';
  }

  function eventChanceBonus(ev, category, item, mult) {
    if (!ev || !ev.effects) return 0;
    const fx = ev.effects;
    let b = 0;
    if (fx.chanceBonus) b += fx.chanceBonus;
    if (fx.matchChanceBonus && item.bestCategories.indexOf(category) !== -1) b += fx.matchChanceBonus;
    if (fx.price4xPenalty && mult === 4) b += fx.price4xPenalty;
    return b;
  }

  function isCompatibleSave(s, data) {
    if (!s || typeof s !== 'object' || s.saveVersion !== SAVE_VERSION) return false;
    if (PHASES.indexOf(s.phase) === -1) return false;
    if (!Number.isFinite(s.money) || !Number.isFinite(s.rep) || !Number.isFinite(s.drama) || !Number.isFinite(s.day)) return false;
    if (!isObj(s.stock) || !isObj(s.seen) || !isObj(s.memory) || !Array.isArray(s.queue) || !isObj(s.stats)) return false;
    if (!s.buff || typeof s.buff !== 'object') return false;
    if (!Array.isArray(s.dayLog) || !Array.isArray(s.news) || !Array.isArray(s.pending)) return false;
    if (!(s.day >= 1) || !(s.rep >= 0 && s.rep <= 100) || !(s.drama >= 0 && s.drama <= 100)) return false;
    if (!Number.isInteger(s.queueIndex) || s.queueIndex < 0) return false;
    if (s.phase === 'bribe' && ['pitch', 'outcome', 'dayEnd'].indexOf(s.bribeReturn) === -1) return false;
    if (VISIT_PHASES.indexOf(s.phase) !== -1 || (s.phase === 'bribe' && s.bribeReturn !== 'dayEnd')) {
      const v = s.visit;
      if (!isObj(v)) return false;
      if (!Array.isArray(v.flipped) || v.flipped.length !== 3) return false;
      if (!Array.isArray(v.cards) || v.cards.length !== 3) return false;
      if (!Array.isArray(v.cluesFound) || !isObj(v.deltas)) return false;
    }
    if (data) {
      const ids = {};
      data.customers.forEach((c) => { ids[c.id] = true; });
      if (!s.queue.every((id) => ids[id])) return false;
      if (s.visit && !ids[s.visit.customerId]) return false;
      if (!(s.tier >= 1 && s.tier <= data.shrineTiers.length)) return false;
      if (s.phase === 'ended' && ENDINGS.indexOf(s.ending) === -1) return false;
      if (s.visit && s.visit.sale && !data.items.some((it) => it.id === s.visit.sale.itemId)) return false;
      if (!s.news.every((n) => n && (!n.customerId || ids[n.customerId]))) return false;
      const evIds = {};
      (data.events || []).forEach((e) => { evIds[e.id] = true; });
      if (['event', 'nextEvent', 'lastEvent'].some((k) => s[k] && !evIds[s[k]])) return false;
    }
    return true;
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
    const EVENTS = byId(data.events || []);
    const BOOSTS = byId(data.boosts || []);
    const eventData = (s) => (s && s.event && EVENTS[s.event]) || null;
    const nextEventData = (s) => (s && s.nextEvent && EVENTS[s.nextEvent]) || null;
    const fxOf = (s) => { const ev = eventData(s); return (ev && ev.effects) || {}; };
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
        saveVersion: SAVE_VERSION,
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
        buff: { repDouble: false, extraCustomer: 0, lookout: false },
        prepUsed: {},
        seen: {},
        memory: {},
        lastQueue: [],
        recentQueues: [],
        dayStart: null,
        lastSatire: null,
        whiteManSeen: false,
        exposeCause: null,
        lastDramaCause: null,
        lastRent: 0,
        lastRentDiscount: 0,
        event: null,
        nextEvent: null,
        lastEvent: null,
        stats: { truth: 0, flatter: 0, scare: 0, sold: 0, refused: 0, earned: 0 }
      };
      startDay(s);
      return s;
    }

    function buildQueue(s) {
      const n = C.customersPerDay + (s.buff && s.buff.extraCustomer ? s.buff.extraCustomer : 0);
      const pool = data.customers.filter((c) => c.minTier <= s.tier && !c.lastInQueue && (c.minDay || 1) <= s.day);
      // Nobody from yesterday's line comes back today, and people from the line
      // before that only if the pool runs short (C.repeatCooldownDays).
      const recent = {};
      (s.lastQueue || []).forEach((id) => { recent[id] = 2; });
      const older = (s.recentQueues || []).slice(0, -1).slice(-Math.max(0, (C.repeatCooldownDays || 1) - 1));
      // Someone mid-story only sits out yesterday, so their arc still moves on.
      const midStory = (id) => CUST[id] && (s.seen[id] || 0) > 0 && (s.seen[id] || 0) <= (CUST[id].stages || []).length;
      older.forEach((day) => day.forEach((id) => { if (!recent[id] && !midStory(id)) recent[id] = 1; }));
      // Least-seen first (regulars with a story count as half-seen), random tie-break.
      // On a tie, someone mid-story usually goes first, so arcs still finish in a bigger cast.
      const nudge = {};
      pool.forEach((c) => {
        const seen = s.seen[c.id] || 0;
        nudge[c.id] = seen > 0 && seen <= (c.stages || []).length && rng() < (C.storyTieEdge || 0) ? 0.01 : 0;
      });
      const fx = fxOf(s);
      const score = (c) => {
        let sc = (s.seen[c.id] || 0) / (c.regular ? C.regularWeight : 1) - nudge[c.id];
        if (fx.preferCategories && fx.preferCategories.indexOf(c.category) !== -1) sc -= 0.75;
        if (fx.preferSpy) {
          const nextStage = stageFor(c, (s.seen[c.id] || 0) + 1);
          if (customerTags(c, stageData(c, nextStage).clues).has('spy')) sc -= 1.0;
        }
        return sc;
      };
      const byScore = (list) => shuffle(list).sort((a, b) => score(a) - score(b));
      let ranked = byScore(pool.filter((c) => !recent[c.id]));
      if (ranked.length < n) ranked = ranked.concat(byScore(pool.filter((c) => recent[c.id] === 1)));
      if (ranked.length < n) ranked = ranked.concat(byScore(pool.filter((c) => recent[c.id] === 2)));
      const q = ranked.slice(0, n).map((c) => c.id);

      const specials = data.customers.filter((c) => c.lastInQueue && c.minTier <= s.tier);
      specials.forEach((sp) => {
        let comes;
        if (!s.endless && s.day <= C.maxDays) {
          comes = !s.whiteManSeen && s.day >= 3 && (rng() < 0.35 || s.day >= 7);
        } else {
          comes = !recent[sp.id] && rng() < 0.1;
        }
        if (comes) { q[n - 1] = sp.id; s.whiteManSeen = true; }
      });
      s.lastQueue = q.slice();
      s.recentQueues = (s.recentQueues || []).concat([q.slice()]).slice(-Math.max(1, C.repeatCooldownDays || 1));
      return q;
    }

    function startDay(s) {
      s.day += 1;
      s.dayStart = { money: s.money, rep: s.rep, drama: s.drama };
      s.morning = [];
      s.prepUsed = {};
      s.buff = { repDouble: false, extraCustomer: 0, lookout: false };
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
        } else if (p.type === 'extraCustomer') {
          s.buff.extraCustomer += (p.count || 1);
          s.morning.push({ type: 'extraCustomer' });
        } else if (p.type === 'lookout') {
          s.buff.lookout = true;
        }
      });
      s.event = s.day >= 2 && s.nextEvent && EVENTS[s.nextEvent] ? s.nextEvent : null;
      s.nextEvent = null;
      if (s.event) { s.lastEvent = s.event; s.morning.push({ type: 'event', eventId: s.event }); }
      s.dayLog = [];
      s.news = [];
      s.queue = buildQueue(s);
      if (s.buff.lookout) {
        let spies = 0;
        s.queue.forEach((id) => {
          const cust = CUST[id];
          const nextStage = stageFor(cust, (s.seen[id] || 0) + 1);
          if (customerTags(cust, stageData(cust, nextStage).clues).has('spy')) spies += 1;
        });
        s.morning.push({ type: 'lookout', spies });
      }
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
      const stage = stageFor(cust, s.seen[id]);
      s.visit = {
        customerId: id,
        stage,
        line: pickLine(s, cust, stage),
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
      // A hired lookout points out the spy's tell the moment they walk in.
      if (s.buff && s.buff.lookout) visitClues(s).forEach((c) => { if (c.tag === 'spy') s.visit.cluesFound.push(c.id); });
      s.phase = 'consult';
    }

    /** Which reactive line a returning customer opens with (see stageData().lines). */
    function pickLine(s, cust, stage) {
      if (stage < 2) return null;
      const lines = stageData(cust, stage).lines;
      if (lines.highDrama && s.drama >= C.highDrama) return 'highDrama';
      const mem = s.memory[cust.id];
      const last = mem && mem.last && mem.last.outcome;
      return last && lines[last] ? last : null;
    }

    function current(s) { return s.visit ? CUST[s.visit.customerId] : null; }
    function visitStage(s) { return stageData(current(s), s.visit.stage || 1); }
    function visitClues(s) { return visitStage(s).clues; }
    /** The opening line for this visit, as a {th,en} object. */
    function visitIntro(s) {
      const st = visitStage(s);
      return (s.visit.line && st.lines[s.visit.line]) || st.intro;
    }

    // ---------- consult ----------
    function flipCard(s, i) {
      if (s.phase !== 'consult' || i < 0 || i > 2) return false;
      if (s.visit.flipped[i]) return false;
      s.visit.flipped[i] = true;
      return s.visit.cards[i];
    }

    function findClue(s, clueId) {
      if (s.phase !== 'consult' && s.phase !== 'pitch' && s.phase !== 'upsell') return null;
      const clue = visitClues(s).find((c) => c.id === clueId);
      if (!clue || s.visit.cluesFound.indexOf(clueId) !== -1) return null;
      s.visit.cluesFound.push(clueId);
      return clue;
    }

    function chooseReading(s, type) {
      if (s.phase !== 'consult') throw new Error('Not in consult phase');
      if (['truth', 'flatter', 'scare'].indexOf(type) === -1) throw new Error('Bad reading: ' + type);
      const cust = current(s);
      const v = s.visit;
      const tags = customerTags(cust, visitClues(s));
      const RR = R.reading;
      // Truth/flatter collect the teacher's fee; a scare earns only through a sale.
      const fx = fxOf(s);
      const fee = cust.noFee ? 0 : Math.round(tierData(s).baseFee * RR[type].feeShare * (fx.feeMultiplier || 1));
      let rep = RR[type].rep;
      let drama = RR[type].drama;
      const tipShare = (type === 'flatter' && fx.flatterTipShare !== undefined) ? fx.flatterTipShare : RR[type].tipShare;
      let tip = Math.round(fee * tipShare);

      if (type === 'truth') {
        if (tags.has('fragile') && v.fortune === 'bad') { rep = RR.truthFragileBad.rep; tip = 0; }
        if (tags.has('spy')) { rep = RR.truthSpy.rep; drama = RR.truthSpy.drama; }
        if (v.fortune === 'good') { rep += R.fortune.goodTruth.rep; drama += R.fortune.goodTruth.drama; }
        if (fx.truthExtraRep && !(tags.has('fragile') && v.fortune === 'bad')) rep += fx.truthExtraRep;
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

      // Every reading ends in the same choice: pitch a charm, or end the visit.
      s.phase = 'pitch';
      // Drama can already be maxed from the reading itself.
      checkDrama(s, 'pitch', 'reading');
      return v;
    }

    // ---------- pitch ----------
    /** Open the charm drawer (from the pitch choice). */
    function openDrawer(s) {
      if (s.phase !== 'pitch') throw new Error('Not in pitch phase');
      s.phase = 'upsell';
      return true;
    }

    // ---------- upsell ----------
    function chanceFor(s, itemId, mult) {
      const cust = current(s);
      const item = ITEMS[itemId];
      const c = acceptChance(R, customerTags(cust, visitClues(s)), cust.category, item, mult) +
        readingChanceBonus(R, s.visit.reading) +
        fortuneChanceBonus(R, s.visit.fortune, s.visit.reading, cust.category, item) +
        eventChanceBonus(eventData(s), cust.category, item, mult);
      return clamp(c, R.accept.min, R.accept.max);
    }

    /** Exposure a sale of itemId at mult would add right now (same number closeDeal applies). */
    function saleDramaRisk(s, itemId, mult) {
      const item = ITEMS[itemId];
      if (!item) return 0;
      const v = s.visit;
      const extra4x = mult === 4 ? R.sale.price4xExtraDrama : 0;
      const badScare = (v && v.fortune === 'bad' && v.reading === 'scare') ? R.fortune.badScareSaleDrama : 0;
      return item.dramaRisk + extra4x + badScare + (fxOf(s).saleExtraDrama || 0);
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
      const v = s.visit;
      const tags = customerTags(current(s), visitClues(s));
      const chance = chanceFor(s, itemId, mult);
      const accepted = tags.has('spy') || rng() * 100 < chance;
      const price = item.basePrice * mult;
      v.sale = { itemId, mult, price, chance, accepted };

      if (accepted) {
        s.stock[itemId] -= 1;
        s.stats.sold += 1;
        s.stats.earned += price;
        apply(s, { money: price, drama: saleDramaRisk(s, itemId, mult) }, v.deltas);
        if (tags.has('spy')) v.spySold = true;
        v.expression = 'happy';
        finishVisit(s, 'scam');
      } else {
        s.stats.refused += 1;
        apply(s, { rep: R.refuse.rep, drama: R.refuse.drama + (fxOf(s).refuseExtraDrama || 0) }, v.deltas);
        v.expression = 'suspicious';
        finishVisit(s, 'fail');
      }
      return v.sale;
    }

    /** End the visit without a sale (from the pitch choice or the open drawer). */
    function skipSale(s) {
      if (s.phase !== 'upsell' && s.phase !== 'pitch') throw new Error('Not in pitch/upsell phase');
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
      const tags = customerTags(cust, visitClues(s));
      s.dayLog.push({
        customerId: cust.id, stage: v.stage || 1, reading: v.reading, outcome, spySold: v.spySold,
        spy: tags.has('spy'), mult: v.sale ? v.sale.mult : 0, sold: !!(v.sale && v.sale.accepted),
        deltas: Object.assign({}, v.deltas)
      });
      s.memory[cust.id] = { visits: s.seen[cust.id], last: { reading: v.reading, outcome, mult: v.sale ? v.sale.mult : 0 } };
      s.phase = 'outcome';
      checkDrama(s, 'outcome', outcome === 'scam' ? 'sale' : (outcome === 'fail' ? 'refuse' : 'reading'));
    }

    // ---------- drama / bribe ----------
    function checkDrama(s, returnPhase, cause) {
      if (s.drama < 100) return false;
      s.lastDramaCause = cause || s.lastDramaCause || null;
      if (!s.bribeUsed) {
        s.bribeReturn = returnPhase;
        s.phase = 'bribe';
      } else {
        s.exposeCause = s.lastDramaCause || null;
        s.ending = 'exposed';
        s.phase = 'ended';
      }
      return true;
    }

    function bribeCost(s) {
      const minCost = C.bribe.minCost || 100;
      return Math.max(minCost, Math.floor(s.money * C.bribe.moneyShare));
    }
    function canPayBribe(s) {
      return s.phase === 'bribe' && s.money >= bribeCost(s);
    }

    function payBribe(s) {
      if (s.phase !== 'bribe') throw new Error('No bribe offered');
      if (!canPayBribe(s)) throw new Error('Not enough money to bribe');
      const cost = bribeCost(s);
      s.money -= cost;
      s.drama = C.bribe.dramaAfter;
      s.bribeUsed = true;
      s.lastDramaCause = null;
      const post = { key: 'bribe', generic: true };
      if (s.bribeReturn === 'dayEnd') {
        const alerts = s.news.filter((n) => n.alert);
        const rest = s.news.filter((n) => !n.alert);
        s.news = alerts.concat([post], rest).slice(0, C.feedSize);
      } else {
        s.news.push(post);
      }
      const ret = s.bribeReturn;
      s.bribeReturn = null;
      if (ret === 'dayEnd') finalizeDay(s);
      else s.phase = ret;
      return cost;
    }

    function declineBribe(s) {
      if (s.phase !== 'bribe') throw new Error('No bribe offered');
      s.bribeReturn = null;
      s.exposeCause = s.lastDramaCause || null;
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
      const carried = (s.news || []).filter((n) => n.key === 'bribe');
      const alerts = [];
      // Spies who were sold to post their footage tonight
      s.dayLog.forEach((e) => {
        if (e.spySold) {
          apply(s, { drama: R.spyExpose.drama, rep: R.spyExpose.rep });
          alerts.push({ key: 'spyExpose', generic: true, customerId: e.customerId, alert: true });
        }
      });
      const fx = fxOf(s);
      if (fx.safeDayDrama && !s.dayLog.some((e) => e.spySold)) apply(s, { drama: fx.safeDayDrama });
      s.news = alerts.concat(carried, buildFeed(s, C.feedSize - alerts.length - carried.length));
      // Rent (a flood day can bring a discount)
      const baseRent = tierData(s).rent;
      s.lastRent = fx.rentDiscount ? Math.round(baseRent * (1 - fx.rentDiscount)) : baseRent;
      s.lastRentDiscount = fx.rentDiscount ? Math.round(fx.rentDiscount * 100) : 0;
      s.money -= s.lastRent;
      s.phase = 'dayEnd';
      if (s.money < 0) { s.ending = 'bankrupt'; return; }
      if (checkDrama(s, 'dayEnd', 'spy')) return;
      finalizeDay(s);
    }

    /**
     * Netizen feed: one post that roasts what happened today (4x prices, an
     * all-honest day, a dodged spy, no sales at all...), then the most
     * newsworthy customer posts, up to `room` posts in total.
     */
    function daySatire(s) {
      const log = s.dayLog;
      if (!log.length) return [];
      const readings = log.map((e) => e.reading);
      const all = (r) => readings.every((x) => x === r);
      const earned = log.reduce((a, e) => a + Math.max(0, e.deltas.money), 0);
      const rip = log.find((e) => e.sold && e.mult === 4);
      const spyDodged = log.find((e) => e.spy && !e.spySold);
      const found = [];
      const fx = fxOf(s);
      if (fx.safeDayDrama && !log.some((e) => e.spySold)) found.push({ key: 'eventPatrolSafe' });
      if (fx.rentDiscount) found.push({ key: 'eventRainRent' });
      if (rip) found.push({ key: 'dayRip4x', customerId: rip.customerId });
      if (spyDodged) found.push({ key: 'daySpyDodged', customerId: spyDodged.customerId });
      if (all('truth')) found.push({ key: 'dayAllTruth' });
      if (all('scare')) found.push({ key: 'dayAllScare' });
      if (log.filter((e) => e.outcome === 'fail').length >= 2) found.push({ key: 'dayRefusedMany' });
      if (earned >= tierData(s).rent * C.bigDayRent) found.push({ key: 'dayBigMoney' });
      if (!log.some((e) => e.sold)) found.push({ key: 'dayNoSale' });
      if (all('flatter')) found.push({ key: 'dayFlatter' });
      return found;
    }

    function buildFeed(s, room) {
      const feed = [];
      if (room <= 0) return feed;
      // Prefer a different roast than yesterday's.
      const roasts = daySatire(s);
      const roast = roasts.find((r) => r.key !== s.lastSatire) || roasts[0];
      if (roast) { feed.push(Object.assign({ generic: true, satire: true }, roast)); s.lastSatire = roast.key; }
      const weight = { scam: 0, fail: 1, released: 2, flatter: 3, truth: 4 };
      const posts = s.dayLog
        .filter((e) => !e.spySold && !(roast && roast.customerId === e.customerId))
        .map((e, i) => ({ e, i }))
        .sort((a, b) => (b.e.stage - a.e.stage) || (weight[a.e.outcome] - weight[b.e.outcome]) || (a.i - b.i));
      posts.forEach(({ e }) => {
        if (feed.length >= room) return;
        if (e.outcome === 'released') feed.push({ key: 'released', generic: true, customerId: e.customerId });
        else feed.push({ key: e.outcome, customerId: e.customerId, stage: e.stage });
      });
      return feed;
    }

    /** What today did to the till and the meters, for the day-end sheet. */
    function daySummary(s) {
      const st = s.dayStart || { money: s.money, rep: s.rep, drama: s.drama };
      const income = (s.dayLog || []).reduce((a, e) => a + Math.max(0, e.deltas.money), 0);
      const sold = (s.dayLog || []).filter((e) => e.sold).length;
      return {
        income, sold, visits: (s.dayLog || []).length, rent: s.lastRent || 0,
        net: s.money - st.money, rep: s.rep - st.rep, drama: s.drama - st.drama, event: s.event || null
      };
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
      if (!s.ending) rollNextEvent(s);
    }

    /** Pick tomorrow's event (shown in prep), never the same one two days running. */
    function rollNextEvent(s) {
      const list = data.events || [];
      if (!list.length) { s.nextEvent = null; return null; }
      const nextDay = s.day + 1;
      const chance = C.eventChance !== undefined ? C.eventChance : 0.65;
      if (nextDay < 2 || rng() >= chance) { s.nextEvent = null; return null; }
      const pool = list.filter((ev) => (ev.minDay || 2) <= nextDay && ev.id !== s.lastEvent && ev.id !== s.event);
      const chosen = pool.length ? pick(pool) : pick(list);
      s.nextEvent = chosen.id;
      return chosen;
    }

    // ---------- prep ----------
    function boostCost(s, boostId) {
      const b = BOOSTS[boostId];
      if (!b) return Infinity;
      return b.flatCost !== undefined ? b.flatCost : (b.costPerTier || 0) * s.tier;
    }

    function canBuyBoost(s, boostId) {
      if (s.phase !== 'prep' || !BOOSTS[boostId]) return false;
      if (s.prepUsed && s.prepUsed[boostId]) return false;
      return s.money >= boostCost(s, boostId);
    }

    function buyBoost(s, boostId) {
      if (!canBuyBoost(s, boostId)) return false;
      const fx = BOOSTS[boostId].effects || {};
      s.money -= boostCost(s, boostId);
      s.prepUsed = s.prepUsed || {};
      s.prepUsed[boostId] = true;
      // Applied directly: yesterday's blessing must not double it.
      if (fx.rep) s.rep = clamp(s.rep + fx.rep, 0, 100);
      if (fx.drama) s.drama = clamp(s.drama + fx.drama, 0, 100);
      if (fx.extraCustomer) s.pending.push({ type: 'extraCustomer', count: fx.extraCustomer });
      if (fx.lookout) s.pending.push({ type: 'lookout' });
      return true;
    }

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

    /**
     * Tutorial: put a plain, non-spy customer first in line on day 1, before
     * anything has happened. Touches no rules; just who walks in first.
     */
    function seatTutorialCustomer(s) {
      if (s.day !== 1 || s.queueIndex !== 0 || s.phase !== 'consult') return false;
      const v = s.visit;
      if (v.reading || v.flipped.some(Boolean) || v.cluesFound.length) return false;
      const safe = (C.tutorialCustomers || []).filter((id) => CUST[id] && !customerTags(CUST[id]).has('spy'));
      if (!safe.length || safe.indexOf(s.queue[0]) !== -1) return !!safe.length;
      const inLine = safe.find((id) => s.queue.indexOf(id) !== -1);
      const id = inLine || pick(safe);
      const old = s.queue[0];
      s.seen[old] -= 1;
      if (!s.seen[old]) delete s.seen[old];
      if (inLine) s.queue[s.queue.indexOf(id)] = old;
      s.queue[0] = id;
      s.lastQueue = s.queue.slice();
      if (s.recentQueues && s.recentQueues.length) s.recentQueues[s.recentQueues.length - 1] = s.queue.slice();
      beginVisit(s);
      return true;
    }

    function continueEndless(s) {
      if (s.phase !== 'ended' || DAY10_ENDINGS.indexOf(s.ending) === -1) return false;
      s.endless = true;
      s.ending = null;
      s.phase = 'prep';
      rollNextEvent(s);
      return true;
    }

    return {
      data, items: ITEMS, customers: CUST, tiers: TIERS,
      newGame, startDay, current, flipCard, findClue, chooseReading,
      playstyleEpithet, daySummary,
      boosts: BOOSTS, boostCost, canBuyBoost, buyBoost,
      events: EVENTS, eventData, nextEventData, rollNextEvent,
      openDrawer, chanceFor, saleDramaRisk, bribeCost, canPayBribe, sellable, closeDeal, skipSale, payBribe, declineBribe,
      next, acknowledgeDayEnd, buyStock, upgradeStatus, upgrade, openNextDay,
      continueEndless, day10Ending, tierData, visitClues, visitIntro, visitStage, seatTutorialCustomer,
      isCompatible: (s) => isCompatibleSave(s, data),
      tagsOf: (s) => customerTags(current(s), visitClues(s))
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

  return {
    createEngine, acceptChance, customerTags, stageFor, stageData, fortuneChanceBonus, readingChanceBonus, isCompatibleSave, playstyleEpithet,
    seededRng, FORTUNES, DAY10_ENDINGS, ENDINGS, SAVE_VERSION
  };
});
