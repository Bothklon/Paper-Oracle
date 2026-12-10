#!/usr/bin/env node
/*
 * Browser QA pass (needs Playwright + Chromium installed).
 * Usage: node tools/qa-browser.js [--out <screenshot dir>]
 *
 * For phone (390x844), short phone / in-app browser (390x660) and desktop (1280x800), in TH and EN:
 *   - plays a full game with a mixed bot through the real UI
 *   - after every step scans the screen text for undefined / NaN / null / {template} leaks
 *   - checks horizontal overflow, overlays fitting the stage, and buttons smaller than 44px
 *   - checks table buttons never overlap or fall off the cloth, and clue tags never hide under the bubble
 *   - hammers buttons (rapid taps) to catch state-lock freezes
 *   - forces all five endings and the help sheet and scans them too
 * Exits 1 if any problem is found.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const data = require('../data/game_data.json');
const os = require('os');

let chromium;
try { ({ chromium } = require('playwright')); } catch (e) {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

const ROOT = path.join(__dirname, '..');
const FAST = process.argv.includes('--fast');
const outArg = process.argv.indexOf('--out');
const OUT = outArg > -1 ? path.resolve(process.argv[outArg + 1]) : fs.mkdtempSync(path.join(os.tmpdir(), 'karma-qa-'));
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const FILE_CACHE = new Map();
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html');
      const p = path.join(ROOT, urlPath);
      if (!p.startsWith(ROOT)) { res.writeHead(404); res.end(); return; }
      let entry = FILE_CACHE.get(p);
      if (entry === undefined) {
        entry = fs.existsSync(p) && fs.statSync(p).isFile()
          ? { type: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }
          : null;
        FILE_CACHE.set(p, entry);
      }
      if (!entry) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': entry.type, 'Cache-Control': 'no-cache' });
      res.end(entry.body);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

const problems = [];
const report = (where, msg) => { const line = where + ': ' + msg; if (!problems.includes(line)) problems.push(line); };

/** In-page audit of the current screen. */
async function audit(page, where) {
  // let entrance animations (sheet slide-in) finish before measuring
  if (await page.$('#overlay:not([hidden])')) {
    await page.waitForFunction(() => {
      const w = document.querySelector('#overlay:not([hidden]) .sheet-wrap');
      return !w || w.getAnimations().every((x) => x.playState !== 'running');
    }, null, { timeout: 2000 }).catch(() => {});
  }
  const r = await page.evaluate(() => {
    const app = document.getElementById('app');
    const a = app.getBoundingClientRect();
    const text = app.innerText;
    const leaks = (text.match(/\bundefined\b|\bNaN\b|\bnull\b|\{[a-zA-Z]+\}|\[object Object\]/g) || []);
    const overflowX = document.documentElement.scrollWidth > window.innerWidth + 1;
    const small = [];
    app.querySelectorAll('button').forEach((b) => {
      const rc = b.getBoundingClientRect();
      if (!rc.width || getComputedStyle(b).visibility === 'hidden') return;
      if (b.closest('#overlay[hidden]')) return;
      if (rc.width < 43.5 || rc.height < 43.5) small.push((b.dataset.act || b.className) + ' ' + Math.round(rc.width) + 'x' + Math.round(rc.height));
    });
    let sheetOut = false;
    const sw = document.querySelector('#overlay:not([hidden]) .sheet-wrap');
    if (sw) { const s = sw.getBoundingClientRect(); if (s.left < a.left - 1 || s.right > a.right + 1 || s.top < a.top - 1 || s.bottom > a.bottom + 1) sheetOut = document.getElementById('overlay').dataset.key + ' sheet ' + [s.left, s.top, s.right, s.bottom].map(Math.round) + ' stage ' + [a.left, a.top, a.right, a.bottom].map(Math.round) + ' anims ' + sw.getAnimations().length; }
    // table controls: inside the table, not overlapping each other
    const table = document.getElementById('table').getBoundingClientRect();
    const ctrls = [...document.querySelectorAll('#table .btn, #table .charm, #table .card')].map((b) => ({ n: b.dataset.act + (b.dataset.id || b.dataset.m || b.dataset.type || b.dataset.i || ''), r: b.getBoundingClientRect() })).filter((x) => x.r.width);
    const clash = [];
    ctrls.forEach((a, i) => {
      if (a.r.bottom > table.bottom + 1 || a.r.top < table.top - 1) clash.push(a.n + ' off the table');
      ctrls.slice(i + 1).forEach((b) => {
        const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (ox > 2 && oy > 2) clash.push(a.n + ' overlaps ' + b.n);
      });
    });
    const tray = document.querySelector('#table .tray-row');
    const drawer = document.querySelector('#table .drawer');
    if (tray && drawer) {
      const m = document.querySelector('#table .mood').getBoundingClientRect(), d = drawer.getBoundingClientRect();
      const pr = document.querySelector('#table .prices').getBoundingClientRect();
      if (m.top < d.bottom - 2 || m.bottom > pr.top + 2) clash.push('mood text overlaps drawer/prices');
    }
    const bub = document.querySelector('#bubble:not([hidden]) .inner');
    if (bub) {
      const br = bub.getBoundingClientRect();
      document.querySelectorAll('.tagchip').forEach((c) => {
        const r = c.getBoundingClientRect();
        const ox = Math.min(r.right, br.right) - Math.max(r.left, br.left), oy = Math.min(r.bottom, br.bottom) - Math.max(r.top, br.top);
        if (ox > 6 && oy > 6) clash.push('tag chip "' + c.textContent.slice(0, 20) + '" under the bubble');
      });
    }
    return { leaks, overflowX, small, sheetOut, clash };
  });
  r.clash.forEach((c) => report(where.split(' ')[0], c));
  if (r.leaks.length) report(where, 'text leak ' + JSON.stringify(r.leaks));
  if (r.overflowX) report(where, 'horizontal overflow');
  if (r.sheetOut) report(where, 'overlay sheet clipped outside stage: ' + r.sheetOut);
  r.small.forEach((s) => report(where.split(' ')[0], 'small touch target ' + s));
}

const PICK = ['[data-act=bribe-yes]:not([disabled])', '[data-act=bribe-no]', '[data-act=dayok]', '[data-act=upgrade]:not([disabled])', '[data-act=openday]', '[data-act=next]', '[data-act=flip]:not(.flipped)', '[data-act=clue]', 'READ', 'PITCH', 'DEAL'];

async function playThrough(page, where, seed) {
  let n = 0, shots = new Set();
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let step = 0; step < 900; step++) {
    const phase = await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('karmaClinic.save') || 'null');
      return s ? s.phase : 'none';
    });
    if (phase === 'ended') break;
    let clicked = false;
    for (const sel of PICK) {
      if (sel === 'READ') {
        if (await page.$('[data-act=read]')) {
          const types = ['truth', 'flatter', 'scare'];
          await page.click('[data-act=read][data-type=' + types[Math.floor(rnd() * 3)] + ']'); clicked = true;
        }
      } else if (sel === 'PITCH') {
        if (await page.$('[data-act=endvisit]')) {
          const can = await page.$('[data-act=pitch]:not([disabled])');
          await page.click(can && rnd() < 0.7 ? '[data-act=pitch]' : '[data-act=endvisit]');
          clicked = true;
        }
      } else if (sel === 'DEAL') {
        if (await page.$('[data-act=letgo]')) {
          const charm = await page.$('[data-act=pick]');
          if (charm && rnd() < 0.75) {
            await charm.click();
            await page.click('[data-act=price][data-m="' + [1, 2, 4][Math.floor(rnd() * 3)] + '"]');
            await page.click('[data-act=deal]');
          } else await page.click('[data-act=letgo]');
          clicked = true;
        }
      } else if (await page.$(sel)) {
        if (sel.includes('clue') && rnd() < 0.3) continue;
        try {
          await page.click(sel, { force: sel.includes('clue'), timeout: 4000 });
        } catch (e) {
          const shot = path.join(OUT, where.replace(/\W+/g, '_') + '_stuck_' + step + '.png');
          await page.screenshot({ path: shot });
          const info = await page.evaluate((sl) => {
            const el = document.querySelector(sl);
            if (!el) return { gone: true };
            const r = el.getBoundingClientRect();
            const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return { anim: el.getAnimations({ subtree: false }).map((a) => a.animationName || a.constructor.name), parentAnims: el.closest('#table,#overlay').getAnimations({ subtree: true }).map((a) => (a.animationName || '') + ':' + a.playState + ':' + (a.effect && a.effect.target && a.effect.target.className && a.effect.target.className.baseVal === undefined ? a.effect.target.className : '')), covering: top ? top.className + '' : null };
          }, sel);
          report(where, 'could not tap ' + sel + ' in phase ' + phase + ' ' + JSON.stringify(info) + ' (' + shot + ')');
          await page.$eval(sel, (el) => el.click()).catch(() => {});
        }
        clicked = true;
      }
      if (clicked) {
        const key = sel.replace(/[^a-z]/g, '');
        if (!shots.has(key)) { shots.add(key); await page.waitForTimeout(80); await page.screenshot({ path: path.join(OUT, where.replace(/\W+/g, '_') + '_' + key + '.png') }); }
        break;
      }
    }
    if (!clicked) { report(where, 'no clickable action in phase ' + phase); break; }
    // 'next' plays a 420ms exit animation during which input is (correctly) locked
    await page.waitForTimeout(phase === 'outcome' ? 480 : 15);
    if (++n % 3 === 0) await audit(page, where + ' step' + step);
  }
  await page.waitForTimeout(120);
  await audit(page, where + ' end');
}

