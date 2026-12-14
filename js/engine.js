/*
 * Paper Oracle — game engine.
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
  const ZODIAC_BUFFS = ['venus', 'rahu', 'ketu'];
  const DAY10_ENDINGS = ['trueGuru', 'richScammer', 'normal'];
  const ENDINGS = ['trueGuru', 'richScammer', 'normal', 'exposed', 'bankrupt'];
  const SAVE_VERSION = 2;
  const PHASES = ['consult', 'pitch', 'upsell', 'outcome', 'bribe', 'dayEnd', 'prep', 'ended'];
  // v5.3 Oracle Mirror: pure cosmetics kept in meta.oracle (never in the run save, never in any odds).
  const ORACLE_SLOTS = ['hat', 'outfit', 'glasses', 'trinket'];
  const RITUAL_TOOL_IDS = ['siamsee', 'palmistry', 'candleBowl', 'zodiacWheel'];
  // v1.6 Mystic Arena TV show (all optional state: s.tv / s.tvLog / meta.codex.tv).
  const TV_STAGES = ['tv_debut', 'tv_duel', 'tv_final', 'tv_interview', 'tv_endless'];
  const TV_STATUSES = ['offer', 'pick', 'reveal', 'ask', 'summary', 'done'];
  const TV_STYLES = ['accurate', 'hype', 'upsell'];
  const TV_ANSWERS = ['calm', 'sell', 'clapback'];
  const TV_LOG_VALUES = ['win', 'lose', 'skip', 'calm', 'sell', 'clapback'];
  const DEFAULT_ORACLE_EQUIPPED = Object.freeze({ hat: 'hat_none', outfit: 'outfit_classic', glasses: 'glasses_none', trinket: 'trinket_none' });
  /** Small stable string hash (FNV-1a) for deterministic, flicker-free picks on re-render. */
  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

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
    if (s.endless && s.day >= 25) return 'endlessLegend';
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

  const SAVE_SIG_PREFIX = 'PO2';
  const MAX_SAVE_MONEY = 100000000;
  const MIN_SAVE_MONEY = -1000000;
  const MAX_SAVE_DAY = 9999;

  /** Deterministic JSON with sorted object keys so signatures survive re-serialization. */
  function canonicalJSON(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'null';
    if (typeof v === 'string') return JSON.stringify(v);
    if (Array.isArray(v)) {
      let out = '[';
      for (let i = 0; i < v.length; i++) {
        if (i) out += ',';
        out += canonicalJSON(v[i]);
      }
      return out + ']';
    }
    if (typeof v === 'object') {
      const keys = Object.keys(v).sort();
      let out = '{', first = true;
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i], val = v[k];
        if (val === undefined || typeof val === 'function') continue;
        if (!first) out += ',';
        first = false;
        out += JSON.stringify(k) + ':' + canonicalJSON(val);
      }
      return out + '}';
    }
    return 'null';
  }

  /** Dual-32-bit keyed avalanche digest (16 lowercase hex chars) over canonical payload. */
  function signSavePayload(kind, obj) {
    const body = canonicalJSON(obj);
    const msg = 'PaperOracle#v2|' + String(kind || '') + '|' + body + '|#' + body.length;
    let h1 = 0x811c9dc5 ^ 0x504f3221;
    let h2 = 0x9e3779b9 ^ 0x4b437632;
    for (let i = 0; i < msg.length; i++) {
      const c = msg.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h1 = ((h1 << 13) | (h1 >>> 19)) ^ (h2 >>> 7);
      h2 ^= (c + ((i * 31) & 0xffff));
      h2 = Math.imul(h2, 0x85ebca6b);
      h2 = ((h2 << 11) | (h2 >>> 21)) ^ (h1 >>> 5);
    }
    for (let i = msg.length - 1; i >= 0; i--) {
      const c = msg.charCodeAt(i);
      h2 ^= c ^ (i & 0xff);
      h2 = Math.imul(h2, 0xc2b2ae35);
      h1 ^= h2 >>> 16;
      h1 = Math.imul(h1, 0x27d4eb2d);
    }
    // Murmur3 fmix32 finalizers for full bit diffusion
    h1 ^= h1 >>> 16; h1 = Math.imul(h1, 0x85ebca6b); h1 ^= h1 >>> 13; h1 = Math.imul(h1, 0xc2b2ae35); h1 ^= h1 >>> 16;
    h2 ^= h2 >>> 16; h2 = Math.imul(h2, 0x85ebca6b); h2 ^= h2 >>> 13; h2 = Math.imul(h2, 0xc2b2ae35); h2 ^= h2 >>> 16;
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  }

  function verifySavePayload(kind, obj, sig) {
    if (typeof sig !== 'string' || !/^[0-9a-f]{16}$/.test(sig)) return false;
    return signSavePayload(kind, obj) === sig;
  }

  function utf8ToB64Url(str) {
    let b64;
    if (typeof Buffer === 'function') {
      b64 = Buffer.from(str, 'utf8').toString('base64');
    } else if (typeof TextEncoder === 'function' && typeof btoa === 'function') {
      const bytes = new TextEncoder().encode(str);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      b64 = btoa(bin);
    } else {
      b64 = btoa(unescape(encodeURIComponent(str)));
    }
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function b64UrlToUtf8(b64u) {
    if (typeof b64u !== 'string' || !/^[A-Za-z0-9_-]+$/.test(b64u)) return null;
    const pad = b64u.length % 4;
    if (pad === 1) return null;
    const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + (pad ? '===='.slice(pad) : '');
    try {
      if (typeof Buffer === 'function') return Buffer.from(b64, 'base64').toString('utf8');
      const bin = atob(b64);
      if (typeof TextDecoder === 'function') {
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      }
      return decodeURIComponent(escape(bin));
    } catch (e) {
      return null;
    }
  }

  const isIntIn = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  /** Optional TV show log of the run: { tv_debut: 'win', tv_interview: 'calm', ... }. */
  function isValidTvLog(log) {
    if (log === undefined || log === null) return true;
    if (!isObj(log)) return false;
    return Object.keys(log).every((k) => TV_STAGES.indexOf(k) !== -1 && TV_LOG_VALUES.indexOf(log[k]) !== -1);
  }

  /** Optional in-progress TV show state. Old saves have none; a bad one is rejected, never trusted. */
  function isValidTvState(tv, toolIds) {
    if (tv === undefined || tv === null) return true;
    if (!isObj(tv)) return false;
    if (TV_STAGES.indexOf(tv.id) === -1 || TV_STATUSES.indexOf(tv.status) === -1) return false;
    if (tv.mode !== undefined && ['duel', 'interview'].indexOf(tv.mode) === -1) return false;
    if (!isIntIn(tv.day, 1, MAX_SAVE_DAY)) return false;
    if (tv.step !== undefined && !isIntIn(tv.step, 0, 9)) return false;
    if (tv.total !== undefined && !isIntIn(tv.total, 0, 9)) return false;
    if (tv.scoreUs !== undefined && !isIntIn(tv.scoreUs, 0, 99)) return false;
    if (tv.scoreRival !== undefined && !isIntIn(tv.scoreRival, 0, 99)) return false;
    if (tv.rating !== undefined && !isIntIn(tv.rating, 0, 100)) return false;
    if (tv.tool !== undefined && tv.tool !== null && !(toolIds ? toolIds[tv.tool] : RITUAL_TOOL_IDS.indexOf(tv.tool) !== -1)) return false;
    if (tv.style !== undefined && tv.style !== null && TV_STYLES.indexOf(tv.style) === -1) return false;
    if (tv.rivalId !== undefined && tv.rivalId !== null && typeof tv.rivalId !== 'string') return false;
    if (tv.rounds !== undefined) {
      if (!Array.isArray(tv.rounds) || tv.rounds.length > 9) return false;
      const okRound = (r) => isObj(r) && isIntIn(r.us, 0, 99) && isIntIn(r.rival, 0, 99) &&
        (r.tool === undefined || r.tool === null || RITUAL_TOOL_IDS.indexOf(r.tool) !== -1) &&
        (r.style === undefined || r.style === null || TV_STYLES.indexOf(r.style) !== -1);
      if (!tv.rounds.every(okRound)) return false;
    }
    if (tv.answers !== undefined) {
      if (!Array.isArray(tv.answers) || tv.answers.length > 9 || !tv.answers.every((a) => TV_ANSWERS.indexOf(a) !== -1)) return false;
    }
    if (tv.acc !== undefined) {
      if (!isObj(tv.acc)) return false;
      const ak = Object.keys(tv.acc);
      for (let i = 0; i < ak.length; i++) {
        const v = tv.acc[ak[i]];
        if (!Number.isFinite(v) || v < -100000 || v > 1000000) return false;
      }
    }
    if (tv.result !== undefined && tv.result !== null && TV_LOG_VALUES.indexOf(tv.result) === -1) return false;
    return true;
  }

  function isCompatibleSave(s, data) {
    if (!s || typeof s !== 'object' || s.saveVersion !== SAVE_VERSION) return false;
    if (PHASES.indexOf(s.phase) === -1) return false;
    if (!Number.isFinite(s.money) || !Number.isFinite(s.rep) || !Number.isFinite(s.drama) || !Number.isFinite(s.day)) return false;
    if (s.money < MIN_SAVE_MONEY || s.money > MAX_SAVE_MONEY) return false;
    if (!Number.isInteger(s.day) || s.day < 1 || s.day > MAX_SAVE_DAY) return false;
    if (!(s.rep >= 0 && s.rep <= 100) || !(s.drama >= 0 && s.drama <= 100)) return false;
    if (!isObj(s.stock) || !isObj(s.seen) || !isObj(s.memory) || !Array.isArray(s.queue) || !isObj(s.stats)) return false;
    if (!s.buff || typeof s.buff !== 'object') return false;
    if (!Array.isArray(s.dayLog) || !Array.isArray(s.news) || !Array.isArray(s.pending)) return false;
    if (!Number.isInteger(s.queueIndex) || s.queueIndex < 0 || s.queueIndex > s.queue.length) return false;
    const stockKeys = Object.keys(s.stock);
    for (let i = 0; i < stockKeys.length; i++) {
      const q = s.stock[stockKeys[i]];
      if (!Number.isInteger(q) || q < 0 || q > 9999) return false;
    }
    const seenKeys = Object.keys(s.seen);
    for (let i = 0; i < seenKeys.length; i++) {
      const n = s.seen[seenKeys[i]];
      if (!Number.isInteger(n) || n < 0 || n > 9999) return false;
    }
    const statKeys = ['truth', 'flatter', 'scare', 'sold', 'refused', 'earned'];
    for (let i = 0; i < statKeys.length; i++) {
      const val = s.stats[statKeys[i]];
      if (val !== undefined && (!Number.isFinite(val) || val < 0 || val > MAX_SAVE_MONEY)) return false;
    }
    if (!isValidTvLog(s.tvLog)) return false;
    if (s.phase === 'bribe' && ['consult', 'pitch', 'outcome', 'dayEnd'].indexOf(s.bribeReturn) === -1) return false;
    if (VISIT_PHASES.indexOf(s.phase) !== -1 || (s.phase === 'bribe' && s.bribeReturn !== 'dayEnd')) {
      const v = s.visit;
      if (!isObj(v)) return false;
      if (!Array.isArray(v.flipped) || v.flipped.length !== 3) return false;
      if (!Array.isArray(v.cards) || v.cards.length !== 3) return false;
      if (!Array.isArray(v.cluesFound) || !isObj(v.deltas)) return false;
      if (v.fee !== undefined && (!Number.isFinite(v.fee) || v.fee < 0 || v.fee > MAX_SAVE_MONEY)) return false;
      if (v.tip !== undefined && (!Number.isFinite(v.tip) || v.tip < 0 || v.tip > MAX_SAVE_MONEY)) return false;
      if (v.stage !== undefined && (!Number.isInteger(v.stage) || v.stage < 1 || v.stage > 10)) return false;
    }
    if (data) {
      const ids = {};
      data.customers.forEach((c) => { ids[c.id] = true; });
      const itemIds = {};
      data.items.forEach((it) => { itemIds[it.id] = true; });
      if (!stockKeys.every((id) => itemIds[id])) return false;
      if (!seenKeys.every((id) => ids[id])) return false;
      if (!s.queue.every((id) => ids[id])) return false;
      if (s.visit && !ids[s.visit.customerId]) return false;
      if (!Number.isInteger(s.tier) || s.tier < 1 || s.tier > data.shrineTiers.length) return false;
      if (s.phase === 'ended' && ENDINGS.indexOf(s.ending) === -1) return false;
      if (s.visit && s.visit.sale && !itemIds[s.visit.sale.itemId]) return false;
      if (!s.news.every((n) => n && (!n.customerId || ids[n.customerId]))) return false;
      const evIds = {};
      (data.events || []).forEach((e) => { evIds[e.id] = true; });
      if (['event', 'nextEvent', 'lastEvent'].some((k) => s[k] && !evIds[s[k]])) return false;
      if (s.recentEvents !== undefined && (!Array.isArray(s.recentEvents) || !s.recentEvents.every((id) => evIds[id]))) return false;
      if (s.prevQueue !== undefined && (!Array.isArray(s.prevQueue) || !s.prevQueue.every((id) => ids[id]))) return false;
      if (s.wholesalerOffer !== undefined && s.wholesalerOffer !== null) {
        const wo = s.wholesalerOffer;
        if (!isObj(wo) || !Array.isArray(wo.items) || !Number.isFinite(wo.cost) || wo.cost < 0 || wo.cost > MAX_SAVE_MONEY) return false;
        if (!wo.items.every((x) => isObj(x) && itemIds[x.id] && Number.isInteger(x.qty) && x.qty > 0 && x.qty <= 99)) return false;
      }
      const toolIds = {};
      (data.tableTools || []).forEach((t) => { toolIds[t.id] = true; });
      if (s.ownedTools !== undefined && (!Array.isArray(s.ownedTools) || !s.ownedTools.every((id) => toolIds[id]))) return false;
      if (s.equippedTool !== undefined && s.equippedTool !== null && !toolIds[s.equippedTool]) return false;
      if (!isValidTvState(s.tv, toolIds)) return false;
    } else if (s.tier !== undefined && (!Number.isInteger(s.tier) || s.tier < 1 || s.tier > 4)) {
      return false;
    }
    return true;
  }

  /** Layer 2 sanity & bounds validation for meta (codex, seals, epithets, oracle cosmetics). */
  function isValidMeta(m, data) {
    if (!isObj(m) || m.metaVersion !== 1) return false;
    if (m.lang !== undefined && m.lang !== 'th' && m.lang !== 'en') return false;
    if (m.best !== undefined) {
      if (!isObj(m.best)) return false;
      if (m.best.day !== undefined && (!Number.isInteger(m.best.day) || m.best.day < 0 || m.best.day > MAX_SAVE_DAY)) return false;
      if (m.best.money !== undefined && (!Number.isFinite(m.best.money) || m.best.money < 0 || m.best.money > MAX_SAVE_MONEY)) return false;
    }
    if (m.seals !== undefined) {
      if (!isObj(m.seals)) return false;
      const sk = Object.keys(m.seals);
      for (let i = 0; i < sk.length; i++) {
        if (m.seals[sk[i]] && ENDINGS.indexOf(sk[i]) === -1) return false;
      }
    }
    const custIds = data ? byId(data.customers || []) : null;
    const itemIds = data ? byId(data.items || []) : null;
    const epIds = data && data.epithets ? data.epithets : null;
    const oracleMap = data ? byId(data.oracleItems || []) : null;
    if (m.codex !== undefined) {
      if (!isObj(m.codex)) return false;
      const cx = m.codex;
      if (cx.customersMet !== undefined) {
        if (!isObj(cx.customersMet)) return false;
        if (custIds && !Object.keys(cx.customersMet).every((id) => !cx.customersMet[id] || !!custIds[id])) return false;
      }
      if (cx.highestStage !== undefined) {
        if (!isObj(cx.highestStage)) return false;
        const hk = Object.keys(cx.highestStage);
        for (let i = 0; i < hk.length; i++) {
          const st = cx.highestStage[hk[i]];
          if (!Number.isInteger(st) || st < 1 || st > 10) return false;
          if (custIds && !custIds[hk[i]]) return false;
        }
      }
      if (cx.limitedBought !== undefined) {
        if (!isObj(cx.limitedBought)) return false;
        const lk = Object.keys(cx.limitedBought);
        for (let i = 0; i < lk.length; i++) {
          const cnt = cx.limitedBought[lk[i]];
          if (!Number.isInteger(cnt) || cnt < 0 || cnt > 99999) return false;
          if (itemIds && !itemIds[lk[i]]) return false;
        }
      }
      if (cx.epithets !== undefined) {
        if (!isObj(cx.epithets)) return false;
        if (epIds && !Object.keys(cx.epithets).every((id) => !cx.epithets[id] || !!epIds[id])) return false;
      }
    }
    if (m.codex !== undefined && isObj(m.codex) && m.codex.tv !== undefined) {
      const tv = m.codex.tv;
      if (!isObj(tv)) return false;
      if (['appearances', 'wins', 'interviews'].some((k) => tv[k] !== undefined && !isIntIn(tv[k], 0, 99999))) return false;
      if (['debut', 'champion'].some((k) => tv[k] !== undefined && typeof tv[k] !== 'boolean')) return false;
    }
    if (m.oracle !== undefined) {
      if (!isObj(m.oracle)) return false;
      if (m.oracle.bought !== undefined) {
        if (!isObj(m.oracle.bought)) return false;
        if (oracleMap && !Object.keys(m.oracle.bought).every((id) => !m.oracle.bought[id] || !!oracleMap[id])) return false;
      }
      if (m.oracle.equipped !== undefined) {
        if (!isObj(m.oracle.equipped)) return false;
        const ek = Object.keys(m.oracle.equipped);
        for (let i = 0; i < ek.length; i++) {
          const slot = ek[i], id = m.oracle.equipped[slot];
          if (ORACLE_SLOTS.indexOf(slot) === -1) return false;
          if (oracleMap && (!oracleMap[id] || oracleMap[id].slot !== slot)) return false;
        }
      }
    }
    if (m.quickRitual !== undefined && typeof m.quickRitual !== 'boolean') return false;
    if (m.seenRituals !== undefined) {
      if (!isObj(m.seenRituals)) return false;
      const rk = Object.keys(m.seenRituals);
      for (let i = 0; i < rk.length; i++) {
        if (RITUAL_TOOL_IDS.indexOf(rk[i]) === -1) return false;
        if (typeof m.seenRituals[rk[i]] !== 'boolean') return false;
      }
    }
    return true;
  }

  /**
   * Verify a localStorage record with 2-layer integrity:
   *   Layer 1: signature check (unsigned legacy records pass only when requireSig is false)
   *   Layer 2: schema + bounds validation
   */
  function verifyStoredRecord(kind, rawObj, sig, data, opts) {
    if (rawObj === null || rawObj === undefined) return { ok: true, value: null, legacy: false, tampered: false };
    const requireSig = !!(opts && opts.requireSig);
    if (sig !== null && sig !== undefined && sig !== '') {
      if (!verifySavePayload(kind, rawObj, sig)) return { ok: false, value: null, reason: 'signature', tampered: true };
    } else if (requireSig) {
      return { ok: false, value: null, reason: 'missing_sig', tampered: true };
    }
    const valid = kind === 'meta' ? isValidMeta(rawObj, data) : isCompatibleSave(rawObj, data);
    if (!valid) return { ok: false, value: null, reason: 'bounds', tampered: true };
    return { ok: true, value: rawObj, legacy: !sig, tampered: false };
  }

  /** Encode current run save (nullable) + meta into a signed, portable transfer code. */
  function exportSaveCode(saveObj, metaObj, data) {
    if (!isValidMeta(metaObj, data)) throw new Error('Invalid meta for export');
    if (saveObj !== null && saveObj !== undefined && !isCompatibleSave(saveObj, data)) {
      throw new Error('Invalid save for export');
    }
    const payload = { v: SAVE_VERSION, s: saveObj || null, m: metaObj };
    const sig = signSavePayload('transfer', payload);
    return SAVE_SIG_PREFIX + '.' + utf8ToB64Url(canonicalJSON(payload)) + '.' + sig;
  }

  /** Decode and verify a portable transfer code (Layer 1 signature + Layer 2 bounds). */
  function importSaveCode(rawCode, data) {
    const cleaned = String(rawCode || '').replace(/[\s\u200B-\u200D\uFEFF]+/g, '');
    if (!cleaned) return { ok: false, reason: 'empty' };
    const parts = cleaned.split('.');
    if (parts.length !== 3 || parts[0] !== SAVE_SIG_PREFIX || !/^[0-9a-f]{16}$/.test(parts[2])) {
      return { ok: false, reason: 'format' };
    }
    const jsonStr = b64UrlToUtf8(parts[1]);
    if (!jsonStr) return { ok: false, reason: 'format' };
    let payload;
    try { payload = JSON.parse(jsonStr); } catch (e) { return { ok: false, reason: 'format' }; }
    if (!isObj(payload) || payload.v !== SAVE_VERSION || !isObj(payload.m)) {
      return { ok: false, reason: 'format' };
    }
    if (!verifySavePayload('transfer', payload, parts[2])) {
      return { ok: false, reason: 'tampered' };
    }
    if (!isValidMeta(payload.m, data)) return { ok: false, reason: 'bounds' };
    if (payload.s !== null && payload.s !== undefined && !isCompatibleSave(payload.s, data)) {
      return { ok: false, reason: 'bounds' };
    }
    return { ok: true, save: payload.s || null, meta: payload.m };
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
    const TOOLS = byId(data.tableTools || []);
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
    function sealsOf(metaOrOpts) {
      const m = metaOrOpts || (typeof opts.getMeta === 'function' ? opts.getMeta() : opts.meta);
      if (isObj(m) && isObj(m.seals)) return m.seals;
      if (isObj(opts.seals)) return opts.seals;
      return {};
    }

    function isSecretUnlocked(custOrId, meta) {
      const c = typeof custOrId === 'string' ? CUST[custOrId] : custOrId;
      if (!c) return false;
      if (!c.secret) return true;
      const seals = sealsOf(meta);
      return !!(c.unlockSeal && seals[c.unlockSeal]);
    }

    function newGame(meta) {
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
        prevQueue: [],
        lastSatire: null,
        whiteManSeen: false,
        exposeCause: null,
        lastDramaCause: null,
        lastRent: 0,
        lastRentDiscount: 0,
        dayStartStats: null,
        event: null,
        nextEvent: null,
        lastEvent: null,
        recentEvents: [],
        wholesalerOffer: null,
        ownedTools: [],
        equippedTool: null,
        stats: { truth: 0, flatter: 0, scare: 0, sold: 0, refused: 0, earned: 0 }
      };
      startDay(s, meta);
      return s;
    }

    function buildQueue(s, meta) {
      const n = C.customersPerDay + (s.buff && s.buff.extraCustomer ? s.buff.extraCustomer : 0);
      const seals = sealsOf(meta);
      const pool = data.customers.filter((c) =>
        c.minTier <= s.tier &&
        !c.lastInQueue &&
        (c.minDay || 1) <= s.day &&
        (!c.secret || !!(c.unlockSeal && seals[c.unlockSeal]))
      );
      // Nobody from the last 2 days comes back today (fall back to 2-days-ago, then yesterday if pool is tiny).
      const lastSet = {};
      (s.lastQueue || []).forEach((id) => { lastSet[id] = true; });
      const prevSet = {};
      (s.prevQueue || []).forEach((id) => { prevSet[id] = true; });
      // Least-seen first (regulars with a story count as partially seen), random tie-break.
      // On a tie, someone mid-story usually goes first, so arcs still finish in a bigger cast.
      const nudge = {};
      pool.forEach((c) => {
        const seen = s.seen[c.id] || 0;
        const stages = (c.stages || []).length;
        const edge = c.regular || seen >= 2 ? (C.storyTieEdge || 0) : (C.storyTieEdge || 0) * 0.25;
        if (seen > 0 && seen <= stages && rng() < edge) {
          nudge[c.id] = seen >= 2 ? 1.05 : (c.regular ? 0.55 : 1.02);
        } else {
          nudge[c.id] = 0;
        }
      });
      const fx = fxOf(s);
      const score = (c) => {
        let sc = (s.seen[c.id] || 0) / (c.regular ? C.regularWeight : 1) - nudge[c.id];
        if (c.secret && !(s.seen[c.id] || 0) && (s.day >= 2 || s.endless)) sc -= 0.4;
        if (fx.preferCategories && fx.preferCategories.indexOf(c.category) !== -1) sc -= 1.0;
        if (fx.preferSpy) {
          const nextStage = stageFor(c, (s.seen[c.id] || 0) + 1);
          if (customerTags(c, stageData(c, nextStage).clues).has('spy')) sc -= 1.0;
        }
        return sc;
      };
      let ranked = shuffle(pool.filter((c) => !lastSet[c.id] && !prevSet[c.id])).sort((a, b) => score(a) - score(b));
      if (ranked.length < n) {
        ranked = ranked.concat(shuffle(pool.filter((c) => !lastSet[c.id] && prevSet[c.id])).sort((a, b) => score(a) - score(b)));
      }
      if (ranked.length < n) {
        ranked = ranked.concat(shuffle(pool.filter((c) => lastSet[c.id])).sort((a, b) => score(a) - score(b)));
      }
      const q = ranked.slice(0, n).map((c) => c.id);
      // Never place a secret guest as the very first customer on Day 1 (protects 3-step Spotlight).
      if (s.day === 1 && q.length > 0 && CUST[q[0]] && CUST[q[0]].secret) {
        const regIdx = q.findIndex((id) => !CUST[id].secret);
        if (regIdx > 0) {
          const tmp = q[0]; q[0] = q[regIdx]; q[regIdx] = tmp;
        } else {
          const regFallback = ranked.find((c) => !c.secret && q.indexOf(c.id) === -1);
          if (regFallback) q[0] = regFallback.id;
        }
      }

      const specials = data.customers.filter((c) => c.lastInQueue && c.minTier <= s.tier);
      specials.forEach((sp) => {
        let comes;
        if (!s.endless && s.day <= C.maxDays) {
          comes = !s.whiteManSeen && s.day >= 3 && (rng() < 0.35 || s.day >= 7);
        } else {
          comes = !lastSet[sp.id] && !prevSet[sp.id] && rng() < 0.1;
        }
        if (comes) { q[n - 1] = sp.id; s.whiteManSeen = true; }
      });
      s.prevQueue = (s.lastQueue || []).slice();
      s.lastQueue = q.slice();
      return q;
    }

    function startDay(s, meta) {
      s.day += 1;
      s.dayStartStats = { money: s.money, rep: s.rep, drama: s.drama };
      s.morning = [];
      s.prepUsed = {};
      s.wholesalerOffer = null;
      s.buff = { repDouble: false, extraCustomer: 0, lookout: false, wholesalerLot: false };
      s.tv = null;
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
        } else if (p.type === 'wholesalerLot') {
          s.buff.wholesalerLot = true;
        } else if (p.type === 'tvBuzz') {
          // v1.6: next-day crowd + sale chance after a TV night (both capped)
          const cust = clamp(Math.floor(Number(p.customers) || 0), 0, 2);
          const sale = clamp(Math.floor(Number(p.sale) || 0), 0, (data.tvConfig && data.tvConfig.saleBuffMax) || 12);
          s.buff.extraCustomer += cust;
          s.buff.tvSale = sale;
          if (cust > 0 || sale > 0) s.morning.push({ type: 'tvBuzz', customers: cust, sale });
        }
      });
      s.event = s.day >= 2 && s.nextEvent && EVENTS[s.nextEvent] ? s.nextEvent : null;
      s.nextEvent = null;
      if (s.event) {
        s.lastEvent = s.event;
        s.recentEvents = (s.recentEvents || []).concat([s.event]).slice(-3);
        s.morning.push({ type: 'event', eventId: s.event });
      }
      s.dayLog = [];
      s.news = [];
      s.queue = buildQueue(s, meta);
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
      let stage = stageFor(cust, s.seen[id]);
      // white_man Stage 2 appears only when returning in Endless Day 11+ (preserving Days 1-10 rules).
      if (cust.id === 'white_man' && stage > 1 && !(s.endless && s.day > C.maxDays)) {
        stage = 1;
      }
      s.visit = {
        customerId: id,
        stage,
        line: pickLine(s, cust, stage),
        fortune: rolled.fortune,
        cards: rolled.cards,
        flipped: [false, false, false],
        rerolled: false,
        siamseeStick: null,
        siamseeShakes: 0,
        siamseeReshakes: 0,
        siamseeSpilled: false,
        palmUsed: false,
        palmPicked: [],
        palmWealth: false,
        palmSpyChecked: false,
        palmSpyDetected: false,
        palmBudgetTier: null,
        palmSloppy: false,
        candleDrops: 0,
        candleRuined: false,
        zodiacBuff: null,
        zodiacSpins: 0,
        zodiacRespins: 0,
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

    function buyTool(s, toolId) {
      if (s.phase !== 'prep') return false;
      const tool = TOOLS[toolId];
      if (!tool || s.tier < tool.minTier) return false;
      if (!Array.isArray(s.ownedTools)) s.ownedTools = [];
      if (s.ownedTools.indexOf(toolId) !== -1) return false;
      if (s.money < tool.cost) return false;
      s.money -= tool.cost;
      s.ownedTools.push(toolId);
      s.equippedTool = toolId;
      return true;
    }

    function equipTool(s, toolIdOrNull) {
      if (s.phase !== 'prep') return false;
      if (toolIdOrNull === null || toolIdOrNull === undefined || toolIdOrNull === '' || toolIdOrNull === 'none') {
        s.equippedTool = null;
        return true;
      }
      if (!TOOLS[toolIdOrNull]) return false;
      if (!Array.isArray(s.ownedTools) || s.ownedTools.indexOf(toolIdOrNull) === -1) return false;
      s.equippedTool = toolIdOrNull;
      return true;
    }

    function shakeSiamsee(s, opts) {
      if (s.phase !== 'consult' || !s.visit || s.equippedTool !== 'siamsee') return false;
      const v = s.visit;
      if (v.siamseeStick) return false;
      const power = (opts && typeof opts.power === 'number' && !isNaN(opts.power)) ? clamp(opts.power, 0, 100) : 55;
      if (power < 30) return { outcome: 'light' };
      const rolled = rollCards(current(s));
      const num = 1 + Math.floor(rng() * 28);
      v.cards = rolled.cards;
      v.fortune = rolled.fortune;
      v.flipped = [true, true, true];
      v.siamseeStick = { num, fortune: rolled.fortune };
      v.siamseeShakes = 1;
      v.siamseeReshakes = 0;
      if (power > 78) {
        v.siamseeSpilled = true;
        apply(s, { drama: 1 }, v.deltas);
        checkDrama(s, 'consult', 'siamsee');
        return { outcome: 'spill', stick: v.siamseeStick, num, fortune: rolled.fortune };
      }
      v.siamseeSpilled = false;
      return { outcome: 'clean', stick: v.siamseeStick, num, fortune: rolled.fortune };
    }

    function reshakeSiamsee(s) {
      if (s.phase !== 'consult' || !s.visit || s.equippedTool !== 'siamsee') return false;
      const v = s.visit;
      const reshakes = v.siamseeReshakes || 0;
      if (!v.siamseeStick || reshakes >= 2) return false;
      const rolled = rollCards(current(s));
      let num = 1 + Math.floor(rng() * 28);
      if (num === v.siamseeStick.num) num = (num % 28) + 1;
      v.cards = rolled.cards;
      v.fortune = rolled.fortune;
      v.flipped = [true, true, true];
      v.siamseeStick = { num, fortune: rolled.fortune };
      v.siamseeReshakes = reshakes + 1;
      v.rerolled = true;
      const cost = v.siamseeReshakes === 1 ? 2 : 5;
      apply(s, { drama: cost }, v.deltas);
      checkDrama(s, 'consult', 'siamsee');
      return v.siamseeStick;
    }

    function readPalmLine(s, lineId, opts) {
      if (s.phase !== 'consult' || !s.visit || s.equippedTool !== 'palmistry') return null;
      if (['fate', 'heart', 'wealth'].indexOf(lineId) === -1) return null;
      const v = s.visit;
      if (!Array.isArray(v.palmPicked)) v.palmPicked = [];
      if (v.palmPicked.length >= 2 || v.palmPicked.indexOf(lineId) !== -1) return null;
      const quality = (opts && opts.quality === 'sloppy') ? 'sloppy' : 'clean';
      const clean = quality === 'clean';
      v.palmPicked.push(lineId);
      if (!clean) {
        v.palmSloppy = true;
        apply(s, { drama: 1 }, v.deltas);
        checkDrama(s, 'consult', 'palmistry');
      }
      if (lineId === 'fate') {
        v.flipped = [true, true, true];
        return { line: 'fate', fortune: v.fortune, quality };
      }
      const cust = current(s);
      const tags = customerTags(cust, visitClues(s));
      if (lineId === 'heart') {
        const unfound = visitClues(s).filter((c) => v.cluesFound.indexOf(c.id) === -1);
        const clue = unfound.length ? (unfound.find((c) => c.tag && c.tag !== 'odd') || unfound[0]) : null;
        if (clue) v.cluesFound.push(clue.id);
        v.palmUsed = true;
        const spyDetected = !!(tags.has('spy') || (cust && cust.isSpy));
        if (clean) {
          v.palmSpyChecked = true;
          v.palmSpyDetected = spyDetected;
        }
        return { line: 'heart', clue, spyDetected, quality };
      }
      const budgetTier = (tags.has('rich') && (tags.has('gullible') || tags.has('believer'))) ? '4x' : (tags.has('broke') ? '1x' : '2x');
      v.palmBudgetTier = budgetTier;
      if (clean) v.palmWealth = true;
      return { line: 'wealth', budgetTier, quality };
    }

    function usePalmistry(s) {
      const res = readPalmLine(s, 'heart');
      return res ? res.clue : null;
    }

    function dripCandle(s, opts) {
      if (s.phase !== 'consult' || !s.visit || s.equippedTool !== 'candleBowl') return null;
      const v = s.visit;
      const drops = v.candleDrops || 0;
      if (v.candleRuined || drops >= 3) return null;
      const next = drops + 1;
      v.candleDrops = next;
      v.flipped = [true, true, true];
      const risk = next === 2 ? 0.20 : (next === 3 ? 0.45 : 0);
      const hasHit = opts && typeof opts.hit === 'boolean';
      const failed = next > 1 && (hasHit ? !opts.hit : (risk > 0 && rng() < risk));
      if (failed) {
        v.candleRuined = true;
        v.fortune = 'bad';
        apply(s, { drama: 6 }, v.deltas);
        checkDrama(s, 'consult', 'candleBowl');
        return { drops: next, ruined: true, fortune: 'bad' };
      }
      // Skill bonus: a hand-aimed third drop earns a little extra fame.
      if (next === 3 && opts && opts.skill === true) apply(s, { rep: 1 }, v.deltas);
      return { drops: next, ruined: false, fortune: v.fortune };
    }

    function spinZodiac(s, opts) {
      if (s.phase !== 'consult' || !s.visit || s.equippedTool !== 'zodiacWheel') return null;
      const v = s.visit;
      if (v.zodiacBuff) return null;
      const buff = (opts && ZODIAC_BUFFS.indexOf(opts.buff) !== -1) ? opts.buff : pick(ZODIAC_BUFFS);
      v.zodiacBuff = buff;
      v.zodiacSpins = 1;
      v.zodiacRespins = 0;
      v.flipped = [true, true, true];
      return buff;
    }

    function respinZodiac(s, opts) {
      if (s.phase !== 'consult' || !s.visit || s.equippedTool !== 'zodiacWheel') return null;
      const v = s.visit;
      if (!v.zodiacBuff || (v.zodiacRespins || 0) >= 1) return null;
      const others = ZODIAC_BUFFS.filter((b) => b !== v.zodiacBuff);
      const nextBuff = (opts && ZODIAC_BUFFS.indexOf(opts.buff) !== -1) ? opts.buff : pick(others);
      v.zodiacBuff = nextBuff;
      v.zodiacRespins = 1;
      apply(s, { drama: 3 }, v.deltas);
      checkDrama(s, 'consult', 'zodiacWheel');
      return nextBuff;
    }

    function chooseReading(s, type) {
      if (s.phase !== 'consult') throw new Error('Not in consult phase');
      if (['truth', 'flatter', 'scare'].indexOf(type) === -1) throw new Error('Bad reading: ' + type);
      const cust = current(s);
      const v = s.visit;
      if (v.zodiacBuff === 'rahu' && type === 'truth') throw new Error('Rahu locks truth reading');
      const tags = customerTags(cust, visitClues(s));
      const RR = R.reading;
      // Truth/flatter collect the teacher's fee; a scare earns only through a sale.
      const fx = fxOf(s);
      const zb = v.zodiacBuff || null;
      let fee = cust.noFee ? 0 : Math.round(tierData(s).baseFee * RR[type].feeShare * (fx.feeMultiplier || 1));
      if (zb === 'venus' && fee > 0) fee = Math.round(fee * 1.3);
      let rep = RR[type].rep;
      let drama = RR[type].drama;
      const tipShare = (type === 'flatter' && fx.flatterTipShare !== undefined) ? fx.flatterTipShare : RR[type].tipShare;
      let tipMult = 1;
      if (type === 'flatter' && s.equippedTool === 'candleBowl' && !v.candleRuined) {
        const drops = v.candleDrops || 0;
        if (drops === 1) tipMult = 1.2;
        else if (drops === 2) tipMult = 1.4;
        else if (drops >= 3) tipMult = 1.65;
      }
      let tip = Math.round(fee * tipShare * tipMult);

      if (type === 'truth') {
        if (tags.has('fragile') && v.fortune === 'bad') { rep = RR.truthFragileBad.rep; tip = 0; }
        if (tags.has('spy')) { rep = RR.truthSpy.rep; drama = RR.truthSpy.drama; }
        if (v.fortune === 'good') { rep += R.fortune.goodTruth.rep; drama += R.fortune.goodTruth.drama; }
        if (fx.truthExtraRep && !(tags.has('fragile') && v.fortune === 'bad')) rep += fx.truthExtraRep;
        if (zb === 'venus') rep += 1;
        if (zb === 'ketu') rep += 3;
        v.expression = v.fortune === 'good' ? 'happy' : (tags.has('fragile') && v.fortune === 'bad' ? 'shocked' : 'normal');
      } else if (type === 'flatter') {
        if (v.fortune === 'bad') s.pending.push({ type: 'badReview', customerId: cust.id });
        if (zb === 'venus') rep += 1;
        v.expression = 'happy';
      } else {
        if (tags.has('spy')) drama = RR.scareSpy.drama;
        v.expression = tags.has('spy') ? 'suspicious' : 'shocked';
      }
      if (zb === 'ketu' && drama > 0) drama = Math.max(0, drama - 5);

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
      if (s.visit && s.visit.zodiacBuff === 'ketu') throw new Error('Ketu locks charm drawer');
      s.phase = 'upsell';
      return true;
    }

    // ---------- upsell ----------
    function chanceFor(s, itemId, mult) {
      const cust = current(s);
      const item = ITEMS[itemId];
      const v = s.visit;
      const zb = (v && v.zodiacBuff) || null;
      let toolBonus = 0;
      if (s.equippedTool === 'siamsee' && v && v.siamseeShakes === 1 && !(v.siamseeReshakes > 0) && !v.siamseeSpilled) toolBonus += 5;
      if (v && v.palmWealth) toolBonus += 10;
      if (s.equippedTool === 'candleBowl' && v && !v.candleRuined) {
        const drops = v.candleDrops || 0;
        if (drops === 1) toolBonus += 5;
        else if (drops === 2) toolBonus += 10;
        else if (drops >= 3) toolBonus += 16;
      }
      if (zb === 'venus') toolBonus += 8;
      if (zb === 'rahu') toolBonus += 18;
      if (s.buff && s.buff.tvSale > 0) toolBonus += s.buff.tvSale;
      const c = acceptChance(R, customerTags(cust, visitClues(s)), cust.category, item, mult) +
        readingChanceBonus(R, s.visit.reading) +
        fortuneChanceBonus(R, s.visit.fortune, s.visit.reading, cust.category, item) +
        eventChanceBonus(eventData(s), cust.category, item, mult) +
        toolBonus;
      return clamp(c, R.accept.min, R.accept.max);
    }

    /** Exposure a sale of itemId at mult would add right now (same number closeDeal applies). */
    function saleDramaRisk(s, itemId, mult) {
      const item = ITEMS[itemId];
      if (!item) return 0;
      const v = s.visit;
      const zb = (v && v.zodiacBuff) || null;
      const extra4x = mult === 4 ? R.sale.price4xExtraDrama : 0;
      const badScare = (v && v.fortune === 'bad' && v.reading === 'scare') ? R.fortune.badScareSaleDrama : 0;
      let risk = item.dramaRisk + extra4x + badScare + (fxOf(s).saleExtraDrama || 0);
      if (zb === 'rahu') risk += 4;
      if (zb === 'ketu') risk = Math.max(0, risk - 5);
      return risk;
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
        let refuseDrama = R.refuse.drama + (fxOf(s).refuseExtraDrama || 0) + (s.equippedTool === 'candleBowl' && !v.candleRuined ? 2 : 0);
        if (v.zodiacBuff === 'ketu') refuseDrama = Math.max(0, refuseDrama - 5);
        apply(s, { rep: R.refuse.rep, drama: refuseDrama }, v.deltas);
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
      if (s.event === 'payday_rush' && data.genericNews && data.genericNews.eventPaydayRush) found.push({ key: 'eventPaydayRush' });
      if (s.event === 'full_moon_love' && data.genericNews && data.genericNews.eventFullMoonLove) found.push({ key: 'eventFullMoonLove' });
      if (s.event === 'temple_fair' && data.genericNews && data.genericNews.eventTempleFair) found.push({ key: 'eventTempleFair' });
      if (s.equippedTool === 'siamsee' && data.genericNews && data.genericNews.toolSiamsee) found.push({ key: 'toolSiamsee' });
      if (s.equippedTool === 'palmistry' && data.genericNews && data.genericNews.toolPalmistry) found.push({ key: 'toolPalmistry' });
      if (s.equippedTool === 'candleBowl' && data.genericNews && data.genericNews.toolCandleBowl) found.push({ key: 'toolCandleBowl' });
      if (s.equippedTool === 'zodiacWheel' && data.genericNews && data.genericNews.toolZodiacWheel) found.push({ key: 'toolZodiacWheel' });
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
      if (!s.endless && feed.length < room && Array.isArray(data.preShowHypeFeed)) {
        const hype = data.preShowHypeFeed.map((p, i) => ({ p, key: 'tvHype' + (i + 1) }))
          .filter((x) => s.day >= x.p.minDay && s.day <= x.p.maxDay && data.genericNews && data.genericNews[x.key]);
        if (hype.length) {
          const h = hype[s.day % hype.length];
          feed.push({ key: h.key, generic: true, handle: h.p.handle });
        }
      }
      if (s.buff && s.buff.wholesalerLot && feed.length < room && data.genericNews && data.genericNews.wholesalerLot) {
        feed.push({ key: 'wholesalerLot', generic: true });
      }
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

    function finalizeDay(s) {
      s.phase = 'dayEnd';
      // v1.6: a TV invite waits at day end; on the last day the ending is settled after the show.
      const inv = tvInviteFor(s);
      if (inv && !(s.tv && s.tv.day === s.day)) s.tv = tvOpen(s, inv);
      if (!(s.tv && s.tv.day === s.day && s.tv.status !== 'done')) settleEnding(s);
    }

    function settleEnding(s) {
      if (!s.endless && s.day >= C.maxDays && !s.ending) s.ending = day10Ending(s);
    }

    // ---------- v1.6 Mystic Arena live TV (state lives in optional s.tv / s.tvLog; phase stays dayEnd) ----------
    const TVC = () => data.tvConfig || {};
    const tvStageCfg = (id) => ((TVC().stages || {})[id]) || { rivalPts: 4, fee: 500, winBonus: 500, fameWin: 3, fameLose: 1, buzzWin: 1, buzzLose: 0 };

    /** Which invite (data.tvInvites.stages entry) waits tonight, or null. */
    function tvInviteFor(s) {
      const inv = data.tvInvites && Array.isArray(data.tvInvites.stages) ? data.tvInvites.stages : null;
      if (!inv || !data.duelRounds || !data.aiRivals) return null;
      if (s.endless) {
        return inv.find((st) => st.recurringEvery && s.day >= st.day && (s.day - st.day) % st.recurringEvery === 0) || null;
      }
      return inv.find((st) => !st.recurringEvery && st.day === s.day) || null;
    }

    function tvRivalFor(s, tv) {
      const rivals = data.aiRivals || [];
      return rivals.find((r) => r.id === (tv || s.tv || {}).rivalId) || null;
    }

    function tvOpen(s, inv) {
      const k = inv.recurringEvery ? Math.floor((s.day - inv.day) / inv.recurringEvery) : 0;
      let mode = inv.type === 'interview' ? 'interview' : 'duel';
      if (inv.recurringEvery) mode = k % 2 === 0 ? 'duel' : 'interview';
      const rivals = data.aiRivals || [];
      const rival = inv.recurringEvery ? rivals[k % rivals.length] : rivals.find((r) => r.stageId === inv.id);
      const tv = {
        id: inv.id, day: s.day, status: 'offer', mode,
        step: 0, total: mode === 'duel' ? (inv.roundsCount || 3) : (inv.questionsCount || 3),
        scoreUs: 0, scoreRival: 0, rating: 50, tool: null, style: null,
        rivalId: rival ? rival.id : null, rounds: [], answers: [],
        acc: { money: 0, rep: 0, drama: 0, sale: 0 }, result: null
      };
      if (inv.recurringEvery) tv.level = Math.min(2, Math.floor(k / 2));
      return tv;
    }

    const tvLive = (s) => (s && s.tv && s.tv.status !== 'done' ? s.tv : null);

    function tvAccept(s) {
      const tv = tvLive(s);
      if (!tv || tv.status !== 'offer') throw new Error('No TV invite');
      tv.status = tv.mode === 'duel' ? 'pick' : 'ask';
      return tv;
    }

    /** Decline, or leave a show unfinished: no rewards, a news post, and the day-15 ending settles. */
    function tvSkip(s) {
      const tv = tvLive(s);
      if (!tv) throw new Error('No TV show');
      tv.status = 'done';
      tv.result = 'skip';
      s.tvLog = s.tvLog || {};
      s.tvLog[tv.id] = 'skip';
      tvPost(s, 'tvSkip');
      settleEnding(s);
      return tv;
    }

    function tvPost(s, key) {
      if (!key || !(data.genericNews && data.genericNews[key])) return;
      const alerts = (s.news || []).filter((n) => n.alert);
      const rest = (s.news || []).filter((n) => !n.alert);
      s.news = alerts.concat([{ key, generic: true }], rest).slice(0, C.feedSize);
    }

    function tvRoundData(s) {
      const tv = s.tv;
      const list = (data.duelRounds || {})[tv.id] || [];
      return list[tv.step] || null;
    }

    /** The four ritual tools; owned = bought at the table, otherwise a free studio loan. */
    function tvTools(s) {
      const owned = s.ownedTools || [];
      return RITUAL_TOOL_IDS.map((id) => ({ id, owned: owned.indexOf(id) !== -1 }));
    }

    function tvChooseTool(s, id) {
      const tv = tvLive(s);
      if (!tv || tv.status !== 'pick' || RITUAL_TOOL_IDS.indexOf(id) === -1) return false;
      tv.tool = id;
      return true;
    }
    function tvChooseStyle(s, id) {
      const tv = tvLive(s);
      if (!tv || tv.status !== 'pick' || TV_STYLES.indexOf(id) === -1) return false;
      tv.style = id;
      return true;
    }

    /** "ฟันธง!": score the round (pure numbers, no rng) and show the reveal. */
    function tvDeclare(s) {
      const tv = tvLive(s);
      if (!tv || tv.status !== 'pick' || !tv.tool || !tv.style) return null;
      const rd = tvRoundData(s);
      const rival = tvRivalFor(s);
      const T = TVC(), cfg = tvStageCfg(tv.id);
      const hitBest = !!rd && tv.tool === rd.bestTool;
      const counter = !!rival && tv.tool === rival.weakToTool;
      const tp = T.toolPts || { match: 3, both: 4, other: 1, owned: 1 };
      const owned = (s.ownedTools || []).indexOf(tv.tool) !== -1;
      const us = (hitBest && counter ? tp.both : (hitBest || counter ? tp.match : tp.other)) + (owned ? tp.owned : 0) + ((T.stylePts || {})[tv.style] || 0);
      const rivalPts = Math.max(0, cfg.rivalPts + (tv.level || 0) - (counter ? 1 : 0));
      const win = us >= rivalPts;
      tv.scoreUs += us;
      tv.scoreRival += rivalPts;
      const st = (T.style || {})[tv.style] || {};
      tv.rating = clamp(tv.rating + (counter ? (T.counterRating || 0) : 0) + (win ? (T.roundWinRating || 0) : (T.roundLoseRating || 0)) + (st.rating || 0), 0, 100);
      tv.acc.money += st.money || 0;
      tv.acc.rep += st.rep || 0;
      tv.acc.drama += st.drama || 0;
      tv.acc.sale += st.sale || 0;
      const rec = { us, rival: rivalPts, tool: tv.tool, style: tv.style, counter, hit: hitBest, owned, win };
      tv.rounds.push(rec);
      tv.status = 'reveal';
      return rec;
    }

    /** Interview: pick one of calm / sell / clapback for the live question. */
    function tvAnswer(s, choice) {
      const tv = tvLive(s);
      if (!tv || tv.status !== 'ask' || TV_ANSWERS.indexOf(choice) === -1) return null;
      const T = TVC(), a = (T.answer || {})[choice] || {};
      tv.answers.push(choice);
      tv.rating = clamp(tv.rating + (a.rating || 0), 0, 100);
      tv.acc.money += a.money || 0;
      tv.acc.rep += a.rep || 0;
      tv.acc.drama += a.drama || 0;
      tv.acc.sale += a.sale || 0;
      tv.status = 'reveal';
      return choice;
    }

    /** After a reveal: the next round/question, or the summary once the show is over. */
    function tvNext(s) {
      const tv = tvLive(s);
      if (!tv || tv.status !== 'reveal') return null;
      tv.step += 1;
      tv.tool = null;
      tv.style = null;
      if (tv.step >= tv.total) {
        tv.status = 'summary';
        if (tv.mode === 'duel') tv.result = tv.scoreUs >= tv.scoreRival ? 'win' : 'lose';
        else {
          const n = { calm: 0, sell: 0, clapback: 0 };
          tv.answers.forEach((a) => { n[a] += 1; });
          let best = tv.answers[tv.answers.length - 1] || 'calm';
          TV_ANSWERS.forEach((a) => { if (n[a] > n[best]) best = a; });
          tv.result = best;
        }
      } else {
        tv.status = tv.mode === 'duel' ? 'pick' : 'ask';
      }
      return tv;
    }

    /** Numbers the finished show pays out (shown on the summary, applied by tvFinish). */
    function tvRewards(s) {
      const tv = s && s.tv;
      if (!tv || (tv.status !== 'summary' && tv.status !== 'done') || !tv.result) return null;
      const T = TVC(), cfg = tvStageCfg(tv.id);
      let money = tv.acc.money, rep = tv.acc.rep, drama = tv.acc.drama, fee = 0, bonus = 0, buzz = 0;
      if (tv.mode === 'duel') {
        const win = tv.result === 'win';
        fee = cfg.fee; bonus = win ? cfg.winBonus : 0;
        rep += win ? cfg.fameWin : cfg.fameLose;
        buzz = win ? cfg.buzzWin : cfg.buzzLose;
      } else {
        const iv = T.interview || { fee: 800, ratingBonusPer: 10 };
        fee = iv.fee;
        bonus = Math.max(0, tv.rating - 50) * (iv.ratingBonusPer || 0);
        buzz = 0;
      }
      money += fee + bonus;
      const sale = clamp(tv.acc.sale, 0, T.saleBuffMax || 12);
      const posts = { tv_debut: ['DebutWin', 'DebutLose'], tv_duel: ['DuelWin', 'DuelLose'], tv_final: ['FinalChampion', 'FinalLose'] };
      let post = null;
      if (tv.mode === 'duel') {
        const pair = posts[tv.id];
        post = pair ? 'tvPost' + pair[tv.result === 'win' ? 0 : 1] : null;
      } else {
        post = 'tvPostInterview' + tv.result[0].toUpperCase() + tv.result.slice(1);
      }
      return { result: tv.result, mode: tv.mode, fee, bonus, money, rep, drama, buzz, sale, rating: tv.rating, post };
    }

    /** Take the rewards, record the TV honors in meta, post the headline, and (day 15) settle the ending. */
    function tvFinish(s, meta) {
      const tv = tvLive(s);
      if (!tv || tv.status !== 'summary') throw new Error('TV show not finished');
      const r = tvRewards(s);
      const before = meta ? { mic: isOracleItemUnlocked('tv_mic', meta), trophy: isOracleItemUnlocked('tv_trophy', meta) } : null;
      s.money += r.money;
      s.rep = clamp(s.rep + r.rep, 0, 100);
      s.drama = clamp(s.drama + r.drama, 0, 99);
      if (r.buzz > 0 || r.sale > 0) s.pending.push({ type: 'tvBuzz', customers: r.buzz, sale: r.sale });
      s.tvLog = s.tvLog || {};
      s.tvLog[tv.id] = r.result;
      tv.status = 'done';
      tv.summary = r;
      tvPost(s, r.post);
      const unlocked = [];
      if (meta) {
        recordTvMeta(meta, tv);
        if (!before.mic && isOracleItemUnlocked('tv_mic', meta)) unlocked.push('tv_mic');
        if (!before.trophy && isOracleItemUnlocked('tv_trophy', meta)) unlocked.push('tv_trophy');
      }
      settleEnding(s);
      return { rewards: r, unlocked };
    }

    /** meta.codex.tv: appearances, duel wins, interviews, debut/champion flags (optional; old metas lack it). */
    function recordTvMeta(meta, tv) {
      if (!meta || typeof meta !== 'object' || !tv) return null;
      const cx = isObj(meta.codex) ? meta.codex : {};
      meta.codex = cx;
      const t = isObj(cx.tv) ? cx.tv : {};
      cx.tv = t;
      t.appearances = Math.min(99999, (t.appearances || 0) + 1);
      t.wins = t.wins || 0;
      t.interviews = t.interviews || 0;
      t.debut = !!t.debut;
      t.champion = !!t.champion;
      if (tv.mode === 'duel' && tv.result === 'win') t.wins = Math.min(99999, t.wins + 1);
      if (tv.mode === 'interview') t.interviews = Math.min(99999, t.interviews + 1);
      if (tv.id === 'tv_debut') t.debut = true;
      if (tv.id === 'tv_final' && tv.result === 'win') t.champion = true;
      return t;
    }

    /** Tone of tonight's news desk: high Expose Risk first, then who won the final. */
    function tvTone(s) {
      if (s.drama >= (C.highDrama || 50)) return 'highRisk';
      if (s.tvLog && s.tvLog.tv_final === 'win') return 'champion';
      return 'runnerUp';
    }

    /** One bundle for the UI: everything it needs to draw the current screen. */
    function tvView(s) {
      const tv = s && s.tv;
      if (!tv) return null;
      const inv = (data.tvInvites.stages || []).find((x) => x.id === tv.id) || null;
      const view = { tv, invite: inv, rival: tvRivalFor(s), tone: tvTone(s), tools: tvTools(s), last: tv.rounds[tv.rounds.length - 1] || null };
      if (tv.mode === 'duel') view.round = tvRoundData(s);
      else view.question = ((data.newsInterviewDay15 || {}).questions || [])[tv.step] || null;
      if (tv.status === 'summary' || tv.status === 'done') view.rewards = tv.summary || tvRewards(s);
      return view;
    }

    function day10Ending(s) {
      const E = C.endings;
      if (s.tier >= E.trueGuru.minTier && s.rep >= E.trueGuru.minRep && s.drama <= E.trueGuru.maxDrama) return 'trueGuru';
      if (s.money >= E.richScammer.minMoney) return 'richScammer';
      return 'normal';
    }

    function acknowledgeDayEnd(s) {
      if (s.phase !== 'dayEnd') throw new Error('Not in dayEnd phase');
      if (tvLive(s)) tvSkip(s); // an unanswered invite just passes
      s.phase = s.ending ? 'ended' : 'prep';
      if (!s.ending) {
        rollNextEvent(s);
        rollWholesalerOffer(s);
      }
    }

    /** Pick tomorrow's event (shown in prep), avoiding the last 3 events when possible. */
    function rollNextEvent(s) {
      const list = data.events || [];
      if (!list.length) { s.nextEvent = null; return null; }
      const nextDay = s.day + 1;
      const chance = C.eventChance !== undefined ? C.eventChance : 0.65;
      if (nextDay < 2 || rng() >= chance) { s.nextEvent = null; return null; }
      const eligible = list.filter((ev) => (ev.minDay || 2) <= nextDay);
      const recent = (s.recentEvents || []).slice(-3);
      if (s.lastEvent && recent.indexOf(s.lastEvent) === -1) recent.push(s.lastEvent);
      if (s.event && recent.indexOf(s.event) === -1) recent.push(s.event);
      let pool = eligible.filter((ev) => recent.indexOf(ev.id) === -1);
      if (!pool.length) pool = eligible.filter((ev) => ev.id !== s.lastEvent && ev.id !== s.event);
      const chosen = pool.length ? pick(pool) : pick(eligible.length ? eligible : list);
      s.nextEvent = chosen.id;
      return chosen;
    }

    /** Daily summary of gains/losses for the day-end sheet (tolerant of older saves). */
    function daySummary(s, oracleEquipped) {
      const log = s.dayLog || [];
      const earned = log.reduce((a, e) => a + Math.max(0, (e.deltas && e.deltas.money) || 0), 0);
      const rent = s.lastRent || 0;
      const start = s.dayStartStats;
      const out = {
        earned,
        rent,
        rentDiscount: s.lastRentDiscount || 0,
        netMoney: start ? (s.money - start.money) : (earned - rent),
        repDelta: start ? (s.rep - start.rep) : log.reduce((a, e) => a + ((e.deltas && e.deltas.rep) || 0), 0),
        dramaDelta: start ? (s.drama - start.drama) : log.reduce((a, e) => a + ((e.deltas && e.deltas.drama) || 0), 0)
      };
      // v5.3: optional netizen post teasing the Oracle's look (display only; not stored in s.news).
      if (oracleEquipped !== undefined) out.banter = oracleBanter(s, oracleEquipped);
      return out;
    }

    /**
     * One netizen post about a non-default piece the Oracle wears, or null.
     * Deterministic per day + look (no rng draw), so re-renders never flicker
     * and simulations/balance stay byte-identical.
     */
    function oracleBanter(s, eq) {
      if (!s || !isObj(eq)) return null;
      const list = ORACLE_SLOTS
        .map((slot) => { const it = ORACLE_ITEMS[eq[slot]]; return it && it.slot === slot ? it : null; })
        .filter((it) => it && it.id !== DEFAULT_ORACLE_EQUIPPED[it.slot] && it.netizenBanter);
      if (!list.length) return null;
      const chance = C.oracleBanterChance !== undefined ? C.oracleBanterChance : 0.5;
      const h = hashStr('banter:' + (s.day || 0) + ':' + list.map((it) => it.id).join(','));
      if ((h % 1000) / 1000 >= chance) return null;
      const it = list[Math.floor(h / 1000) % list.length];
      return { key: 'oracleBanter', itemId: it.id, slot: it.slot, text: it.netizenBanter };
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

    function stockCost(itemId, qty) {
      qty = qty || 1;
      const item = ITEMS[itemId];
      if (!item) return Infinity;
      if (qty === 5) return Math.round(item.cost * 5 * (C.bulk5Discount || 0.85));
      return item.cost * qty;
    }

    function buyStock(s, itemId, qty) {
      qty = qty || 1;
      if (s.phase !== 'prep') return false;
      const item = ITEMS[itemId];
      if (!item || item.minTier > s.tier || item.limited) return false;
      const cost = stockCost(itemId, qty);
      if (s.money < cost) return false;
      s.money -= cost;
      s.stock[itemId] = (s.stock[itemId] || 0) + qty;
      return true;
    }

    /** Roll one daily Sampeng wholesaler lot offer for the prep screen. */
    function rollWholesalerOffer(s) {
      const normalPool = data.items.filter((it) => !it.limited && it.minTier <= s.tier);
      const limitedPool = data.items.filter((it) => it.limited && it.minTier <= s.tier);
      if (!normalPool.length && !limitedPool.length) { s.wholesalerOffer = null; return null; }
      const isLimited = limitedPool.length > 0 && (!normalPool.length || rng() < 0.45);
      if (isLimited) {
        const totalQty = 2 + (rng() < 0.5 ? 1 : 0); // 2-3 pieces
        const picked = shuffle(limitedPool);
        const counts = {};
        for (let i = 0; i < totalQty; i++) {
          const it = picked[i % picked.length];
          counts[it.id] = (counts[it.id] || 0) + 1;
        }
        const items = Object.keys(counts).map((id) => ({ id, qty: counts[id] }));
        const normalCost = items.reduce((a, x) => a + ITEMS[x.id].cost * x.qty, 0);
        s.wholesalerOffer = { type: 'limited', items, cost: normalCost, normalCost, dramaRisk: 0, bought: false };
      } else {
        const totalQty = s.tier >= 3 ? 5 : (4 + (rng() < 0.4 ? 1 : 0)); // 4-5 pieces
        const picked = shuffle(normalPool).slice(0, Math.min(3, normalPool.length));
        const counts = {};
        for (let i = 0; i < totalQty; i++) {
          const it = picked[i % picked.length];
          counts[it.id] = (counts[it.id] || 0) + 1;
        }
        const items = Object.keys(counts).map((id) => ({ id, qty: counts[id] }));
        const normalCost = items.reduce((a, x) => a + ITEMS[x.id].cost * x.qty, 0);
        const cost = Math.max(1, Math.round(normalCost * 0.62)); // ~38% off
        const dramaRisk = 3 + Math.floor(rng() * 3); // +3% to +5%
        s.wholesalerOffer = { type: 'clearance', items, cost, normalCost, dramaRisk, bought: false };
      }
      return s.wholesalerOffer;
    }

    function canBuyWholesaler(s) {
      const wo = s && s.wholesalerOffer;
      return s && s.phase === 'prep' && !!wo && !wo.bought && s.money >= wo.cost;
    }

    function buyWholesaler(s) {
      if (!canBuyWholesaler(s)) return null;
      const wo = s.wholesalerOffer;
      s.money -= wo.cost;
      wo.items.forEach((x) => {
        s.stock[x.id] = (s.stock[x.id] || 0) + x.qty;
      });
      if (wo.dramaRisk) s.drama = clamp(s.drama + wo.dramaRisk, 0, 99);
      wo.bought = true;
      s.pending.push({ type: 'wholesalerLot' });
      return wo;
    }

    /** Record met customers, highest story stage, and limited charms bought into meta.codex. */
    function updateCodex(meta, s, boughtOffer) {
      if (!meta || typeof meta !== 'object') return null;
      const cx = isObj(meta.codex) ? meta.codex : {};
      cx.customersMet = isObj(cx.customersMet) ? cx.customersMet : {};
      cx.highestStage = isObj(cx.highestStage) ? cx.highestStage : {};
      cx.limitedBought = isObj(cx.limitedBought) ? cx.limitedBought : {};
      cx.epithets = isObj(cx.epithets) ? cx.epithets : {};
      meta.codex = cx;
      if (s && s.phase === 'ended') {
        const ep = playstyleEpithet(s);
        if (ep) cx.epithets[ep] = true;
      }
      if (s) {
        if (s.visit && s.visit.customerId) {
          const id = s.visit.customerId;
          cx.customersMet[id] = true;
          cx.highestStage[id] = Math.max(cx.highestStage[id] || 0, s.visit.stage || 1);
        }
        (s.dayLog || []).forEach((e) => {
          if (!e || !e.customerId) return;
          cx.customersMet[e.customerId] = true;
          cx.highestStage[e.customerId] = Math.max(cx.highestStage[e.customerId] || 0, e.stage || 1);
        });
        if (isObj(s.seen)) {
          Object.keys(s.seen).forEach((id) => {
            if (s.seen[id] > 0 && CUST[id]) {
              cx.customersMet[id] = true;
              let st = stageFor(CUST[id], s.seen[id]);
              if (id === 'white_man' && st > 1 && !(s.endless && s.day > C.maxDays)) st = 1;
              cx.highestStage[id] = Math.max(cx.highestStage[id] || 0, st);
            }
          });
        }
      }
      if (boughtOffer && Array.isArray(boughtOffer.items)) {
        boughtOffer.items.forEach((x) => {
          const it = ITEMS[x.id];
          if (it && it.limited && x.qty > 0) {
            cx.limitedBought[x.id] = (cx.limitedBought[x.id] || 0) + x.qty;
          }
        });
      }
      return cx;
    }

    // ---------- v5.3 Oracle Mirror + Client Codex (pure functions over meta; cosmetic only) ----------
    const ORACLE_ITEMS = byId(data.oracleItems || []);
    const LIMITED_ITEMS = data.items.filter((it) => it.limited);
    const oracleItem = (it) => (typeof it === 'string' ? ORACLE_ITEMS[it] : it) || null;
    /** Unlock rule of an item: a nested `unlock` object, or the item's own top-level fields. */
    const unlockOf = (it) => (it && isObj(it.unlock) ? it.unlock : (it || {}));
    const metaCodex = (meta) => (meta && isObj(meta.codex) ? meta.codex : {});

    function ensureOracleMeta(meta) {
      if (!meta || typeof meta !== 'object') return null;
      const o = isObj(meta.oracle) ? meta.oracle : {};
      o.bought = isObj(o.bought) ? o.bought : {};
      const eq = isObj(o.equipped) ? o.equipped : {};
      ORACLE_SLOTS.forEach((slot) => {
        const it = ORACLE_ITEMS[eq[slot]];
        if (!it || it.slot !== slot) eq[slot] = DEFAULT_ORACLE_EQUIPPED[slot];
      });
      o.equipped = eq;
      meta.oracle = o;
      return o;
    }

    function customersMetCount(meta) {
      const m = isObj(metaCodex(meta).customersMet) ? metaCodex(meta).customersMet : {};
      return Object.keys(m).filter((id) => m[id] && CUST[id]).length;
    }
    function limitedOwnedCount(meta) {
      const lb = isObj(metaCodex(meta).limitedBought) ? metaCodex(meta).limitedBought : {};
      return LIMITED_ITEMS.filter((it) => lb[it.id] > 0).length;
    }
    function epithetsOf(meta) {
      return isObj(metaCodex(meta).epithets) ? metaCodex(meta).epithets : {};
    }

    /** Every condition present must hold; `anyOf` needs one of its parts; unknown rules stay locked. */
    function unlockMet(c, meta, id) {
      if (!isObj(c)) return false;
      if (c.free === true) return true;
      let known = false;
      if (Array.isArray(c.anyOf)) { known = true; if (!c.anyOf.some((x) => unlockMet(x, meta, id))) return false; }
      if (c.seal !== undefined) { known = true; if (!(meta && isObj(meta.seals) && meta.seals[c.seal])) return false; }
      if (c.epithet !== undefined) { known = true; if (!epithetsOf(meta)[c.epithet]) return false; }
      if (c.customersMet !== undefined) { known = true; if (customersMetCount(meta) < c.customersMet) return false; }
      if (c.tvDebut) { known = true; const t = metaCodex(meta).tv; if (!(isObj(t) && t.debut)) return false; }
      if (c.tvChampion) { known = true; const t = metaCodex(meta).tv; if (!(isObj(t) && t.champion)) return false; }
      if (c.limitedAll) {
        known = true;
        const need = typeof c.limitedAll === 'number' ? c.limitedAll : LIMITED_ITEMS.length;
        if (!need || limitedOwnedCount(meta) < need) return false;
      }
      if (c.cost !== undefined) {
        known = true;
        const bought = meta && isObj(meta.oracle) && isObj(meta.oracle.bought) ? meta.oracle.bought : {};
        if (!bought[id]) return false;
      }
      return known;
    }

    function isOracleItemUnlocked(item, meta) {
      const it = oracleItem(item);
      return !!it && unlockMet(unlockOf(it), meta, it.id);
    }

    /** Shop price of a buyable look, or null when it is unlocked some other way. */
    function oracleItemCost(item) {
      const c = unlockOf(oracleItem(item));
      return Number.isFinite(c.cost) && c.cost > 0 ? c.cost : null;
    }

    function oracleUnlockedIds(meta) {
      return (data.oracleItems || []).filter((it) => isOracleItemUnlocked(it, meta)).map((it) => it.id);
    }

    function equipOracleItem(meta, itemId) {
      const o = ensureOracleMeta(meta);
      const it = oracleItem(itemId);
      if (!o || !it || ORACLE_SLOTS.indexOf(it.slot) === -1 || !isOracleItemUnlocked(it, meta)) return false;
      o.equipped[it.slot] = it.id;
      return true;
    }

    function canBuyOracleItem(meta, s, itemId) {
      const it = oracleItem(itemId);
      const cost = oracleItemCost(it);
      if (!it || cost === null || !s || s.phase !== 'prep' || !Number.isFinite(s.money) || s.money < cost) return false;
      const bought = meta && isObj(meta.oracle) && isObj(meta.oracle.bought) ? meta.oracle.bought : {};
      return !bought[it.id];
    }

    /** Spend shop cash in Prep on a look; it stays unlocked across runs and is worn at once. */
    function buyOracleItem(meta, s, itemId) {
      if (!meta || typeof meta !== 'object' || !canBuyOracleItem(meta, s, itemId)) return false;
      const it = oracleItem(itemId);
      const o = ensureOracleMeta(meta);
      s.money -= oracleItemCost(it);
      o.bought[it.id] = true;
      o.equipped[it.slot] = it.id;
      return true;
    }

    function codexProgress(meta) {
      const ep = epithetsOf(meta);
      const seals = meta && isObj(meta.seals) ? meta.seals : {};
      const out = {
        customersMet: customersMetCount(meta), customersTotal: data.customers.length,
        epithets: Object.keys(data.epithets || {}).filter((k) => ep[k]).length, epithetsTotal: Object.keys(data.epithets || {}).length,
        seals: ENDINGS.filter((k) => seals[k]).length, sealsTotal: ENDINGS.length,
        limited: limitedOwnedCount(meta), limitedTotal: LIMITED_ITEMS.length
      };
      const got = out.customersMet + out.epithets + out.seals + out.limited;
      const total = out.customersTotal + out.epithetsTotal + out.sealsTotal + out.limitedTotal;
      out.percent = total ? Math.floor((got * 100) / total) : 0;
      return out;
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

    function openNextDay(s, meta) {
      if (s.phase !== 'prep') throw new Error('Not in prep phase');
      startDay(s, meta);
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
      beginVisit(s);
      return true;
    }

    function continueEndless(s) {
      if (s.phase !== 'ended' || DAY10_ENDINGS.indexOf(s.ending) === -1) return false;
      s.endless = true;
      s.ending = null;
      s.phase = 'prep';
      rollNextEvent(s);
      rollWholesalerOffer(s);
      return true;
    }

    return {
      data, items: ITEMS, customers: CUST, tiers: TIERS,
      newGame, startDay, current, flipCard, findClue, chooseReading,
      tools: TOOLS, buyTool, equipTool, shakeSiamsee, reshakeSiamsee, readPalmLine, usePalmistry, dripCandle, spinZodiac, respinZodiac,
      playstyleEpithet,
      boosts: BOOSTS, boostCost, canBuyBoost, buyBoost,
      events: EVENTS, eventData, nextEventData, rollNextEvent, daySummary,
      openDrawer, chanceFor, saleDramaRisk, bribeCost, canPayBribe, sellable, closeDeal, skipSale, payBribe, declineBribe,
      next, acknowledgeDayEnd, stockCost, buyStock, rollWholesalerOffer, canBuyWholesaler, buyWholesaler, updateCodex,
      oracleItems: ORACLE_ITEMS, ensureOracleMeta, isOracleItemUnlocked, oracleItemCost, oracleUnlockedIds,
      equipOracleItem, canBuyOracleItem, buyOracleItem, codexProgress, oracleBanter,
      upgradeStatus, upgrade, openNextDay,
      tvInviteFor, tvView, tvAccept, tvSkip, tvChooseTool, tvChooseStyle, tvDeclare, tvAnswer, tvNext, tvRewards, tvFinish, tvTools, tvTone, recordTvMeta,
      continueEndless, day10Ending, tierData, visitClues, visitIntro, visitStage, seatTutorialCustomer, isSecretUnlocked,
      isCompatible: (s) => isCompatibleSave(s, data),
      isValidMeta: (m) => isValidMeta(m, data),
      signSave: (s) => signSavePayload('save', s),
      signMeta: (m) => signSavePayload('meta', m),
      verifyStored: (kind, obj, sig, opts) => verifyStoredRecord(kind, obj, sig, data, opts),
      exportSaveCode: (s, m) => exportSaveCode(s, m, data),
      importSaveCode: (code) => importSaveCode(code, data),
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
    createEngine, acceptChance, customerTags, stageFor, stageData, fortuneChanceBonus, readingChanceBonus, isCompatibleSave, isValidMeta,
    canonicalJSON, signSavePayload, verifySavePayload, verifyStoredRecord, exportSaveCode, importSaveCode, playstyleEpithet,
    seededRng, FORTUNES, ZODIAC_BUFFS, DAY10_ENDINGS, ENDINGS, SAVE_VERSION, ORACLE_SLOTS, RITUAL_TOOL_IDS, DEFAULT_ORACLE_EQUIPPED, TV_STAGES, TV_STYLES, TV_ANSWERS
  };
});
