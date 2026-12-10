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
        if (s.equippedTool === 'siamsee') {
          eng.shakeSiamsee(s);
          eng.visitClues(s).forEach((c) => eng.findClue(s, c.id));
          if (strategy.reshake && strategy.reshake(s, eng, rng)) {
            eng.reshakeSiamsee(s);
            if (s.phase !== 'consult') break;
          }
        } else {
          if (s.equippedTool === 'palmistry') eng.usePalmistry(s);
          [0, 1, 2].forEach((i) => eng.flipCard(s, i));
          eng.visitClues(s).forEach((c) => eng.findClue(s, c.id));
        }
        eng.chooseReading(s, strategy.reading(s, eng, rng));
        break;
      }
      case 'pitch': {
        const wants = eng.sellable(s).length && (strategy.pitch || defaultPitch)(s, eng, rng);
        if (wants) eng.openDrawer(s); else eng.skipSale(s);
        break;
      }
      case 'upsell': {
        const opts = eng.sellable(s);
        const deal = opts.length ? (strategy.deal || defaultDeal)(s, eng, opts) : null;
        if (!deal) eng.skipSale(s); else eng.closeDeal(s, deal.id, deal.mult);
        break;
      }
      case 'outcome': eng.next(s); break;
      case 'bribe': if (eng.canPayBribe(s)) eng.payBribe(s); else eng.declineBribe(s); break;
      case 'dayEnd': eng.acknowledgeDayEnd(s); break;
      case 'prep': (strategy.prep || defaultPrep)(s, eng, data, null, seed); eng.openNextDay(s); break;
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
function defaultPitch() { return true; }

function buyWholesalerIf(s, eng, opts) {
  const wo = s.wholesalerOffer;
  if (!wo || !eng.canBuyWholesaler(s)) return false;
  if (opts.reserve && s.money - wo.cost <= opts.reserve) return false;
  if (wo.type === 'clearance' && opts.maxDrama !== undefined && s.drama >= opts.maxDrama) return false;
  if (wo.type === 'clearance' && opts.skipClearance) return false;
  return !!eng.buyWholesaler(s);
}

function buyToolIf(s, eng, data, toolId, reserve) {
  if (!toolId || !data.tableTools) return false;
  const tool = data.tableTools.find((t) => t.id === toolId);
  if (!tool || s.tier < tool.minTier) return false;
  const owned = Array.isArray(s.ownedTools) && s.ownedTools.indexOf(toolId) !== -1;
  if (owned) {
    if (s.equippedTool !== toolId) eng.equipTool(s, toolId);
    return false;
  }
  if (reserve ? s.money - tool.cost <= reserve : s.money < tool.cost) return false;
  return !!eng.buyTool(s, toolId);
}

function defaultPrep(s, eng, data, opts, seed) {
  opts = opts || {};
  while (eng.upgrade(s)) { /* upgrade greedily */ }
  const reserve = eng.tierData(s).rent * 2;
  const toolId = typeof opts.tool === 'function' ? opts.tool(seed) : opts.tool;
  if (toolId) buyToolIf(s, eng, data, toolId, reserve);
  buyWholesalerIf(s, eng, { reserve, maxDrama: opts.maxDrama !== undefined ? opts.maxDrama : 45, skipClearance: !!opts.skipClearance });
  data.items.filter((i) => !i.limited && i.minTier <= s.tier).forEach((i) => {
    const bulkCost = eng.stockCost(i.id, 5);
    if ((s.stock[i.id] || 0) < 2 && s.money - bulkCost > reserve) {
      eng.buyStock(s, i.id, 5);
    }
    while ((s.stock[i.id] || 0) < 3 && s.money - i.cost > reserve && eng.buyStock(s, i.id)) { /* restock */ }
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
  // "Always honest": tells the truth, only pitches (at merit price) to true believers.
  honest: {
    reading: () => 'truth',
    pitch: (s, eng) => eng.tagsOf(s).has('believer'),
    deal: (s, eng, o) => ({ id: byPrice(o), mult: 1 }),
    prep: (s, eng, data, opts, seed) => defaultPrep(s, eng, data, { skipClearance: true, tool: 'palmistry' }, seed)
  },
  // Scares everyone, pitches everything at the rip-off price.
  reckless: {
    reading: () => 'scare',
    reshake: (s) => s.visit.fortune !== 'bad',
    deal: (s, eng, o) => ({ id: byPrice(o), mult: 4 }),
    prep: (s, eng, data, opts, seed) => defaultPrep(s, eng, data, { maxDrama: 100, tool: 'siamsee' }, seed)
  },
  mixed: {
    reading: (s, eng, rng) => ['truth', 'flatter', 'scare'][Math.floor(rng() * 3)],
    reshake: (s) => s.drama < 50 && s.visit.fortune === 'neutral',
    pitch: (s, eng, rng) => s.drama < 60 && rng() < 0.6, // glances at the incense
    deal: (s, eng, o) => ({ id: o[0].id, mult: 2 }),
    prep: (s, eng, data, opts, seed) => defaultPrep(s, eng, data, { tool: (sd) => (sd % 2 === 0 ? 'siamsee' : 'palmistry') }, seed)
  },
  // "Careful hustler": scares rich/gullible marks while drama is low, never pitches to spies.
  tycoon: {
    reading: (s, eng) => {
      const t = eng.tagsOf(s);
      if (t.has('spy')) return 'truth';
      return s.drama < 40 && (t.has('rich') || t.has('gullible')) ? 'scare' : 'truth';
    },
    reshake: (s, eng) => {
      const t = eng.tagsOf(s);
      return !t.has('spy') && s.drama < 40 && (t.has('rich') || t.has('gullible')) && s.visit.fortune !== 'bad';
    },
    pitch: (s, eng) => !eng.tagsOf(s).has('spy'),
    deal: evDeal(60),
    prep: (s, eng, data, opts, seed) => defaultPrep(s, eng, data, { maxDrama: 40, tool: 'siamsee' }, seed)
  },
  // "Gouger": scares everyone, rips off at 4x while the incense looks safe, overspends on stock.
  gouger: {
    reading: () => 'scare',
    reshake: (s) => s.visit.fortune !== 'bad',
    pitch: (s) => s.drama < 40,
    deal: (s, eng, o) => ({ id: byPrice(o), mult: 4 }),
    prep: (s, eng, data) => {
      while (eng.upgrade(s)) { /* upgrade greedily */ }
      buyToolIf(s, eng, data, 'siamsee', 0);
      buyWholesalerIf(s, eng, { reserve: 0, maxDrama: 100 });
      data.items.filter((i) => !i.limited && i.minTier <= s.tier).sort((a, b) => b.cost - a.cost).forEach((i) => {
        if ((s.stock[i.id] || 0) < 3 && s.money >= eng.stockCost(i.id, 5)) {
          eng.buyStock(s, i.id, 5);
        }
        while ((s.stock[i.id] || 0) < 3 && s.money >= i.cost && eng.buyStock(s, i.id)) { /* restock */ }
      });
    }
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