/** Comic panels / buttons inside the stage, no scrolling needed. */
async function auditComic(page, where) {
  await page.waitForFunction(() => {
    return [...document.querySelectorAll('#comic .panel')].every((p) => p.getAnimations().every((x) => x.playState !== 'running'));
  }, null, { timeout: 2000 }).catch(() => {});
  const r = await page.evaluate(() => {
    const a = document.getElementById('app').getBoundingClientRect();
    const pg = document.querySelector('#comic .comic-page');
    const out = [];
    if (pg.scrollHeight > pg.clientHeight + 1) out.push('comic page needs scrolling (' + pg.scrollHeight + ' > ' + pg.clientHeight + ')');
    document.querySelectorAll('#comic .panel, #comic .btn:not([hidden])').forEach((el) => {
      const b = el.getBoundingClientRect();
      if (b.top < a.top - 1 || b.bottom > a.bottom + 1 || b.left < a.left - 1 || b.right > a.right + 1) out.push((el.className || '') + ' outside the stage');
    });
    document.querySelectorAll('#comic .panel p').forEach((p) => { if (p.scrollHeight > p.clientHeight + 2) out.push('panel caption clipped'); });
    return out;
  });
  r.forEach((m) => report(where, m));
  await audit(page, where);
}

/** Coach note visible, on the right step, inside the stage and not covering any highlighted target. */
async function auditCoach(page, where, step) {
  await page.waitForTimeout(180);
  const r = await page.evaluate((step) => {
    const c = document.getElementById('coach');
    if (c.hidden) return ['coach hidden at step ' + step];
    const out = [];
    const note = c.querySelector('.coach-note').getBoundingClientRect();
    const txt = c.querySelector('.coach-note p').textContent;
    if (!txt.startsWith(step + '/5')) out.push('coach shows "' + txt.slice(0, 6) + '" at step ' + step);
    const a = document.getElementById('app').getBoundingClientRect();
    if (note.top < a.top - 1 || note.bottom > a.bottom + 1) out.push('coach note outside the stage');
    const rings = [...c.querySelectorAll('.coach-ring')].map((x) => x.getBoundingClientRect());
    if (!rings.length) out.push('no highlight at step ' + step);
    rings.forEach((g) => {
      const ox = Math.min(g.right, note.right) - Math.max(g.left, note.left), oy = Math.min(g.bottom, note.bottom) - Math.max(g.top, note.top);
      if (ox > 4 && oy > 4) out.push('coach note covers a highlighted target at step ' + step);
    });
    return out;
  }, step);
  r.forEach((m) => report(where, m));
  await audit(page, where + ' coach' + step);
}

