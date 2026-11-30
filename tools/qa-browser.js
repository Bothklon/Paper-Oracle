#!/usr/bin/env node
/*
 * Browser QA pass (needs Playwright + Chromium installed).
 * Usage: node tools/qa-browser.js [--out <screenshot dir>]
 *
 * For phone (390x844) and desktop (1280x800), in TH and EN:
 *   - plays a full game with a mixed bot through the real UI
 *   - after every step scans the screen text for undefined / NaN / null / {template} leaks
 *   - checks horizontal overflow, overlays fitting the stage, and buttons smaller than 44px
 *   - hammers buttons (rapid taps) to catch state-lock freezes
 *   - forces all five endings and the help sheet and scans them too
 * Exits 1 if any problem is found.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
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
    }, null, { timeout: 6000, polling: 100 }).catch(() => {});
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
    if (sw) { const s = sw.getBoundingClientRect(); if (s.left < a.left - 1 || s.right > a.right + 1 || s.top < a.top - 1 || s.bottom > a.bottom + 1) sheetOut = document.getElementById('overlay').dataset.key + ' sheet ' + [s.left, s.top, s.right, s.bottom].map(Math.round) + ' stage ' + [a.left, a.top, a.right, a.bottom].map(Math.round) + ' anims ' + sw.getAnimations().map((x) => x.animationName + ':' + x.playState + '@' + Math.round(x.currentTime)).join('/') + ' tf ' + getComputedStyle(sw).transform + ' app ' + getComputedStyle(document.getElementById('app')).transform; }
    return { leaks, overflowX, small, sheetOut };
  });
  if (r.leaks.length) report(where, 'text leak ' + JSON.stringify(r.leaks));
  if (r.overflowX) report(where, 'horizontal overflow');
  if (r.sheetOut) report(where, 'overlay sheet clipped outside stage: ' + r.sheetOut);
  r.small.forEach((s) => report(where.split(' ')[0], 'small touch target ' + s));
}

const PICK = ['[data-act=bribe-yes]', '[data-act=dayok]', '[data-act=upgrade]:not([disabled])', '[data-act=openday]', '[data-act=next]', '[data-act=flip]:not(.flipped)', '[data-act=clue]', 'READ', 'DECIDE', 'DEAL'];

async function playThrough(page, where, seed) {
  let n = 0, shots = new Set();
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let step = 0; step < 900; step++) {
    const phase = await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('karmaClinic.save.v1') || 'null');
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
      } else if (sel === 'DECIDE') {
        if (await page.$('[data-act=endq]')) {
          const canOffer = await page.$('[data-act=offer]:not([disabled])');
          if (canOffer && rnd() < 0.6) await canOffer.click();
          else { await page.click('[data-act=endq]'); await page.waitForTimeout(600); }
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

async function forceState(page, mutate) {
  await page.evaluate((src) => {
    const s = JSON.parse(localStorage.getItem('karmaClinic.save.v1'));
    (new Function('s', src))(s);
    localStorage.setItem('karmaClinic.save.v1', JSON.stringify(s));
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
  const views = [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]];
  for (const [vname, vp] of views) {
    for (const lang of ['th', 'en']) {
      const where = vname + '-' + lang;
      if (process.env.QA_ONLY && process.env.QA_ONLY !== where) continue;
      const ctx = await browser.newContext({ viewport: vp });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => report(where, 'page error: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') report(where, 'console error: ' + m.text()); });
      await page.goto(base);
      await page.waitForTimeout(500);
      await page.click('[data-act=setlang][data-l=' + lang + ']');
      await audit(page, where + ' title');
      await page.click('[data-act=new]');
      await page.waitForTimeout(800);
      await audit(page, where + ' first-turn');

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
      const qi = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save.v1')).queueIndex);
      if (qi > 1) report(where, 'rapid "next" taps skipped customers (queueIndex ' + qi + ')');

      await playThrough(page, where, vname === 'phone' ? 7 : 11);

      // force each ending
      for (const ending of ['bankrupt', 'exposed', 'trueGuru', 'richScammer', 'normal']) {
        await forceState(page, 's.phase = "ended"; s.ending = "' + ending + '";');
        await audit(page, where + ' ending-' + ending);
        await page.screenshot({ path: path.join(OUT, where + '_ending_' + ending + '.png') });
      }
      // story chapter + decide step + card-effect ribbon
      await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 2; s.money = 5000; s.drama = 55; s.seen = { kong_admin: 1 }; s.arcs = { kong_admin: { memo: ["truth", "nooffer"] } };');
      await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('karmaClinic.save.v1'));
        s.prevQueue = []; localStorage.setItem('karmaClinic.save.v1', JSON.stringify(s));
      });
      await page.click('[data-act=openday]');
      await page.waitForTimeout(700);
      for (let i = 0; i < 3; i++) await page.click('[data-act=flip][data-i="' + i + '"]').catch(() => {});
      await page.waitForTimeout(800);
      await audit(page, where + ' consult-ribbon');
      await page.screenshot({ path: path.join(OUT, where + '_consult_ribbon.png') });
      await page.click('[data-act=read][data-type=scare]');
      await page.waitForTimeout(700);
      if (!(await page.$('[data-act=endq]'))) report(where, 'decide step did not appear after a reading');
      await audit(page, where + ' decide');
      await page.screenshot({ path: path.join(OUT, where + '_decide.png') });
      await forceState(page, 's.phase = "consult"; s.visit.customerId = "kong_admin"; s.visit.chapter = 1; s.visit.branch = 0; s.visit.variant = -1; s.visit.arrive = null; s.drama = 60;');
      await audit(page, where + ' chapter2');
      await page.screenshot({ path: path.join(OUT, where + '_chapter2.png') });
      // netizen feed with every themed post type
      await forceState(page, 's.phase = "dayEnd"; s.ending = null; s.lastRent = 250; s.news = [' +
        '{ key: "spyExpose", generic: true, customerId: "kong_admin", alert: true },' +
        '{ feed: "ripoff", v: 1, customerId: "jie_meow", chapter: 1, branch: -1, itemId: "sampeng_gem", price: 5196 },' +
        '{ key: "scam", customerId: "nut_crypto", chapter: 2, branch: 0, variant: -1 }];');
      await audit(page, where + ' feed');
      await page.screenshot({ path: path.join(OUT, where + '_feed.png') });
      for (const f of ['praise', 'watch', 'quiet', 'flop', 'hushed']) {
        await forceState(page, 's.phase = "dayEnd"; s.news = [{ feed: "' + f + '", v: 0, customerId: "jack_win", chapter: 1 }, { feed: "' + f + '", v: 1, customerId: "ann_clinic" }, { key: "truth", customerId: "sergeant_pe", chapter: 1, variant: 1 }];');
        await audit(page, where + ' feed-' + f);
      }
      // bribe + prep at tier 4 + endless badge
      await forceState(page, 's.phase = "bribe"; s.bribeReturn = "dayEnd"; s.ending = null; s.drama = 100; s.money = 12345;');
      await audit(page, where + ' bribe');
      await page.screenshot({ path: path.join(OUT, where + '_bribe.png') });
      await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 4; s.endless = true; s.day = 14; s.money = 123456; s.drama = 40;');
      await audit(page, where + ' prep-tier4');
      await page.screenshot({ path: path.join(OUT, where + '_prep_tier4.png') });
      await ctx.close();
    }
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
