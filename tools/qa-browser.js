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
const outArg = process.argv.indexOf('--out');
const OUT = outArg > -1 ? path.resolve(process.argv[outArg + 1]) : fs.mkdtempSync(path.join(os.tmpdir(), 'karma-qa-'));
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
      if (!p.startsWith(ROOT) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
      fs.createReadStream(p).pipe(res);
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
        if (!shots.has(key)) { shots.add(key); await page.waitForTimeout(700); await page.screenshot({ path: path.join(OUT, where.replace(/\W+/g, '_') + '_' + key + '.png') }); }
        break;
      }
    }
    if (!clicked) { report(where, 'no clickable action in phase ' + phase); break; }
    // 'next' plays a 420ms exit animation during which input is (correctly) locked
    await page.waitForTimeout(phase === 'outcome' ? 600 : 40);
    if (++n % 3 === 0) await audit(page, where + ' step' + step);
  }
  await page.waitForTimeout(700);
  await audit(page, where + ' end');
}

/** Comic panels / buttons inside the stage, no scrolling needed. */
async function auditComic(page, where) {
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
  await page.waitForTimeout(900);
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
  await page.waitForTimeout(600);
  if (await page.$eval('#comic', (c) => c.hidden)) { report(where, 'intro comic did not open on the first new game'); return; }
  await auditComic(page, where + ' comic1');
  for (let i = 0; i < 3; i++) { await page.click('#comic .comic-grid'); await page.waitForTimeout(250); }
  await page.waitForTimeout(500);
  const on = await page.$$eval('#comic .panel.on', (p) => p.length);
  if (on !== 4) report(where, 'comic revealed ' + on + '/4 panels after 3 taps');
  await auditComic(page, where + ' comic4');
  await page.screenshot({ path: path.join(OUT, where + '_comic.png') });
  await page.click('#comic .comic-go');
  await page.waitForTimeout(900);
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
  await page.reload(); await page.waitForTimeout(400);
  await page.click('[data-act=new]'); await page.waitForTimeout(900);
  if (!(await page.$eval('#comic', (c) => c.hidden))) report(where, 'comic shown again after it was seen');
  await page.click('[data-act=read][data-type=truth]'); await page.waitForTimeout(300);
  await page.click('[data-act=endvisit]'); await page.waitForTimeout(300);
  if (!(await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.meta')).hasCompletedTutorial))) report(where, '"End the visit" did not finish the tutorial');
  await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('karmaClinic.meta')); m.hasCompletedTutorial = false; localStorage.setItem('karmaClinic.meta', JSON.stringify(m)); localStorage.removeItem('karmaClinic.save'); });
  await page.reload(); await page.waitForTimeout(400);
  await page.click('[data-act=new]'); await page.waitForTimeout(900);
  await page.click('[data-act=skiptut]'); await page.waitForTimeout(300);
  if (!(await page.$eval('#coach', (c) => c.hidden))) report(where, 'skip tutorial did not close the coach');
  if (!(await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.meta')).hasCompletedTutorial))) report(where, 'skip tutorial not saved');
}

async function forceState(page, mutate) {
  await page.evaluate((src) => {
    const s = JSON.parse(localStorage.getItem('karmaClinic.save'));
    (new Function('s', src))(s);
    localStorage.setItem('karmaClinic.save', JSON.stringify(s));
  }, mutate);
  await page.reload();
  await page.waitForTimeout(300);
  await page.click('[data-act=continue]');
  await page.waitForTimeout(800);
}

(async () => {
  const srv = await serve();
  const base = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await chromium.launch();
  const views = [['phone', { width: 390, height: 844 }], ['short', { width: 390, height: 660 }], ['desktop', { width: 1280, height: 800 }]];
  for (const [vname, vp] of views) {
    for (const lang of ['th', 'en']) {
      const where = vname + '-' + lang;
      const ctx = await browser.newContext({ viewport: vp });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => report(where, 'page error: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') report(where, 'console error: ' + m.text()); });
      await page.goto(base);
      await page.waitForTimeout(500);
      await page.click('[data-act=setlang][data-l=' + lang + ']');
      await audit(page, where + ' title');
      // ---- onboarding: intro comic + first-visit tutorial ----
      await onboarding(page, where, vname);

      // fresh run with onboarding already done
      await page.evaluate(() => localStorage.removeItem('karmaClinic.save'));
      await page.reload(); await page.waitForTimeout(400);
      await page.click('[data-act=new]');
      await page.waitForTimeout(800);
      if (!(await page.$eval('#comic', (c) => c.hidden))) report(where, 'intro comic shown again on the 2nd run');
      if (!(await page.$eval('#coach', (c) => c.hidden))) report(where, 'tutorial shown again on the 2nd run');
      await audit(page, where + ' first-turn');

      // replay the intro from the rules sheet
      await page.click('[data-act=help]'); await page.waitForTimeout(400);
      await page.click('[data-act=replayintro]'); await page.waitForTimeout(400);
      if (await page.$eval('#comic', (c) => c.hidden)) report(where, 'replay intro did not open the comic');
      await page.click('.comic-skip'); await page.waitForTimeout(300);
      if (!(await page.$eval('#comic', (c) => c.hidden))) report(where, 'comic skip did not close it');

      // help sheet
      await page.click('[data-act=help]');
      await page.waitForTimeout(500);
      await audit(page, where + ' help');
      await page.screenshot({ path: path.join(OUT, where + '_help.png') });
      await page.click('#overlay [data-act=help]');

      // rapid taps: double-tap flips, reading, next
      for (let i = 0; i < 6; i++) page.click('[data-act=flip][data-i="1"]').catch(() => {});
      await page.waitForTimeout(400);
      await page.click('[data-act=read][data-type=truth]').catch(() => {});
      const nexts = [];
      for (let i = 0; i < 6; i++) nexts.push(page.click('[data-act=next]', { timeout: 500 }).catch(() => {}));
      await Promise.all(nexts);
      await page.waitForTimeout(900);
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
          await page.waitForTimeout(400);
          await audit(page, where + ' ' + id + '@' + st);
          // the pitch slip (oracle's words) + the customer's answer, for every reading
          if (vname !== 'desktop') {
            for (const r of ['truth', 'flatter', 'scare']) {
              await forceState(page, 's.phase = "pitch"; s.visit.reading = "' + r + '"; s.visit.expression = "normal";');
              await audit(page, where + ' ' + id + '@' + st + ' pitch-' + r);
            }
          }
        }
      }
      // full 9-charm drawer: two rows that scroll sideways, never pushing the tray off the table
      const full = data.items.map((i) => i.id + ':3').join(',');
      for (const lg of ['th', 'en']) {
        await forceState(page, 's.phase = "upsell"; s.ending = null; s.tier = 4; s.visit.reading = "scare"; s.visit.sale = null; s.stock = {' + full + '}; s.drama = 50;');
        if ((await page.evaluate(() => document.documentElement.lang)) !== lg) { await page.$eval('[data-act=lang]', (x) => x.click()); await page.waitForTimeout(300); }
        const rows = await page.evaluate(() => {
          const d = document.querySelector('#table .drawer.scrollable');
          if (!d) return -1;
          return new Set([...d.querySelectorAll('.charm')].map((c) => Math.round(c.offsetTop))).size;
        });
        if (rows === -1) report(where, 'drawer-9 is not scrollable (' + lg + ')');
        else if (rows > 2) report(where, 'drawer-9 has ' + rows + ' rows (' + lg + ')');
        await page.$eval('[data-act=pick][data-id=mansion_fengshui]', (x) => x.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
        await page.click('[data-act=pick][data-id=mansion_fengshui]');
        await page.click('[data-act=price][data-m="4"]');
        await page.waitForTimeout(500);
        await audit(page, where + ' drawer-9-' + lg);
        await page.screenshot({ path: path.join(OUT, where + '_drawer9_' + lg + '.png') });
      }
      if ((await page.evaluate(() => document.documentElement.lang)) !== lang) { await page.$eval('[data-act=lang]', (x) => x.click()); await page.waitForTimeout(300); }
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
        if (!(await page.$('#overlay a.promo-link'))) report(where, ending + ': no cross-promo link');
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
      await page.reload(); await page.waitForTimeout(400);
      await page.click('[data-act=new]'); await page.waitForTimeout(600);
      await page.click('#comic .comic-grid'); await page.waitForTimeout(250);
      // the comic covers the HUD; fire the switch directly to prove a mid-comic language change is safe
      await page.$eval('#hud [data-act=lang]', (b) => b.click()); await page.waitForTimeout(400);
      if (await page.$eval('#comic', (c) => c.hidden)) report(where, 'comic closed by a language switch');
      if (await page.$('#puppet-wrap .puppet')) report(where, 'customer drawn behind the intro comic');
      await auditComic(page, where + ' lang-comic');
      // refresh mid-comic → continue shows the comic again
      await page.reload(); await page.waitForTimeout(400);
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
    }
  }
  // 6) narrow phone spot check: endless day 14, big money, full incense
  for (const lang of ['th', 'en']) {
    const where = 'narrow-' + lang;
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => report(where, 'page error: ' + e.message));
    await page.goto(base);
    await page.evaluate((l) => localStorage.setItem('karmaClinic.meta', JSON.stringify({ metaVersion: 1, seals: {}, best: { day: 0, money: 0 }, lang: l, muted: false, hasSeenIntro: true, hasCompletedTutorial: true, seenVersion: '0.0' })), lang);
    await page.reload(); await page.waitForTimeout(500);
    // returning player on an older version: "what's new" first, once
    if (!(await page.$('#overlay [data-act=whatsnewok]'))) report(where, "what's new sheet not shown to a returning player");
    await audit(page, where + ' whatsnew');
    await page.screenshot({ path: path.join(OUT, where + '_whatsnew.png') });
    await page.click('[data-act=whatsnewok]'); await page.waitForTimeout(300);
    await page.reload(); await page.waitForTimeout(500);
    if (await page.$('#overlay [data-act=whatsnewok]')) report(where, "what's new shown twice");
    // a newer build goes live: the reload strip appears
    await page.route('**/version.json*', (rt) => rt.fulfill({ contentType: 'application/json', body: '{"version":"99.0"}' }));
    await page.reload(); await page.waitForTimeout(400);
    await page.waitForTimeout(3500);
    if (!(await page.$('#update:not([hidden]) [data-act=reload]'))) report(where, 'update strip not shown for a newer version');
    await audit(page, where + ' update-strip');
    await page.screenshot({ path: path.join(OUT, where + '_update.png') });
    await page.unroute('**/version.json*');
    await page.click('[data-act=new]'); await page.waitForTimeout(600);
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
    await ctx.close();
  }
  await browser.close();
  srv.close();
  console.log('Screenshots: ' + OUT);
  if (problems.length) {
    console.log('\nQA problems (' + problems.length + '):\n  - ' + problems.join('\n  - '));
    process.exit(1);
  }
  console.log('\nQA: no problems found.');
})();