async function onboarding(page, where, vname) {
  await page.click('[data-act=new]');
  await page.waitForTimeout(100);
  if (await page.$eval('#comic', (c) => c.hidden)) { report(where, 'intro comic did not open on the first new game'); return; }
  await auditComic(page, where + ' comic1');
  for (let i = 0; i < 3; i++) { await page.click('#comic .comic-grid'); await page.waitForTimeout(60); }
  await page.waitForTimeout(80);
  const on = await page.$$eval('#comic .panel.on', (p) => p.length);
  if (on !== 4) report(where, 'comic revealed ' + on + '/4 panels after 3 taps');
  await auditComic(page, where + ' comic4');
  await page.screenshot({ path: path.join(OUT, where + '_comic.png') });
  await page.click('#comic .comic-go');
  await page.waitForTimeout(150);
  // step 1-5, played for real
  await auditCoach(page, where, 1);
  await page.screenshot({ path: path.join(OUT, where + '_tut1.png') });
  for (const i of [0, 1, 2]) await page.click('[data-act=flip][data-i="' + i + '"]');
  await auditCoach(page, where, 2);
  await page.click('[data-act=clue]', { force: true });
  await auditCoach(page, where, 3);
  const tags = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('karmaClinic.save')); return s.visit.customerId; });
  if (['pa_somsri', 'nong_beam', 'lung_chai'].indexOf(tags) === -1) report(where, 'tutorial customer is ' + tags);
  await page.click('[data-act=read][data-type=scare]');
  await auditCoach(page, where, 4);
  await page.screenshot({ path: path.join(OUT, where + '_tut4.png') });
  await page.click('[data-act=pitch]');
  await auditCoach(page, where, 5);
  await page.screenshot({ path: path.join(OUT, where + '_tut5.png') });
  await page.click('[data-act=pick]');
  await page.click('[data-act=deal]');
  await page.waitForTimeout(600);
  const m = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.meta')));
  if (!(await page.$eval('#coach', (c) => c.hidden))) report(where, 'coach still up after the first deal');
  if (!m.hasSeenIntro || !m.hasCompletedTutorial) report(where, 'onboarding flags not saved: ' + JSON.stringify(m));
  // "End the visit" at step 4 also finishes it; and Skip works mid-way
  await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('karmaClinic.meta')); m.hasCompletedTutorial = false; localStorage.setItem('karmaClinic.meta', JSON.stringify(m)); localStorage.removeItem('karmaClinic.save'); });
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(400);
  await page.click('[data-act=new]'); await page.waitForTimeout(900);
  if (!(await page.$eval('#comic', (c) => c.hidden))) report(where, 'comic shown again after it was seen');
  await page.click('[data-act=read][data-type=truth]'); await page.waitForTimeout(300);
  await page.click('[data-act=endvisit]'); await page.waitForTimeout(300);
  if (!(await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.meta')).hasCompletedTutorial))) report(where, '"End the visit" did not finish the tutorial');
  await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('karmaClinic.meta')); m.hasCompletedTutorial = false; localStorage.setItem('karmaClinic.meta', JSON.stringify(m)); localStorage.removeItem('karmaClinic.save'); });
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(400);
  await page.click('[data-act=new]'); await page.waitForTimeout(900);
  await page.click('[data-act=skiptut]'); await page.waitForTimeout(300);
  if (!(await page.$eval('#coach', (c) => c.hidden))) report(where, 'skip tutorial did not close the coach');
  if (!(await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.meta')).hasCompletedTutorial))) report(where, 'skip tutorial not saved');
}

async function newQaContext(browser, viewport) {
  const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  await ctx.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/, (rt) => rt.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await ctx.addInitScript(() => {
    const add = () => {
      if (document.getElementById('__qa_fast')) return;
      const st = document.createElement('style');
      st.id = '__qa_fast';
      st.textContent = '*,*::before,*::after{animation-duration:0.001s!important;animation-delay:0s!important;transition-duration:0.001s!important;transition-delay:0s!important;}';
      (document.head || document.documentElement).appendChild(st);
    };
    if (document.head) add();
    else document.addEventListener('DOMContentLoaded', add, { once: true });
  });
  return ctx;
}

async function forceState(page, mutate) {
  await page.evaluate((src) => {
    const s = JSON.parse(localStorage.getItem('karmaClinic.save'));
    (new Function('s', src))(s);
    localStorage.setItem('karmaClinic.save', JSON.stringify(s));
  }, mutate);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.click('[data-act=continue]');
  await page.waitForFunction(() => {
    const p = document.querySelector('#puppet-wrap .puppet.enter');
    return !p || p.getAnimations().every((a) => a.playState !== 'running');
  }, null, { timeout: 500 }).catch(() => {});
  await page.waitForTimeout(20);
}

(async () => {
  const t0 = Date.now();
  const srv = await serve();
  const base = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  const views = FAST
    ? [['short', { width: 390, height: 660 }], ['desktop', { width: 1280, height: 800 }]]
    : [['phone', { width: 390, height: 844 }], ['short', { width: 390, height: 660 }], ['desktop', { width: 1280, height: 800 }]];
  const langs = FAST ? ['th'] : ['th', 'en'];
  async function runOne(vname, vp, lang) {
    const where = vname + '-' + lang;
    const ctx = await newQaContext(browser, vp);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => report(where, 'page error: ' + e.message));
    page.on('response', (r) => { if (r.status() === 404) console.error('404:', where, r.url()); });
    page.on('console', (m) => { if (m.type() === 'error') report(where, 'console error: ' + m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-act=setlang]');
    await page.click('[data-act=setlang][data-l=' + lang + ']');
    await audit(page, where + ' title');
    // ---- onboarding: intro comic + first-visit tutorial ----
    await onboarding(page, where, vname);

    // fresh run with onboarding already done
    await page.evaluate(() => localStorage.removeItem('karmaClinic.save'));
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-act=new]');
    await page.click('[data-act=new]');
    await page.waitForTimeout(120);
    if (!(await page.$eval('#comic', (c) => c.hidden))) report(where, 'intro comic shown again on the 2nd run');
    if (!(await page.$eval('#coach', (c) => c.hidden))) report(where, 'tutorial shown again on the 2nd run');
    await audit(page, where + ' first-turn');

    // replay the intro from the rules sheet
    await page.click('[data-act=help]'); await page.waitForTimeout(80);
    await page.click('[data-act=replayintro]'); await page.waitForTimeout(80);
    if (await page.$eval('#comic', (c) => c.hidden)) report(where, 'replay intro did not open the comic');
    await page.click('.comic-skip'); await page.waitForTimeout(80);
    if (!(await page.$eval('#comic', (c) => c.hidden))) report(where, 'comic skip did not close it');

    // help sheet
    await page.click('[data-act=help]');
    await page.waitForTimeout(80);
    await audit(page, where + ' help');
    await page.screenshot({ path: path.join(OUT, where + '_help.png') });
    await page.click('#overlay [data-act=help]');

    // rapid taps: double-tap flips, reading, next
    for (let i = 0; i < 6; i++) page.click('[data-act=flip][data-i="1"]').catch(() => {});
    await page.waitForTimeout(120);
    await page.click('[data-act=read][data-type=truth]').catch(() => {});
    const nexts = [];
    for (let i = 0; i < 6; i++) nexts.push(page.click('[data-act=next]', { timeout: 500 }).catch(() => {}));
    await Promise.all(nexts);
    await page.waitForTimeout(600);
    const qi = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')).queueIndex);
    if (qi > 1) report(where, 'rapid "next" taps skipped customers (queueIndex ' + qi + ')');

    await playThrough(page, where, { phone: 7, short: 23, desktop: 11 }[vname]);

    // every customer at every story stage: clue tags vs. bubble, full charm drawer
    const ids = await page.evaluate(() => fetch('data/game_data.json').then((r) => r.json()).then((d) => d.customers.map((c) => [c.id, 1 + (c.stages || []).length])));
    for (const [id, stages] of ids) {
      for (let st = 1; st <= stages; st++) {
        await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 4; s.queue[s.queueIndex] = "' + id + '"; s.visit = Object.assign(s.visit || {}, { customerId: "' + id + '", stage: ' + st + ', line: null, flipped: [true,true,true], cards: ["good","good","bad"], fortune: "good", cluesFound: [], reading: null, expression: "normal", deltas: {money:0,rep:0,drama:0}, sale: null });');
        const clues = await page.$$eval('[data-act=clue]', (bs) => bs.map((b) => b.dataset.id));
        for (const c of clues) { await page.click('[data-act=clue][data-id=' + c + ']', { force: true }); }
        await page.waitForTimeout(20);
        await audit(page, where + ' ' + id + '@' + st);
        // the pitch slip (oracle's words) + the customer's answer, for every reading
        if (vname !== 'desktop' && !FAST) {
          for (const r of ['truth', 'flatter', 'scare']) {
            await forceState(page, 's.phase = "pitch"; s.visit.reading = "' + r + '"; s.visit.expression = "normal";');
            await audit(page, where + ' ' + id + '@' + st + ' pitch-' + r);
          }
        }
      }
    }
      // full 12-charm drawer (9 normal + 3 limited): two rows that scroll sideways, never pushing the tray off the table
      const full = data.items.map((i) => i.id + ':3').join(',');
      for (const lg of ['th', 'en']) {
        await forceState(page, 's.phase = "upsell"; s.ending = null; s.tier = 4; s.visit.reading = "scare"; s.visit.sale = null; s.stock = {' + full + '}; s.drama = 50;');
        if ((await page.evaluate(() => document.documentElement.lang)) !== lg) { await page.$eval('[data-act=lang]', (x) => x.click()); await page.waitForTimeout(300); }
        const rows = await page.evaluate(() => {
          const d = document.querySelector('#table .drawer.scrollable');
          if (!d) return -1;
          return new Set([...d.querySelectorAll('.charm')].map((c) => Math.round(c.offsetTop))).size;
        });
        if (rows === -1) report(where, 'drawer-12 is not scrollable (' + lg + ')');
        else if (rows > 2) report(where, 'drawer-12 has ' + rows + ' rows (' + lg + ')');
        for (const limId of ['live_wax', 'art_toy', 'fiber_thread']) {
          if (!(await page.$('[data-act=pick][data-id=' + limId + ']'))) report(where, 'limited charm missing from drawer: ' + limId + ' (' + lg + ')');
        }
        await page.$eval('[data-act=pick][data-id=fiber_thread]', (x) => x.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
        await page.click('[data-act=pick][data-id=fiber_thread]');
        await page.click('[data-act=price][data-m="4"]');
        await page.waitForTimeout(400);
        await audit(page, where + ' drawer-12-limited-' + lg);
        await page.$eval('[data-act=pick][data-id=mansion_fengshui]', (x) => x.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
        await page.click('[data-act=pick][data-id=mansion_fengshui]');
        await page.click('[data-act=price][data-m="4"]');
        await page.waitForTimeout(400);
        await audit(page, where + ' drawer-12-' + lg);
        await page.screenshot({ path: path.join(OUT, where + '_drawer12_' + lg + '.png') });
      }
      if ((await page.evaluate(() => document.documentElement.lang)) !== lang) { await page.$eval('[data-act=lang]', (x) => x.click()); await page.waitForTimeout(300); }
      // v5.0 prep checks: x5 bulk button, wholesaler limited + clearance lots, limited items hidden from normal restock
      await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 4; s.money = 12000; s.drama = 20; s.stock = { ro_water: 1 }; s.wholesalerOffer = { type: "limited", items: [{ id: "art_toy", qty: 1 }, { id: "live_wax", qty: 1 }], cost: 1250, normalCost: 1250, dramaRisk: 0, bought: false };');
      for (const limId of ['live_wax', 'art_toy', 'fiber_thread']) {
        if (await page.$('.prep-row [data-act=buy][data-id=' + limId + ']')) report(where, 'limited item shown in normal restock: ' + limId);
      }
      await audit(page, where + ' prep-v5-limited');
      await page.$eval('[data-act=buywholesaler]', (x) => x.scrollIntoView({ block: 'center' }));
      await page.click('[data-act=buywholesaler]');
      await page.waitForTimeout(300);
      if (!(await page.$('[data-act=buywholesaler][disabled]'))) report(where, 'wholesaler button not disabled after purchase');
      await page.$eval('[data-act=buy][data-id=ro_water][data-qty="5"]', (x) => x.scrollIntoView({ block: 'center' }));
      await page.click('[data-act=buy][data-id=ro_water][data-qty="5"]');
      await page.waitForTimeout(300);
      {
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
        if ((st.stock.ro_water || 0) !== 6) report(where, 'bulk x5 did not add 5 stock (got ' + st.stock.ro_water + ')');
      }
      await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 2; s.money = 3000; s.drama = 20; s.wholesalerOffer = { type: "clearance", items: [{ id: "ro_water", qty: 2 }, { id: "anti_ex", qty: 2 }], cost: 400, normalCost: 650, dramaRisk: 4, bought: false };');
      await audit(page, where + ' prep-v5-clearance');
      // v5.1 prep checks: tools locked at tier 1, buy & equip/swap at tier 2+, all buttons >= 44px
      await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 1; s.money = 5000; s.ownedTools = []; s.equippedTool = null;');
      {
        const lockedCnt = await page.$$eval('#overlay .tool-row.locked', (rs) => rs.length);
        if (lockedCnt !== 4) report(where, 'v5.2 prep tier 1 expected 4 locked tools, got ' + lockedCnt);
        if (await page.$('#overlay [data-act=buytool]')) report(where, 'v5.2 prep tier 1 should not show buytool button');
      }
      await audit(page, where + ' prep-v51-tier1');
      await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 2; s.money = 5000; s.ownedTools = []; s.equippedTool = null;');
      await audit(page, where + ' prep-v51-tier2');
      await page.$eval('[data-act=buytool][data-id=siamsee]', (x) => x.scrollIntoView({ block: 'center' }));
      await page.click('[data-act=buytool][data-id=siamsee]');
      await page.waitForTimeout(120);
      {
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
        if (st.money !== 3800 || !(st.ownedTools || []).includes('siamsee') || st.equippedTool !== 'siamsee') {
          report(where, 'v5.1 buy siamsee failed: ' + JSON.stringify({ money: st.money, owned: st.ownedTools, eq: st.equippedTool }));
        }
      }
      await page.$eval('[data-act=buytool][data-id=palmistry]', (x) => x.scrollIntoView({ block: 'center' }));
      await page.click('[data-act=buytool][data-id=palmistry]');
      await page.waitForTimeout(120);
      {
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
        if (st.money !== 2600 || !(st.ownedTools || []).includes('palmistry') || st.equippedTool !== 'palmistry') {
          report(where, 'v5.1 buy palmistry failed: ' + JSON.stringify({ money: st.money, owned: st.ownedTools, eq: st.equippedTool }));
        }
      }
      await page.$eval('[data-act=equiptool][data-id=none]', (x) => x.scrollIntoView({ block: 'center' }));
      await page.click('[data-act=equiptool][data-id=none]');
      await page.waitForTimeout(120);
      {
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
        if (st.equippedTool !== null) report(where, 'v5.1 equip none failed: ' + st.equippedTool);
      }
      await audit(page, where + ' prep-v51-owned');
      await page.screenshot({ path: path.join(OUT, where + '_prep_v51.png') });
      // v5.2.1 minigame consult checks: siamsee (meter + 1 stick + spill + 2 reshakes + drama=95 -> bribe)
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 20; s.bribeUsed = false; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; s.visit.flipped = [false,false,false]; s.visit.rerolled = false; s.visit.siamseeStick = null; s.visit.siamseeShakes = 0; s.visit.siamseeReshakes = 0; s.visit.siamseeSpilled = false; s.visit.reading = null; s.visit.sale = null;');
      {
        const info = await page.evaluate(() => ({
          shake: !!document.querySelector('#table .cards.siamsee-row [data-act=shake]'),
          meter: !!document.querySelector('#table .siamsee-meter .siamsee-zone-gold'),
          cardsRow: document.querySelectorAll('#table .cards').length,
          flips: document.querySelectorAll('#table [data-act=flip]').length
        }));
        if (!info.shake || !info.meter || info.cardsRow !== 1 || info.flips !== 0) report(where, 'v5.2.1 siamsee pre-shake DOM wrong: ' + JSON.stringify(info));
      }
      await audit(page, where + ' v52-siamsee-pre');
      await page.click('[data-act=shake]');
      await page.waitForTimeout(120);
      let firstStickNum = 0;
      {
        const info = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          const sticks = document.querySelectorAll('#table .stick-single').length;
          const svg = !!document.querySelector('#table .stick-single use[href="#art-siamsee-single"]');
          const bonus = !!document.querySelector('#table .stick-single .stick-bonus');
          const reshake = document.querySelector('#table [data-act=reshake]');
          const tbl = document.getElementById('table').getBoundingClientRect();
          const row = document.querySelector('#table .siamsee-row') && document.querySelector('#table .siamsee-row').getBoundingClientRect();
          const rds = document.querySelector('#table .readings') && document.querySelector('#table .readings').getBoundingClientRect();
          const overlap = row && rds && (row.bottom > rds.top + 2);
          const off = rds && (rds.bottom > tbl.bottom + 1);
          return {
            num: st.visit && st.visit.siamseeStick ? st.visit.siamseeStick.num : 0,
            sticks, svg, bonus,
            hasReshake: !!reshake,
            disabled: !!(reshake && reshake.disabled),
            reshakeTxt: reshake ? reshake.textContent : '',
            overlap, off
          };
        });
        firstStickNum = info.num;
        if (info.sticks !== 1 || !info.svg || !info.bonus || !info.hasReshake || info.disabled || !/\+2%/.test(info.reshakeTxt) || info.overlap || info.off) {
          report(where, 'v5.2 siamsee post-shake wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v52-siamsee-post');
      await page.screenshot({ path: path.join(OUT, where + '_siamsee.png') });
      await page.click('[data-act=reshake]');
      await page.waitForTimeout(120);
      {
        const info = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          const reshake = document.querySelector('#table [data-act=reshake]');
          return {
            drama: st.drama,
            reshakes: st.visit.siamseeReshakes,
            num: st.visit.siamseeStick && st.visit.siamseeStick.num,
            bonus: !!document.querySelector('#table .stick-single .stick-bonus'),
            dis: !!(reshake && reshake.disabled),
            txt: reshake ? reshake.textContent : ''
          };
        });
        if (info.drama !== 22 || info.reshakes !== 1 || info.num === firstStickNum || info.bonus || info.dis || !/\+5%/.test(info.txt)) {
          report(where, 'v5.2 siamsee reshake #1 wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v52-siamsee-reshake1');
      await page.click('[data-act=reshake]');
      await page.waitForTimeout(120);
      {
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
        const dis = !!(await page.$('[data-act=reshake][disabled]'));
        if (st.drama !== 27 || st.visit.siamseeReshakes !== 2 || !dis) {
          report(where, 'v5.2 siamsee reshake #2 wrong: ' + JSON.stringify({ drama: st.drama, reshakes: st.visit.siamseeReshakes, dis }));
        }
      }
      await audit(page, where + ' v52-siamsee-reshake2');
      // drama = 95 on 2nd reshake (+5%) -> enters bribe phase
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 95; s.bribeUsed = false; s.money = 3000; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; s.visit.flipped = [true,true,true]; s.visit.siamseeStick = { num: 7, fortune: "neutral" }; s.visit.siamseeShakes = 1; s.visit.siamseeReshakes = 1; s.visit.reading = null; s.visit.sale = null;');
      await page.click('[data-act=reshake]');
      await page.waitForTimeout(150);
      {
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
        if (st.phase !== 'bribe' || st.bribeReturn !== 'consult') {
          report(where, 'v5.2 siamsee drama=95 reshake #2 did not enter bribe: ' + JSON.stringify({ phase: st.phase, bribeReturn: st.bribeReturn, drama: st.drama }));
        }
      }
      await audit(page, where + ' v52-siamsee-bribe');
      // v5.2.1 siamsee spilled state (2 sticks spilled -> art-siamsee-spill, no 1-shot bonus)
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 21; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; s.visit.flipped = [true,true,true]; s.visit.siamseeStick = { num: 13, fortune: "bad" }; s.visit.siamseeShakes = 1; s.visit.siamseeReshakes = 0; s.visit.siamseeSpilled = true; s.visit.reading = null; s.visit.sale = null;');
      {
        const info = await page.evaluate(() => ({
          spillSvg: !!document.querySelector('#table .stick-single.spilled use[href="#art-siamsee-spill"]'),
          spillNote: !!document.querySelector('#table .stick-spill-note'),
          bonus: !!document.querySelector('#table .stick-bonus')
        }));
        if (!info.spillSvg || !info.spillNote || info.bonus) report(where, 'v5.2.1 siamsee spill DOM wrong: ' + JSON.stringify(info));
      }
      await audit(page, where + ' v521-siamsee-spill');
      // v5.2.1 minigame consult checks: palmistry (.palm-board SVG hand + 3 line pins >= 44px, pick 2/3, old [data-act=palmclue] gone)
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 20; s.ownedTools = ["palmistry"]; s.equippedTool = "palmistry"; s.visit.flipped = [false,false,false]; s.visit.palmUsed = false; s.visit.palmPicked = []; s.visit.palmWealth = false; s.visit.cluesFound = []; s.visit.reading = null; s.visit.sale = null;');
      {
        const info = await page.evaluate(() => {
          const btns = [...document.querySelectorAll('#table .cards.palm-board [data-act=palmline]')];
          const minDim = btns.reduce((m, b) => { const r = b.getBoundingClientRect(); return Math.min(m, r.width, r.height); }, 999);
          return {
            handSvg: !!document.querySelector('#table .palm-board use[href="#art-palm-hand"]'),
            oldPalm: !!document.querySelector('[data-act=palmclue]'),
            flips: document.querySelectorAll('#table [data-act=flip]').length,
            lines: btns.map((b) => b.dataset.line),
            minDim: Math.round(minDim)
          };
        });
        if (!info.handSvg || info.oldPalm || info.flips !== 0 || info.lines.join(',') !== 'fate,heart,wealth' || info.minDim < 44) {
          report(where, 'v5.2.1 palmistry pre-pick wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v52-palmistry-pre');
      await page.click('[data-act=palmline][data-line=fate]');
      await page.waitForTimeout(100);
      await page.click('[data-act=palmline][data-line=heart]');
      await page.waitForTimeout(120);
      {
        const res = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          const wBtn = document.querySelector('[data-act=palmline][data-line=wealth]');
          return {
            picked: st.visit.palmPicked,
            allFlipped: st.visit.flipped.every(Boolean),
            clues: st.visit.cluesFound.length,
            chips: document.querySelectorAll('.tagchip').length,
            wealthDisabled: !!(wBtn && wBtn.disabled),
            oldPalm: !!document.querySelector('[data-act=palmclue]')
          };
        });
        if ((res.picked || []).length !== 2 || !res.allFlipped || res.clues !== 1 || res.chips !== 1 || !res.wealthDisabled || res.oldPalm) {
          report(where, 'v5.2 palmistry post-pick wrong: ' + JSON.stringify(res));
        }
      }
      await audit(page, where + ' v52-palmistry-post');
      await page.screenshot({ path: path.join(OUT, where + '_palmistry.png') });
      // switch language mid-palmistry and back
      await page.click('[data-act=lang]'); await page.waitForTimeout(120);
      await audit(page, where + ' v52-palmistry-lang');
      await page.click('[data-act=lang]'); await page.waitForTimeout(120);
      // pick heart + wealth (without fate) -> still allows reading
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 20; s.ownedTools = ["palmistry"]; s.equippedTool = "palmistry"; s.visit.flipped = [false,false,false]; s.visit.palmPicked = []; s.visit.palmWealth = false; s.visit.cluesFound = []; s.visit.reading = null; s.visit.sale = null;');
      await page.click('[data-act=palmline][data-line=heart]');
      await page.waitForTimeout(80);
      await page.click('[data-act=palmline][data-line=wealth]');
      await page.waitForTimeout(100);
      {
        const ok = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          const rd = document.querySelector('[data-act=read][data-type=truth]');
          return !!(st.visit.palmWealth && rd && !rd.disabled);
        });
        if (!ok) report(where, 'v5.2 palmistry heart+wealth did not enable wealth/reading');
      }
      await audit(page, where + ' v52-palmistry-hw');
      // old v4.3/v5.0 save without ownedTools/equippedTool/rerolled/palmUsed loads cleanly
      await forceState(page, 's.phase = "consult"; s.ending = null; delete s.ownedTools; delete s.equippedTool; delete s.visit.rerolled; delete s.visit.palmUsed; s.visit.flipped = [false,false,false];');
      if ((await page.$$eval('#table [data-act=flip]', (bs) => bs.length)) !== 3) report(where, 'v5.1 old save did not fall back to 3 cards');
      await audit(page, where + ' v51-oldsave');
      // v5.1 dayEnd news keys check
      await forceState(page, 's.phase = "dayEnd"; s.ending = null; s.day = 5; s.lastRent = 350; s.lastRentDiscount = 0; s.dayStartStats = { money: 2000, rep: 50, drama: 20 }; s.money = 3200; s.rep = 55; s.drama = 22; s.dayLog = []; s.news = [{ key: "toolSiamsee", generic: true }, { key: "toolSiamseeReshake", generic: true }, { key: "toolPalmistry", generic: true }, { key: "toolPalmistryShock", generic: true }];');
      await audit(page, where + ' v51-news');
      // v5.2 prep checks: tier 3 unlocks candleBowl (1 locked), tier 4 unlocks zodiacWheel (0 locked)
      await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 3; s.money = 6000; s.ownedTools = ["siamsee", "palmistry"]; s.equippedTool = null;');
      {
        const lockedCnt = await page.$$eval('#overlay .tool-row.locked', (rs) => rs.length);
        if (lockedCnt !== 1) report(where, 'v5.2 prep tier 3 expected 1 locked tool, got ' + lockedCnt);
      }
      await page.$eval('[data-act=buytool][data-id=candleBowl]', (x) => x.scrollIntoView({ block: 'center' }));
      await page.click('[data-act=buytool][data-id=candleBowl]');
      await page.waitForTimeout(120);
      {
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
        if (st.money !== 3500 || !(st.ownedTools || []).includes('candleBowl') || st.equippedTool !== 'candleBowl') {
          report(where, 'v5.2 buy candleBowl failed: ' + JSON.stringify({ money: st.money, owned: st.ownedTools, eq: st.equippedTool }));
        }
      }
      await audit(page, where + ' prep-v52-tier3');
      await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 4; s.money = 10000; s.ownedTools = ["siamsee", "palmistry", "candleBowl"]; s.equippedTool = "candleBowl";');
      {
        const lockedCnt = await page.$$eval('#overlay .tool-row.locked', (rs) => rs.length);
        if (lockedCnt !== 0) report(where, 'v5.2 prep tier 4 expected 0 locked tools, got ' + lockedCnt);
      }
      await page.$eval('[data-act=buytool][data-id=zodiacWheel]', (x) => x.scrollIntoView({ block: 'center' }));
      await page.click('[data-act=buytool][data-id=zodiacWheel]');
      await page.waitForTimeout(120);
      {
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
        if (st.money !== 5500 || !(st.ownedTools || []).includes('zodiacWheel') || st.equippedTool !== 'zodiacWheel') {
          report(where, 'v5.2 buy zodiacWheel failed: ' + JSON.stringify({ money: st.money, owned: st.ownedTools, eq: st.equippedTool }));
        }
      }
      await audit(page, where + ' prep-v52-tier4');
      // v5.2.1 minigame consult check: candleBowl (.candle-meter + drip 1-3 in .cards >= 44px + ruined wax splash state)
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 3; s.drama = 20; s.ownedTools = ["candleBowl"]; s.equippedTool = "candleBowl"; s.visit.flipped = [false,false,false]; s.visit.candleDrops = 0; s.visit.candleRuined = false; s.visit.reading = null; s.visit.sale = null; delete s.visit.zodiacBuff;');
      {
        const info = await page.evaluate(() => {
          const btn = document.querySelector('#table .cards.candle-row [data-act=dripcandle]');
          const br = btn && btn.getBoundingClientRect();
          const row = document.querySelector('#table .candle-row') && document.querySelector('#table .candle-row').getBoundingClientRect();
          const rr = document.querySelector('#table .readings') && document.querySelector('#table .readings').getBoundingClientRect();
          const tbl = document.getElementById('table').getBoundingClientRect();
          const meter = document.querySelector('#table .candle-meter[data-drops="0"] .candle-zone-gold');
          return {
            hasBtn: !!btn,
            hasMeter: !!(meter && meter.style.width === '100%'),
            w: br ? Math.round(br.width) : 0,
            h: br ? Math.round(br.height) : 0,
            flips: document.querySelectorAll('#table [data-act=flip]').length,
            overlapReads: !!(row && rr && row.bottom > rr.top + 2),
            offTable: !!(rr && rr.bottom > tbl.bottom + 1)
          };
        });
        if (!info.hasBtn || !info.hasMeter || info.w < 44 || info.h < 44 || info.flips !== 0 || info.overlapReads || info.offTable) {
          report(where, 'v5.2.1 candleBowl pre-drip wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v52-candlebowl-pre');
      await page.click('[data-act=dripcandle]');
      await page.waitForTimeout(120);
      {
        const info = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          const btn = document.querySelector('#table [data-act=dripcandle]');
          const meter = document.querySelector('#table .candle-meter[data-drops="1"] .candle-zone-gold');
          return {
            drops: st.visit.candleDrops,
            ruined: !!st.visit.candleRuined,
            allFlipped: st.visit.flipped.every(Boolean),
            hasMeter1: !!(meter && meter.style.width === '56%'),
            txt: btn ? btn.textContent : '',
            dis: !!(btn && btn.disabled)
          };
        });
        if (info.drops !== 1 || info.ruined || !info.allFlipped || !info.hasMeter1 || info.dis || !/20%/.test(info.txt)) {
          report(where, 'v5.2.1 candleBowl drop 1 wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v52-candlebowl-drop1');
      await page.screenshot({ path: path.join(OUT, where + '_candlebowl.png') });
      // ruined wax splash state
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 3; s.drama = 26; s.ownedTools = ["candleBowl"]; s.equippedTool = "candleBowl"; s.visit.flipped = [true,true,true]; s.visit.fortune = "bad"; s.visit.candleDrops = 2; s.visit.candleRuined = true; s.visit.reading = null; s.visit.sale = null;');
      {
        const info = await page.evaluate(() => ({
          splash: !!document.querySelector('#table .candle-row.ruined use[href="#art-candle-splash"]'),
          dis: !!document.querySelector('#table [data-act=dripcandle][disabled]')
        }));
        if (!info.splash || !info.dis) report(where, 'v5.2 candleBowl ruined DOM wrong: ' + JSON.stringify(info));
      }
      await audit(page, where + ' v52-candlebowl-ruined');
      // v5.2.1 minigame consult check: zodiacWheel (.zodiac-disc-wrap + spin + respin >= 44px, rahu locks truth, ketu locks pitch)
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 4; s.drama = 20; s.ownedTools = ["zodiacWheel"]; s.equippedTool = "zodiacWheel"; s.visit.flipped = [false,false,false]; s.visit.zodiacBuff = null; s.visit.zodiacSpins = 0; s.visit.zodiacRespins = 0; s.visit.reading = null; s.visit.sale = null;');
      {
        const info = await page.evaluate(() => {
          const btn = document.querySelector('#table .cards.zodiac-row [data-act=spinzodiac]');
          const br = btn && btn.getBoundingClientRect();
          const row = document.querySelector('#table .zodiac-row') && document.querySelector('#table .zodiac-row').getBoundingClientRect();
          const rr = document.querySelector('#table .readings') && document.querySelector('#table .readings').getBoundingClientRect();
          const tbl = document.getElementById('table').getBoundingClientRect();
          return {
            hasBtn: !!btn,
            hasDisc: !!document.querySelector('#table .zodiac-disc-wrap use[href="#art-zodiac-disc"]'),
            hasPtr: !!document.querySelector('#table .zodiac-disc-wrap use[href="#ico-zodiac-pointer"]'),
            flips: document.querySelectorAll('#table [data-act=flip]').length,
            w: br ? Math.round(br.width) : 0,
            h: br ? Math.round(br.height) : 0,
            overlapReads: !!(row && rr && row.bottom > rr.top + 2),
            offTable: !!(rr && rr.bottom > tbl.bottom + 1)
          };
        });
        if (!info.hasBtn || !info.hasDisc || !info.hasPtr || info.flips !== 0 || info.h < 44 || info.w < 44 || info.overlapReads || info.offTable) {
          report(where, 'v5.2.1 zodiacWheel pre-spin wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v52-zodiac-pre');
      await page.click('[data-act=spinzodiac]');
      await page.waitForTimeout(120);
      let firstBuff = null;
      {
        const info = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          const badge = document.querySelector('#table .cards.zodiac-row .zodiac-badge');
          const respin = document.querySelector('#table .cards.zodiac-row [data-act=respinzodiac]');
          const rr = document.querySelector('#table .readings') && document.querySelector('#table .readings').getBoundingClientRect();
          const row = document.querySelector('#table .zodiac-row') && document.querySelector('#table .zodiac-row').getBoundingClientRect();
          const tbl = document.getElementById('table').getBoundingClientRect();
          const rb = respin && respin.getBoundingClientRect();
          return {
            buff: st.visit && st.visit.zodiacBuff,
            drama: st.drama,
            hasBadge: !!badge,
            hasSpin: !!document.querySelector('[data-act=spinzodiac]'),
            hasRespin: !!respin,
            respinDis: !!(respin && respin.disabled),
            respinW: rb ? Math.round(rb.width) : 0,
            respinH: rb ? Math.round(rb.height) : 0,
            overlapReads: !!(row && rr && row.bottom > rr.top + 2),
            offTable: !!(rr && rr.bottom > tbl.bottom + 1)
          };
        });
        firstBuff = info.buff;
        if (!['venus', 'rahu', 'ketu'].includes(info.buff) || info.drama !== 20 || !info.hasBadge || info.hasSpin || !info.hasRespin || info.respinDis || info.respinW < 44 || info.respinH < 44 || info.overlapReads || info.offTable) {
          report(where, 'v5.2 zodiacWheel post-spin wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v52-zodiac-post');
      await page.screenshot({ path: path.join(OUT, where + '_zodiac.png') });
      await page.click('[data-act=respinzodiac]');
      await page.waitForTimeout(120);
      {
        const info = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          return {
            buff: st.visit && st.visit.zodiacBuff,
            drama: st.drama,
            respins: st.visit && st.visit.zodiacRespins,
            dis: !!document.querySelector('[data-act=respinzodiac][disabled]')
          };
        });
        if (!['venus', 'rahu', 'ketu'].includes(info.buff) || info.buff === firstBuff || info.drama !== 23 || info.respins !== 1 || !info.dis) {
          report(where, 'v5.2 zodiacWheel respin wrong: ' + JSON.stringify({ firstBuff, info }));
        }
      }
      await audit(page, where + ' v52-zodiac-respun');
      for (const zb of ['venus', 'rahu', 'ketu']) {
        await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 4; s.drama = 20; s.ownedTools = ["zodiacWheel"]; s.equippedTool = "zodiacWheel"; s.visit.zodiacBuff = "' + zb + '"; s.visit.zodiacSpins = 1; s.visit.zodiacRespins = 0; s.visit.flipped = [true,true,true]; s.visit.reading = null; s.visit.sale = null;');
        if (zb === 'rahu') {
          const lockOk = await page.evaluate(() => {
            const btn = document.querySelector('[data-act=read][data-type=truth]');
            return !!(btn && btn.disabled && btn.querySelector('use[href="#ico-lock-mini"]'));
          });
          if (!lockOk) report(where, 'v5.2 rahu did not lock truth button with lock icon');
        }
        await audit(page, where + ' v52-zodiac-' + zb);
      }
      // ketu locks pitch sell button with lock icon
      await forceState(page, 's.phase = "pitch"; s.ending = null; s.tier = 4; s.drama = 20; s.ownedTools = ["zodiacWheel"]; s.equippedTool = "zodiacWheel"; s.visit.reading = "truth"; s.visit.fortune = "neutral"; s.visit.zodiacBuff = "ketu"; s.stock = { ro_water: 3 };');
      {
        const lockOk = await page.evaluate(() => {
          const btn = document.querySelector('[data-act=pitch]');
          return !!(btn && btn.disabled && btn.querySelector('use[href="#ico-lock-mini"]'));
        });
        if (!lockOk) report(where, 'v5.2 ketu did not lock pitch button with lock icon');
      }
      await audit(page, where + ' v52-zodiac-ketu-pitch');
      // v5.2 upsell risk preview with ketu (-5, floor 0)
      await forceState(page, 's.phase = "upsell"; s.ending = null; s.event = null; s.tier = 4; s.drama = 20; s.ownedTools = ["zodiacWheel"]; s.equippedTool = "zodiacWheel"; s.visit.reading = "truth"; s.visit.fortune = "neutral"; s.visit.zodiacBuff = "ketu"; s.stock = { ro_water: 3 };');
      await page.click('[data-act=pick][data-id=ro_water]');
      await page.click('[data-act=price][data-m="1"]');
      await page.waitForTimeout(120);
      {
        const txt = await page.$eval('#table .mood', (m) => m.textContent);
        if (/-\d+%/.test(txt)) report(where, 'v5.2 ketu risk preview showed negative drama: ' + txt);
      }
      await audit(page, where + ' v52-ketu-upsell');
      // v5.2 save backward-compat: v5.1 save (has ownedTools/rerolled/palmUsed, no overhaul fields) loads cleanly
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; delete s.visit.siamseeStick; delete s.visit.siamseeShakes; delete s.visit.siamseeReshakes; delete s.visit.palmPicked; delete s.visit.palmWealth; delete s.visit.candleDrops; delete s.visit.candleRuined; delete s.visit.zodiacBuff; delete s.visit.zodiacSpins; delete s.visit.zodiacRespins; s.visit.flipped = [false,false,false];');
      await audit(page, where + ' v52-compat-v51');
      // v5.2 dayEnd news keys check (also reset equippedTool to null for subsequent card checks)
      await forceState(page, 's.phase = "dayEnd"; s.ending = null; s.equippedTool = null; s.day = 5; s.lastRent = 900; s.lastRentDiscount = 0; s.dayStartStats = { money: 4000, rep: 60, drama: 20 }; s.money = 6500; s.rep = 65; s.drama = 22; s.dayLog = []; s.news = [{ key: "toolCandleBowl", generic: true, satire: true }, { key: "toolCandleBowlTip", generic: true }, { key: "toolCandleBowlRefuse", generic: true }, { key: "toolZodiacWheel", generic: true, satire: true }, { key: "toolZodiacWheelRahu", generic: true }];');
      await audit(page, where + ' v52-news');
      // v5.0 day-end checks: 5-post feed + daily summary, close button reachable on 390x660
      await forceState(page, 's.phase = "dayEnd"; s.ending = null; s.day = 5; s.lastRent = 350; s.lastRentDiscount = 0; s.dayStartStats = { money: 2000, rep: 50, drama: 20 }; s.money = 3650; s.rep = 58; s.drama = 25; s.dayLog = [{ customerId: "pa_somsri", stage: 2, reading: "truth", outcome: "truth", deltas: { money: 200, rep: 3, drama: -3 } }]; s.news = [{ key: "dayBigMoney", generic: true, satire: true }, { key: "wholesalerLot", generic: true }, { key: "truth", customerId: "pa_somsri", stage: 2 }, { key: "scam", customerId: "nong_beam", stage: 3 }, { key: "flatter", customerId: "pee_tor", stage: 2 }];');
      {
        const postCount = await page.$$eval('#overlay .posts-list .post', (ps) => ps.length);
        if (postCount !== 5) report(where, 'dayEnd 5-post feed rendered ' + postCount + ' posts');
        if (!(await page.$('#overlay .day-summary'))) report(where, 'dayEnd summary missing');
      }
      await audit(page, where + ' dayend-5posts');
      await page.$eval('#overlay [data-act=dayok]', (x) => x.scrollIntoView({ block: 'center' }));
      await page.click('#overlay [data-act=dayok]');
      await page.waitForTimeout(300);
      // v5.0 event-tag tap check: all 9 events on short phone, 3 new events on other views
      const evIds = vname === 'short' ? data.events.map((e) => e.id) : ['payday_rush', 'full_moon_love', 'temple_fair'];
      for (const evId of evIds) {
        await forceState(page, 's.phase = "consult"; s.ending = null; s.day = 3; s.event = "' + evId + '";');
        await page.click('#event-tag');
        await page.waitForTimeout(250);
        const modalOk = await page.evaluate(() => {
          const m = document.querySelector('#event-modal:not([hidden]) .event-modal-box');
          if (!m) return 'missing';
          const st = document.getElementById('app').getBoundingClientRect();
          const r = m.getBoundingClientRect();
          if (r.left < st.left - 1 || r.right > st.right + 1 || r.top < st.top - 1 || r.bottom > st.bottom + 1) return 'outside stage';
          if (!m.querySelector('.ev-gain')) return 'no ev-gain';
          return '';
        });
        if (modalOk) report(where, 'event modal ' + evId + ': ' + modalOk);
        await audit(page, where + ' event-' + evId);
        await page.click('[data-act=closeevent]');
        await page.waitForTimeout(200);
        if (!(await page.$('#event-modal[hidden]'))) report(where, 'event modal did not close for ' + evId);
      }
      // prep boosts: buy charity + lookout, both turn into a disabled "done" button
      for (const lg of ['th', 'en']) {
        await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 2; s.money = 5000; s.prepUsed = {};');
        if ((await page.evaluate(() => document.documentElement.lang)) !== lg) { await page.$eval('[data-act=lang]', (x) => x.click()); await page.waitForTimeout(300); }
        for (const id of ['charity', 'lookout']) {
          await page.$eval('[data-act=boost][data-id=' + id + ']', (x) => x.scrollIntoView({ block: 'center' }));
          await page.click('[data-act=boost][data-id=' + id + ']');
          await page.waitForTimeout(300);
          if (!(await page.$('[data-act=boost][data-id=' + id + '][disabled]'))) report(where, 'boost ' + id + ' not disabled after buying (' + lg + ')');
        }
        await audit(page, where + ' prep-boosts-' + lg);
        await page.screenshot({ path: path.join(OUT, where + '_boosts_' + lg + '.png') });
      }
      if ((await page.evaluate(() => document.documentElement.lang)) !== lang) { await page.$eval('[data-act=lang]', (x) => x.click()); await page.waitForTimeout(300); }

      // force each ending
      for (const ending of ['bankrupt', 'exposed', 'trueGuru', 'richScammer', 'normal']) {
        await forceState(page, 's.phase = "ended"; s.ending = "' + ending + '";');
        await audit(page, where + ' ending-' + ending);
        await page.screenshot({ path: path.join(OUT, where + '_ending_' + ending + '.png') });
      }
      // brag button copies a filled-in result with the link
      await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
      await forceState(page, 's.phase = "ended"; s.ending = "richScammer"; s.day = 10;');
      await page.click('[data-act=share]');
      await page.waitForTimeout(300);
      const copied = await page.evaluate(() => navigator.clipboard.readText()).catch((e) => 'ERR ' + e.message);
      if (!copied.includes('https://bothklon.github.io/Paper-Oracle/') || /\{[a-z]+\}|undefined|NaN/.test(copied)) report(where, 'brag text wrong: ' + JSON.stringify(copied));
      await audit(page, where + ' ending-share');
      await page.screenshot({ path: path.join(OUT, where + '_share.png') });
      // tip jar: tap opens the QR sheet inside the stage, close returns
      await forceState(page, 's.phase = "ended"; s.ending = "normal"; s.day = 10;');
      await page.click('[data-act=donate]');
      await page.waitForTimeout(400);
      {
        const d = await page.evaluate(() => {
          const st = document.getElementById('app').getBoundingClientRect(), box = document.querySelector('#donate-modal:not([hidden]) .card-box');
          if (!box) return 'missing';
          const r = box.getBoundingClientRect(), img = box.querySelector('img.donate-qr');
          if (r.left < st.left - 1 || r.right > st.right + 1 || r.top < st.top - 1 || r.bottom > st.bottom + 1) return 'outside stage';
          if (!img || !img.complete || !img.naturalWidth) return 'qr not loaded';
          return '';
        });
        if (d) report(where, 'tip jar: ' + d);
      }
      await audit(page, where + ' donate');
      await page.screenshot({ path: path.join(OUT, where + '_donate.png') });
      await page.click('[data-act=closedonate]');
      await page.waitForTimeout(300);
      if (!(await page.$('#donate-modal[hidden]'))) report(where, 'tip jar did not close');
      // result card: epithet + promo on the ending, then a real 720x1080 PNG preview that closes cleanly
      for (const [ending, extra] of [['richScammer', ''], ['exposed', ' s.exposeCause = "sale"; s.bribeUsed = true;']]) {
        await forceState(page, 's.phase = "ended"; s.ending = "' + ending + '"; s.day = 10;' + extra);
        if (!(await page.$('#overlay .epithet'))) report(where, ending + ': no epithet on the ending');
        if (!(await page.$('#overlay .studio-news'))) report(where, ending + ': no studio news box');
        await page.click('[data-act=savecard]');
        await page.waitForSelector('#card-modal:not([hidden]) img.card-preview', { timeout: 5000 }).catch(() => report(where, ending + ': card modal did not open'));
        await page.waitForTimeout(400);
        const img = await page.$eval('img.card-preview', (i) => [i.complete, i.naturalWidth, i.naturalHeight, i.src.slice(0, 22)]).catch(() => null);
        if (!img || !img[0] || img[1] !== 720 || img[2] !== 1080 || img[3] !== 'data:image/png;base64,') report(where, ending + ': card image wrong ' + JSON.stringify(img));
        const fit = await page.evaluate(() => {
          const st = document.getElementById('app').getBoundingClientRect(), box = document.querySelector('#card-modal .card-box').getBoundingClientRect();
          const small = [...document.querySelectorAll('#card-modal .btn')].filter((b) => { const r = b.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).map((b) => b.dataset.act || 'download');
          return { out: box.left < st.left - 1 || box.right > st.right + 1 || box.top < st.top - 1 || box.bottom > st.bottom + 1, small };
        });
        if (fit.out) report(where, ending + ': card modal outside the stage');
        fit.small.forEach((x) => report(where, 'small card button ' + x));
        await audit(page, where + ' card-' + ending);
        await page.screenshot({ path: path.join(OUT, where + '_card_' + ending + '.png') });
        await page.click('[data-act=closecard]');
        await page.waitForTimeout(300);
        if (!(await page.$('#card-modal[hidden]'))) report(where, ending + ': card modal did not close');
      }
      // bribe + prep at tier 4 + endless badge
      await forceState(page, 's.phase = "bribe"; s.bribeReturn = "dayEnd"; s.ending = null; s.drama = 100; s.money = 12345;');
      await audit(page, where + ' bribe');
      await page.screenshot({ path: path.join(OUT, where + '_bribe.png') });
      await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 4; s.endless = true; s.day = 14; s.money = 123456; s.drama = 40;');
      await audit(page, where + ' prep-tier4');
      await page.screenshot({ path: path.join(OUT, where + '_prep_tier4.png') });
      // ---- Round 3.7 checks ----
      // 1) upsell risk preview, normal and danger, without crowding the drawer/prices
      await forceState(page, 's.phase = "upsell"; s.ending = null; s.event = null; s.tier = 4; s.bribeUsed = false; s.visit.reading = "truth"; s.visit.fortune = "neutral"; s.stock = {ro_water:3,anti_ex:3,ot_yantra:3,sampeng_gem:3,karma_ritual:3,vip_rename:3}; s.drama = 20;');
      await page.click('[data-act=pick][data-id=ro_water]');
      await page.click('[data-act=price][data-m="1"]');
      await page.waitForTimeout(300);
      {
        const risk = await page.$eval('#table .mood', (m) => { const r = m.querySelector('.risk'); return r ? { text: r.textContent, danger: r.classList.contains('danger') } : null; });
        if (!risk || !/\+3%/.test(risk.text) || risk.danger) report(where, 'upsell risk line wrong (ro_water 1x): ' + JSON.stringify(risk));
      }
      await audit(page, where + ' upsell-risk');
      await forceState(page, 's.drama = 90;');
      await page.click('[data-act=pick][data-id=vip_rename]');
      await page.click('[data-act=price][data-m="4"]');
      await page.waitForTimeout(300);
      {
        const risk = await page.$eval('#table .mood', (m) => { const r = m.querySelector('.risk'); return r ? { text: r.textContent, danger: r.classList.contains('danger') } : null; });
        if (!risk || !/\+26%/.test(risk.text) || !risk.danger) report(where, 'upsell danger line wrong (vip 4x at 90%): ' + JSON.stringify(risk));
      }
      await audit(page, where + ' upsell-danger');
      await page.screenshot({ path: path.join(OUT, where + '_upsell_danger.png') });
      // 3) HUD is patched in place, not rebuilt
      await forceState(page, 's.phase = "consult"; s.drama = 30; s.visit.flipped = [false,false,false]; s.visit.reading = null; s.visit.sale = null; s.visit.cluesFound = [];');
      await page.evaluate(() => { window.__stick = document.querySelector('#hud .stick-gauge .stick'); });
      await page.click('[data-act=flip][data-i="0"]');
      await page.click('[data-act=read][data-type=scare]');
      await page.waitForTimeout(300);
      if (!(await page.evaluate(() => window.__stick && window.__stick === document.querySelector('#hud .stick-gauge .stick') && window.__stick.isConnected)))
        report(where, 'HUD incense stick was re-created instead of updated');
      // 4) language switch mid-upsell (charm on the tray)
      await page.click('[data-act=pitch]').catch(() => {});
      await page.click('[data-act=pick]').catch(() => {});
      await page.click('[data-act=lang]'); await page.waitForTimeout(300);
      await audit(page, where + ' lang-upsell');
      await page.click('[data-act=lang]'); await page.waitForTimeout(300);
      await audit(page, where + ' lang-upsell-back');
      // 5) empty drawer
      await forceState(page, 's.phase = "pitch"; s.stock = {}; s.visit.reading = "truth"; s.visit.sale = null;');
      if (!(await page.$('[data-act=pitch][disabled]'))) report(where, 'pitch not disabled with an empty drawer');
      await audit(page, where + ' pitch-empty');
      await forceState(page, 's.phase = "upsell";');
      if (!(await page.$('#table .empty-drawer'))) report(where, 'empty drawer message missing');
      await audit(page, where + ' upsell-empty');
      // 2) bribe with too little cash
      await forceState(page, 's.phase = "bribe"; s.bribeReturn = "pitch"; s.bribeUsed = false; s.ending = null; s.drama = 100; s.money = 50; s.lastDramaCause = "sale";');
      if (!(await page.$('[data-act=bribe-yes][disabled]'))) report(where, 'bribe-yes not disabled at ฿50');
      await audit(page, where + ' bribe-lowcash');
      await page.screenshot({ path: path.join(OUT, where + '_bribe_lowcash.png') });
      await page.click('[data-act=bribe-no]'); await page.waitForTimeout(500);
      {
        const st = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('karmaClinic.save')); return [s.phase, s.ending, s.exposeCause]; });
        if (st[0] !== 'ended' || st[1] !== 'exposed' || st[2] !== 'sale') report(where, 'bribe-no did not end in exposed/sale: ' + st);
        if (!(await page.$('#overlay .cause'))) report(where, 'exposed ending has no cause line');
      }
      await audit(page, where + ' exposed-cause');
      await page.screenshot({ path: path.join(OUT, where + '_exposed_cause.png') });
      // 4) language switch mid-comic and mid-tutorial
      await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('karmaClinic.meta')); m.hasSeenIntro = false; m.hasCompletedTutorial = false; localStorage.setItem('karmaClinic.meta', JSON.stringify(m)); localStorage.removeItem('karmaClinic.save'); });
      await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(400);
      await page.click('[data-act=new]'); await page.waitForTimeout(600);
      await page.click('#comic .comic-grid'); await page.waitForTimeout(250);
      // the comic covers the HUD; fire the switch directly to prove a mid-comic language change is safe
      await page.$eval('#hud [data-act=lang]', (b) => b.click()); await page.waitForTimeout(400);
      if (await page.$eval('#comic', (c) => c.hidden)) report(where, 'comic closed by a language switch');
      if (await page.$('#puppet-wrap .puppet')) report(where, 'customer drawn behind the intro comic');
      await auditComic(page, where + ' lang-comic');
      // refresh mid-comic → continue shows the comic again
      await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(400);
      await page.click('[data-act=continue]'); await page.waitForTimeout(600);
      if (await page.$eval('#comic', (c) => c.hidden)) report(where, 'refresh mid-comic skipped the intro');
      await page.click('.comic-skip'); await page.waitForTimeout(900);
      if (!(await page.$('#puppet-wrap .puppet'))) report(where, 'first customer did not enter after the comic');
      await page.click('[data-act=lang]'); await page.waitForTimeout(900);
      await audit(page, where + ' lang-tutorial');
      if (await page.$eval('#coach', (c) => c.hidden)) report(where, 'tutorial coach gone after a language switch');
      await page.click('[data-act=lang]'); await page.waitForTimeout(300);
      await page.click('[data-act=skiptut]').catch(() => {});
      await ctx.close();
      process.stderr.write('[qa] done ' + where + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + 's)\n');
  }
  const jobs = [];
  for (const [vname, vp] of views) for (const lang of langs) jobs.push([vname, vp, lang]);
  await Promise.all(jobs.map(([vname, vp, lang]) => runOne(vname, vp, lang)));
  // 6) narrow phone spot check: endless day 14, big money, full incense
  await Promise.all(langs.map(async (lang) => {
    const where = 'narrow-' + lang;
    const ctx = await newQaContext(browser, { width: 360, height: 640 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => report(where, 'page error: ' + e.message));
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-act=new]');
    await page.evaluate((l) => localStorage.setItem('karmaClinic.meta', JSON.stringify({ metaVersion: 1, seals: {}, best: { day: 0, money: 0 }, lang: l, muted: false, hasSeenIntro: true, hasCompletedTutorial: true, seenVersion: '0.0' })), lang);
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('#overlay [data-act=whatsnewok]', { timeout: 3000 }).catch(() => {});
    // returning player on an older version: "what's new" first, once
    if (!(await page.$('#overlay [data-act=whatsnewok]'))) report(where, "what's new sheet not shown to a returning player");
    await audit(page, where + ' whatsnew');
    await page.screenshot({ path: path.join(OUT, where + '_whatsnew.png') });
    await page.click('[data-act=whatsnewok]'); await page.waitForTimeout(80);
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(150);
    if (await page.$('#overlay [data-act=whatsnewok]')) report(where, "what's new shown twice");
    // a newer build goes live: the reload strip appears
    await page.route('**/version.json*', (rt) => rt.fulfill({ contentType: 'application/json', body: '{"version":"99.0"}' }));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#update:not([hidden]) [data-act=reload]', { timeout: 5000 }).catch(() => {});
    if (!(await page.$('#update:not([hidden]) [data-act=reload]'))) report(where, 'update strip not shown for a newer version');
    await audit(page, where + ' update-strip');
    await page.screenshot({ path: path.join(OUT, where + '_update.png') });
    await page.unroute('**/version.json*');
    await page.click('[data-act=new]'); await page.waitForTimeout(120);
    for (const ph of ['prep', 'consult']) {
      await forceState(page, 's.phase = "' + ph + '"; s.ending = null; s.tier = 4; s.endless = true; s.day = 14; s.money = 123456; s.drama = 100; s.bribeUsed = true;');
      const out = await page.evaluate(() => {
        const h = document.getElementById('hud').getBoundingClientRect();
        const bad = [];
        document.querySelectorAll('#hud .hud-sign *').forEach((n) => { const r = n.getBoundingClientRect(); if (r.width && (r.right > h.right + 1 || r.left < h.left - 1)) bad.push(n.getAttribute('class') || n.tagName); });
        return bad;
      });
      out.slice(0, 3).forEach((n) => report(where + ' ' + ph, 'HUD element off the edge: ' + n));
      await audit(page, where + ' ' + ph);
      await page.screenshot({ path: path.join(OUT, where + '_' + ph + '.png') });
    }
    // v5.2.1 minigame narrow phone spot check: all 4 tools on 360x640
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; s.visit.flipped = [false,false,false]; s.visit.siamseeStick = null; s.visit.siamseeShakes = 0; s.visit.siamseeReshakes = 0; s.visit.siamseeSpilled = false;');
    await audit(page, where + ' v521-siamsee-pre');
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; s.visit.flipped = [true,true,true]; s.visit.siamseeStick = { num: 18, fortune: "good" }; s.visit.siamseeShakes = 1; s.visit.siamseeReshakes = 0; s.visit.siamseeSpilled = false;');
    await audit(page, where + ' v521-siamsee');
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; s.visit.flipped = [true,true,true]; s.visit.siamseeStick = { num: 13, fortune: "bad" }; s.visit.siamseeShakes = 1; s.visit.siamseeReshakes = 0; s.visit.siamseeSpilled = true;');
    await audit(page, where + ' v521-siamsee-spill');
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.ownedTools = ["palmistry"]; s.equippedTool = "palmistry"; s.visit.flipped = [false,false,false]; s.visit.palmPicked = ["fate"]; s.visit.cluesFound = [];');
    await audit(page, where + ' v521-palmistry');
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 3; s.ownedTools = ["candleBowl"]; s.equippedTool = "candleBowl"; s.visit.flipped = [true,true,true]; s.visit.candleDrops = 1; s.visit.candleRuined = false; delete s.visit.zodiacBuff;');
    await audit(page, where + ' v521-candlebowl');
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 3; s.ownedTools = ["candleBowl"]; s.equippedTool = "candleBowl"; s.visit.flipped = [true,true,true]; s.visit.fortune = "bad"; s.visit.candleDrops = 2; s.visit.candleRuined = true;');
    await audit(page, where + ' v521-candlebowl-ruined');
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 4; s.ownedTools = ["zodiacWheel"]; s.equippedTool = "zodiacWheel"; s.visit.flipped = [false,false,false]; s.visit.zodiacBuff = null; s.visit.zodiacSpins = 0; s.visit.zodiacRespins = 0;');
    await audit(page, where + ' v521-zodiac-pre');
    await page.click('[data-act=spinzodiac]');
    await page.waitForTimeout(120);
    await audit(page, where + ' v521-zodiac-post');
    await ctx.close();
    process.stderr.write('[qa] done ' + where + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + 's)\n');
  }));
  // 7) v5.2.1 Interactive Motion checks (reducedMotion: 'no-preference') on 390x660
  await Promise.all(langs.map(async (lang) => {
    const where = 'motion-' + lang;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 660 }, reducedMotion: 'no-preference' });
    await ctx.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/, (rt) => rt.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => report(where, 'page error: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') report(where, 'console error: ' + m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-act=new]');
    await page.evaluate((l) => localStorage.setItem('karmaClinic.meta', JSON.stringify({ metaVersion: 1, seals: {}, best: { day: 0, money: 0 }, lang: l, muted: true, hasSeenIntro: true, hasCompletedTutorial: true, seenVersion: '5.2' })), lang);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.click('[data-act=new]');
    await page.waitForTimeout(200);
    // 7a) siamsee: pointercancel resets meter, light (<30%) does not open/penalize, gold (30-78%) gives clean 1-shot
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 20; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; s.visit.flipped = [false,false,false]; s.visit.siamseeStick = null; s.visit.siamseeShakes = 0; s.visit.siamseeReshakes = 0; s.visit.siamseeSpilled = false; s.visit.reading = null; s.visit.sale = null;');
    await page.dispatchEvent('[data-act=shake]', 'pointerdown', { pointerId: 1, isPrimary: true });
    await page.waitForTimeout(220);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 })));
    await page.waitForTimeout(100);
    {
      const info = await page.evaluate(() => {
        const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
        const fill = document.querySelector('.siamsee-fill');
        const btn = document.querySelector('[data-act=shake]');
        return { stick: st.visit.siamseeStick, fillW: fill ? fill.style.width : '', holding: !!(btn && btn.classList.contains('holding')) };
      });
      if (info.stick || info.fillW !== '0%' || info.holding) report(where, 'siamsee pointercancel did not reset: ' + JSON.stringify(info));
    }
    // too light (<30%): ~100ms hold (~8%)
    await page.dispatchEvent('[data-act=shake]', 'pointerdown', { pointerId: 2, isPrimary: true });
    await page.waitForTimeout(100);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2 })));
    await page.waitForTimeout(100);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (st.visit.siamseeStick || st.drama !== 20) report(where, 'siamsee light shake opened or added drama: ' + JSON.stringify({ stick: st.visit.siamseeStick, drama: st.drama }));
    }
    // gold zone (30-78%): ~650ms hold (~50%)
    await page.dispatchEvent('[data-act=shake]', 'pointerdown', { pointerId: 3, isPrimary: true });
    await page.waitForTimeout(650);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 3 })));
    await page.waitForTimeout(120);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (!st.visit.siamseeStick || st.visit.siamseeSpilled || st.drama !== 20) {
        report(where, 'siamsee gold hold failed: ' + JSON.stringify({ stick: st.visit.siamseeStick, spilled: st.visit.siamseeSpilled, drama: st.drama }));
      }
    }
    await audit(page, where + ' siamsee-hold');
    // 7b) candleBowl: needle moves via rAF, drop 1 is always safe, rAF stops on reading change
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 3; s.drama = 20; s.ownedTools = ["candleBowl"]; s.equippedTool = "candleBowl"; s.visit.flipped = [false,false,false]; s.visit.candleDrops = 0; s.visit.candleRuined = false; s.visit.reading = null; s.visit.sale = null;');
    const pos1 = await page.$eval('.candle-needle', (el) => el.style.left);
    await page.waitForTimeout(120);
    const pos2 = await page.$eval('.candle-needle', (el) => el.style.left);
    if (pos1 === pos2) report(where, 'candleBowl needle did not move in interactive mode (' + pos1 + ')');
    await page.click('[data-act=dripcandle]');
    await page.waitForTimeout(120);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (st.visit.candleDrops !== 1 || st.visit.candleRuined) report(where, 'candleBowl interactive drop 1 failed: ' + JSON.stringify(st.visit));
    }
    await page.click('[data-act=read][data-type=flatter]');
    await page.waitForTimeout(120);
    await audit(page, where + ' candle-after-read');
    // 7c) zodiacWheel: start spin -> disc rotates -> click brake -> angle matches buff + locks work + mid-spin exit safe
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 4; s.drama = 20; s.ownedTools = ["zodiacWheel"]; s.equippedTool = "zodiacWheel"; s.visit.flipped = [false,false,false]; s.visit.zodiacBuff = null; s.visit.zodiacSpins = 0; s.visit.zodiacRespins = 0; s.visit.reading = null; s.visit.sale = null;');
    await page.click('[data-act=spinzodiac]');
    await page.waitForTimeout(180);
    const spinCheck = await page.evaluate(() => {
      const btn = document.querySelector('[data-act=spinzodiac]');
      const disc = document.querySelector('.zodiac-disc');
      return { live: !!(btn && btn.classList.contains('spinning-live')), tf: disc ? disc.style.transform : '' };
    });
    if (!spinCheck.live || !spinCheck.tf || spinCheck.tf === 'rotate(0.0deg)') report(where, 'zodiacWheel did not start spinning: ' + JSON.stringify(spinCheck));
    await page.click('[data-act=spinzodiac]');
    await page.waitForTimeout(480);
    {
      const res = await page.evaluate(() => {
        const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
        const disc = document.querySelector('.zodiac-disc');
        const m = disc && disc.style.transform.match(/rotate\(([-\d.]+)deg\)/);
        const deg = m ? parseFloat(m[1]) : NaN;
        const sec = ((360 - (deg % 360)) + 360) % 360;
        const expected = sec < 120 ? 'venus' : (sec < 240 ? 'rahu' : 'ketu');
        const truthBtn = document.querySelector('[data-act=read][data-type=truth]');
        return { buff: st.visit.zodiacBuff, expected, deg, truthLocked: !!(truthBtn && truthBtn.disabled) };
      });
      if (!res.buff || res.buff !== res.expected) report(where, 'zodiacWheel stopped angle mismatch: ' + JSON.stringify(res));
      if (res.buff === 'rahu' && !res.truthLocked) report(where, 'zodiacWheel interactive rahu did not lock truth');
    }
    await audit(page, where + ' zodiac-braked');
    // mid-spin phase exit (rAF cleanup check)
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 4; s.drama = 20; s.ownedTools = ["zodiacWheel"]; s.equippedTool = "zodiacWheel"; s.visit.flipped = [false,false,false]; s.visit.zodiacBuff = null; s.visit.zodiacSpins = 0; s.visit.zodiacRespins = 0; s.visit.reading = null; s.visit.sale = null;');
    await page.click('[data-act=spinzodiac]');
    await page.waitForTimeout(100);
    await page.click('[data-act=read][data-type=flatter]');
    await page.waitForTimeout(200);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (st.phase !== 'pitch' || st.visit.zodiacBuff) report(where, 'zodiacWheel mid-spin exit leaked state: ' + JSON.stringify({ phase: st.phase, buff: st.visit.zodiacBuff }));
    }
    await ctx.close();
    process.stderr.write('[qa] done ' + where + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + 's)\n');
  }));
  await browser.close();
  srv.close();
  console.log('Screenshots: ' + OUT);
  console.log('Elapsed: ' + ((Date.now() - t0) / 1000).toFixed(1) + 's' + (FAST ? ' (--fast)' : ''));
  if (problems.length) {
    console.log('\nQA problems (' + problems.length + '):\n  - ' + problems.join('\n  - '));
    process.exit(1);
  }
  console.log('\nQA: no problems found.');
})();
