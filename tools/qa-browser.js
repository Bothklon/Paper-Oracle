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
  // let entrance animations (sheet slide-in / v5.3 modal pop-in) finish before measuring
  if (await page.$('#overlay:not([hidden]), #codex-modal:not([hidden]), #mirror-modal:not([hidden]), #ritual-modal:not([hidden])')) {
    await page.waitForFunction(() => {
      const els = document.querySelectorAll('#overlay:not([hidden]) .sheet-wrap, #codex-modal:not([hidden]) .cx-box, #mirror-modal:not([hidden]) .cx-box, #ritual-modal:not([hidden]) .ritual-sheet');
      return [...els].every((w) => w.getAnimations().every((x) => x.playState !== 'running'));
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
      if (b.closest('#overlay[hidden], #codex-modal[hidden], #mirror-modal[hidden], #ritual-modal[hidden], #card-modal[hidden], #donate-modal[hidden]')) return;
      if (rc.width < 43.5 || rc.height < 43.5) small.push((b.dataset.act || b.className) + ' ' + Math.round(rc.width) + 'x' + Math.round(rc.height));
    });
    let sheetOut = false;
    const sw = document.querySelector('#overlay:not([hidden]) .sheet-wrap');
    if (sw) { const s = sw.getBoundingClientRect(); if (s.left < a.left - 1 || s.right > a.right + 1 || s.top < a.top - 1 || s.bottom > a.bottom + 1) sheetOut = document.getElementById('overlay').dataset.key + ' sheet ' + [s.left, s.top, s.right, s.bottom].map(Math.round) + ' stage ' + [a.left, a.top, a.right, a.bottom].map(Math.round) + ' anims ' + sw.getAnimations().length; }
    let ritualOut = false;
    const rs = document.querySelector('#ritual-modal:not([hidden]) .ritual-sheet');
    if (rs) {
      const s = rs.getBoundingClientRect();
      if (s.left < a.left - 1 || s.right > a.right + 1 || s.top < a.top - 1 || s.bottom > a.bottom + 1) {
        ritualOut = 'ritual sheet ' + [s.left, s.top, s.right, s.bottom].map(Math.round) + ' stage ' + [a.left, a.top, a.right, a.bottom].map(Math.round);
      } else if (rs.scrollHeight > rs.clientHeight + 2) {
        ritualOut = 'ritual sheet needs scrolling (' + Math.round(rs.scrollHeight) + ' > ' + Math.round(rs.clientHeight) + ')';
      }
    }
    let v53ModalOut = false;
    for (const [sel, label] of [
      ['#codex-modal:not([hidden]) .codex-sheet', 'codex'],
      ['#mirror-modal:not([hidden]) .mirror-sheet', 'mirror']
    ]) {
      const ms = document.querySelector(sel);
      if (!ms) continue;
      const s = ms.getBoundingClientRect();
      if (s.left < a.left - 1 || s.right > a.right + 1 || s.top < a.top - 1 || s.bottom > a.bottom + 1) {
        v53ModalOut = label + ' sheet clipped ' + [s.left, s.top, s.right, s.bottom].map(Math.round) + ' stage ' + [a.left, a.top, a.right, a.bottom].map(Math.round);
      } else if (ms.scrollWidth > ms.clientWidth + 1) {
        v53ModalOut = label + ' sheet horizontal overflow (' + Math.round(ms.scrollWidth) + ' > ' + Math.round(ms.clientWidth) + ')';
      }
    }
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
    return { leaks, overflowX, small, sheetOut, ritualOut, v53ModalOut, clash };
  });
  r.clash.forEach((c) => report(where.split(' ')[0], c + ' @ ' + where));
  if (r.leaks.length) report(where, 'text leak ' + JSON.stringify(r.leaks));
  if (r.overflowX) report(where, 'horizontal overflow');
  if (r.sheetOut) report(where, 'overlay sheet clipped outside stage: ' + r.sheetOut);
  if (r.ritualOut) report(where, 'ritual modal layout issue: ' + r.ritualOut);
  if (r.v53ModalOut) report(where, 'v5.3 modal layout issue: ' + r.v53ModalOut);
  r.small.forEach((s) => report(where.split(' ')[0], 'small touch target ' + s));
}

const PICK = ['TV', '[data-act=bribe-yes]:not([disabled])', '[data-act=bribe-no]', '[data-act=dayok]', '[data-act=upgrade]:not([disabled])', '[data-act=openday]', '[data-act=next]', '[data-act=flip]:not(.flipped)', '[data-act=clue]', 'READ', 'PITCH', 'DEAL'];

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
      } else if (sel === 'TV') {
        // v1.6 TV show: invite -> accept/pass randomly, then drive duel/interview/finish to the end
        const tvSel = ['[data-act=tvfinish]', '[data-act=tvnext]', '[data-act=tvdeclare]:not([disabled])', '[data-act=tvstyle]:not(.sel)', '[data-act=tvtool]:not(.sel)', '[data-act=tvanswer]'];
        if (await page.$('[data-act=tvaccept]')) {
          await page.click(rnd() < 0.6 ? '[data-act=tvaccept]' : '[data-act=tvpass]'); clicked = true;
          await page.waitForTimeout(150);
        } else {
          for (const ts of tvSel) {
            if (await page.$(ts)) { await page.click(ts, { timeout: 4000 }).catch(async () => { await page.$eval(ts, (el) => el.click()).catch(() => {}); }); clicked = true; await page.waitForTimeout(120); break; }
          }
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

/** 3-step Spotlight coach visible, scrim cutout active, inside the stage and not covering the lit target. */
async function auditCoach(page, where, step) {
  await page.waitForTimeout(180);
  const r = await page.evaluate((step) => {
    const c = document.getElementById('coach');
    if (c.hidden) return ['coach hidden at step ' + step];
    const out = [];
    const scrim = c.querySelector('.coach-scrim path');
    if (!scrim || !scrim.getAttribute('d')) out.push('spotlight scrim missing at step ' + step);
    const note = c.querySelector('.coach-note').getBoundingClientRect();
    const txt = c.querySelector('.coach-note p').textContent;
    if (!txt.startsWith(step + '/3')) out.push('coach shows "' + txt.slice(0, 6) + '" at step ' + step);
    const a = document.getElementById('app').getBoundingClientRect();
    if (note.top < a.top - 1 || note.bottom > a.bottom + 1) out.push('coach note outside the stage');
    const rings = [...c.querySelectorAll('.coach-ring')].map((x) => x.getBoundingClientRect());
    if (!rings.length) out.push('no spotlight frame at step ' + step);
    if (step === 2 && !c.querySelectorAll('.coach-clue-beacon').length) out.push('no clue beacons at step 2');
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
  // 3-step Spotlight (1: cards, 2: customer+clues, 3: 3 reading buttons)
  await auditCoach(page, where, 1);
  await page.screenshot({ path: path.join(OUT, where + '_tut1.png') });
  for (const i of [0, 1, 2]) await page.click('[data-act=flip][data-i="' + i + '"]');
  await auditCoach(page, where, 2);
  await page.screenshot({ path: path.join(OUT, where + '_tut2.png') });
  await page.click('[data-act=clue]', { force: true });
  await auditCoach(page, where, 3);
  await page.screenshot({ path: path.join(OUT, where + '_tut3.png') });
  const readCheck = await page.evaluate(() => ['truth', 'flatter', 'scare'].every((t) => !!document.querySelector('#table .read-btn.read-' + t + ' .read-ico')));
  if (!readCheck) report(where, 'reading buttons missing color classes or SVG icons');
  const tags = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('karmaClinic.save')); return s.visit.customerId; });
  if (['pa_somsri', 'nong_beam', 'lung_chai'].indexOf(tags) === -1) report(where, 'tutorial customer is ' + tags);
  await page.click('[data-act=read][data-type=scare]');
  await page.waitForTimeout(180);
  if (!(await page.$eval('#coach', (c) => c.hidden))) report(where, 'spotlight coach still up after step 3 reading');
  await page.click('[data-act=pitch]');
  await page.click('[data-act=pick]');
  await page.click('[data-act=deal]');
  await page.waitForTimeout(600);
  const m = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.meta')));
  if (!(await page.$eval('#coach', (c) => c.hidden))) report(where, 'coach still up after the first deal');
  if (!m.hasSeenIntro || !m.hasCompletedTutorial) report(where, 'onboarding flags not saved: ' + JSON.stringify(m));
  // Picking a reading straight away also finishes the 3-step spotlight; and Skip works mid-way
  await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('karmaClinic.meta')); m.hasCompletedTutorial = false; localStorage.setItem('karmaClinic.meta', JSON.stringify(m)); localStorage.setItem('karmaClinic.meta.sig', window.KarmaEngine.signSavePayload('meta', m)); localStorage.removeItem('karmaClinic.save'); localStorage.removeItem('karmaClinic.save.sig'); });
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(400);
  await page.click('[data-act=new]'); await page.waitForTimeout(900);
  if (!(await page.$eval('#comic', (c) => c.hidden))) report(where, 'comic shown again after it was seen');
  await page.click('[data-act=read][data-type=truth]'); await page.waitForTimeout(300);
  await page.click('[data-act=endvisit]'); await page.waitForTimeout(300);
  if (!(await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.meta')).hasCompletedTutorial))) report(where, 'finishing first reading did not complete the tutorial');
  await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('karmaClinic.meta')); m.hasCompletedTutorial = false; localStorage.setItem('karmaClinic.meta', JSON.stringify(m)); localStorage.setItem('karmaClinic.meta.sig', window.KarmaEngine.signSavePayload('meta', m)); localStorage.removeItem('karmaClinic.save'); localStorage.removeItem('karmaClinic.save.sig'); });
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(400);
  await page.click('[data-act=new]'); await page.waitForTimeout(900);
  await page.click('[data-act=skiptut]'); await page.waitForTimeout(300);
  if (!(await page.$eval('#coach', (c) => c.hidden))) report(where, 'skip tutorial did not close the coach');
  if (!(await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.meta')).hasCompletedTutorial))) report(where, 'skip tutorial not saved');
}

async function newQaContext(browser, viewport) {
  const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  await ctx.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/, (rt) => rt.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await ctx.route(/gc\.zgo\.at|goatcounter\.com|abacus\.jasoncameron\.dev/, (rt) => rt.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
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
    delete s.tv; // v1.6: drop leftover TV state so forced scenes are not covered by the TV modal
    (new Function('s', src))(s);
    localStorage.setItem('karmaClinic.save', JSON.stringify(s));
    localStorage.setItem('karmaClinic.save.sig', window.KarmaEngine.signSavePayload('save', s));
  }, mutate);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.click('[data-act=continue]');
  await page.waitForFunction(() => {
    const p = document.querySelector('#puppet-wrap .puppet.enter');
    return !p || p.getAnimations().every((a) => a.playState !== 'running');
  }, null, { timeout: 500 }).catch(() => {});
  await page.waitForTimeout(20);
}

async function checkV53CodexAndMirror(page, where, vname, lang) {
  // 1) Old v4.3-v5.2 meta backward compatibility (no codex.epithets, no oracle)
  await page.evaluate(([l, ver]) => {
    const m = {
      metaVersion: 1,
      seals: { normal: 1 },
      best: { day: 10, money: 15000 },
      lang: l, muted: true,
      hasSeenIntro: true, hasCompletedTutorial: true,
      seenVersion: ver,
      codex: { customersMet: { pa_somsri: true, nong_beam: true }, highestStage: { pa_somsri: 2, nong_beam: 1 }, limitedBought: { live_wax: 1 } }
    };
    localStorage.setItem('karmaClinic.meta', JSON.stringify(m));
    localStorage.setItem('karmaClinic.meta.sig', window.KarmaEngine.signSavePayload('meta', m));
    localStorage.removeItem('karmaClinic.save');
    localStorage.removeItem('karmaClinic.save.sig');
  }, [lang, data.config.gameVersion]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-act=opencodex]');
  await page.waitForSelector('[data-act=openmirror]');

  // 2) Client Codex from Title Screen: 3 tabs (30 regular + 5 secret clients, 8 epithets + 5 seals, 7 limited), % bar, >=44px
  await page.click('[data-act=opencodex]');
  await page.waitForSelector('#codex-modal:not([hidden])');
  await audit(page, where + ' v53-codex-title-clients');
  {
    const info = await page.evaluate(() => {
      const cards = document.querySelectorAll('#codex-modal .cx-card');
      const unknown = document.querySelectorAll('#codex-modal .cx-card.unknown');
      const secretCards = document.querySelectorAll('#codex-modal .cx-card.secret');
      const secretUnlocked = document.querySelectorAll('#codex-modal .cx-card.secret.unknown.unlocked');
      const secretLocked = document.querySelectorAll('#codex-modal .cx-card.secret.unknown:not(.unlocked)');
      const pct = document.querySelector('#codex-modal .cx-pct');
      return {
        total: cards.length,
        unknown: unknown.length,
        secretTotal: secretCards.length,
        secretUnlocked: secretUnlocked.length,
        secretLocked: secretLocked.length,
        pctText: pct ? pct.textContent : '',
        hasPctNum: !!(pct && /\d+%/.test(pct.textContent))
      };
    });
    const totalClients = data.customers.length;
    const totalSecrets = data.customers.filter((c) => c.secret).length;
    if (info.total !== totalClients || info.unknown !== totalClients - 2 || info.secretTotal !== totalSecrets || info.secretUnlocked !== 1 || info.secretLocked !== totalSecrets - 1 || !info.hasPctNum) {
      report(where, 'v1.6 codex clients tab wrong: ' + JSON.stringify(info));
    }
  }
  await page.click('#codex-modal [data-act=codextab][data-tab=titles]');
  await page.waitForTimeout(50);
  await audit(page, where + ' v53-codex-titles');
  {
    const cnt = await page.$$eval('#codex-modal .cx-row', (els) => els.length);
    if (cnt !== 15) report(where, 'v5.3 codex titles+seals expected 15 rows (8+5+2 TV), got ' + cnt);
  }
  await page.click('#codex-modal [data-act=codextab][data-tab=limited]');
  await page.waitForTimeout(50);
  await audit(page, where + ' v53-codex-limited');
  {
    const cnt = await page.$$eval('#codex-modal .cx-row', (els) => els.length);
    if (cnt !== 7) report(where, 'v5.3 codex limited expected 7 rows, got ' + cnt);
  }
  await page.click('[data-act=closecodex]');
  await page.waitForSelector('#codex-modal[hidden]', { state: 'attached' });

  // 3) Oracle Mirror from Title Screen: 4 slots = 30 items, SVG preview, cash blocked outside Prep, equip persists reload
  await page.click('[data-act=openmirror]');
  await page.waitForSelector('#mirror-modal:not([hidden])');
  let itemCount = 0;
  for (const slot of ['hat', 'outfit', 'glasses', 'trinket']) {
    await page.click('#mirror-modal [data-act=mirrortab][data-slot=' + slot + ']');
    await page.waitForTimeout(40);
    const n = await page.$$eval('#mirror-modal .mr-row', (rs) => rs.length);
    const wantN = { hat: 7, outfit: 9, glasses: 8, trinket: 8 }[slot];
    if (n !== wantN) report(where, 'v5.3 mirror slot ' + slot + ' expected ' + wantN + ' items, got ' + n);
    itemCount += n;
    await audit(page, where + ' v53-mirror-title-' + slot);
  }
  if (itemCount !== 32) report(where, 'v5.3 mirror total items expected 32, got ' + itemCount);
  {
    const svgOk = await page.evaluate(() => {
      const svg = document.querySelector('#mirror-modal .mr-preview svg.oracle-puppet-svg');
      const r = svg && svg.getBoundingClientRect();
      return !!(r && r.width > 70 && r.height > 70);
    });
    if (!svgOk) report(where, 'v5.3 mirror oraclePuppetSVG missing or too small');
  }
  await page.click('#mirror-modal [data-act=mirrortab][data-slot=trinket]');
  {
    const buyBtn = await page.$('#mirror-modal [data-act=mirrorbuy][data-id=trinket_cat]');
    if (buyBtn) report(where, 'v5.3 cash cosmetic buyable from Title screen (must be Prep only)');
  }
  await page.click('#mirror-modal [data-act=mirrorequip][data-id=trinket_incense]');
  await page.waitForTimeout(60);
  await page.click('[data-act=closemirror]');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-act=openmirror]');
  {
    const eq = await page.evaluate(() => {
      const m = JSON.parse(localStorage.getItem('karmaClinic.meta') || '{}');
      return m.oracle && m.oracle.equipped && m.oracle.equipped.trinket;
    });
    if (eq !== 'trinket_incense') report(where, 'v5.3 mirror equip did not persist across reload: ' + eq);
  }

  // 4) Prep Phase: Open Codex & Mirror + buy cash cosmetic (trinket_cat = 2000) -> deducts money + persists across new run
  await page.click('[data-act=new]');
  await page.waitForTimeout(120);
  await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 2; s.money = 6000; s.drama = 20;');
  await page.click('[data-act=opencodex]');
  await page.waitForSelector('#codex-modal:not([hidden])');
  await audit(page, where + ' v53-codex-prep');
  await page.click('[data-act=closecodex]');
  await page.click('[data-act=openmirror]');
  await page.waitForSelector('#mirror-modal:not([hidden])');
  await page.click('#mirror-modal [data-act=mirrortab][data-slot=trinket]');
  await page.click('#mirror-modal [data-act=mirrorbuy][data-id=trinket_cat]');
  await page.waitForTimeout(80);
  {
    const check = await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('karmaClinic.save') || '{}');
      const m = JSON.parse(localStorage.getItem('karmaClinic.meta') || '{}');
      return {
        money: s.money,
        bought: !!(m.oracle && m.oracle.bought && m.oracle.bought.trinket_cat),
        eq: m.oracle && m.oracle.equipped && m.oracle.equipped.trinket
      };
    });
    if (check.money !== 4000 || !check.bought || check.eq !== 'trinket_cat') {
      report(where, 'v5.3 mirror prep purchase failed: ' + JSON.stringify(check));
    }
  }
  await audit(page, where + ' v53-mirror-prep-bought');
  await page.click('[data-act=closemirror]');

  // 5) DayEnd Netizen Banter: non-default look renders .post.banter alongside normal feed without collisions
  await forceState(page, 's.phase = "dayEnd"; s.ending = null; s.day = 4; s.lastRent = 350; s.lastRentDiscount = 0; s.dayStartStats = { money: 2000, rep: 50, drama: 20 }; s.money = 3500; s.rep = 58; s.drama = 22; s.dayLog = []; s.news = [{ key: "toolSiamsee", generic: true }, { key: "toolPalmistry", generic: true }];');
  {
    const banterInfo = await page.evaluate(() => {
      const b = document.querySelector('#overlay .post.banter');
      const all = document.querySelectorAll('#overlay .post');
      return { hasBanter: !!b, banterText: b ? b.textContent.trim().length : 0, totalPosts: all.length };
    });
    if (!banterInfo.hasBanter || banterInfo.banterText < 10 || banterInfo.totalPosts < 2) {
      report(where, 'v5.3 dayEnd netizen banter missing or collided: ' + JSON.stringify(banterInfo));
    }
  }
  await audit(page, where + ' v53-dayend-banter');

  // 6) Ended Phase: Open Codex & Mirror + Result Card draws customized Oracle puppet (differs from default)
  await page.evaluate(() => {
    const m = JSON.parse(localStorage.getItem('karmaClinic.meta') || '{}');
    m.oracle = { equipped: { hat: 'hat_none', outfit: 'outfit_classic', glasses: 'glasses_none', trinket: 'trinket_none' }, bought: (m.oracle && m.oracle.bought) || {} };
    localStorage.setItem('karmaClinic.meta', JSON.stringify(m));
    localStorage.setItem('karmaClinic.meta.sig', window.KarmaEngine.signSavePayload('meta', m));
  });
  await forceState(page, 's.phase = "ended"; s.ending = "trueGuru"; s.day = 10; s.tier = 4; s.money = 32000; s.rep = 92; s.drama = 8;');
  await page.click('[data-act=savecard]');
  await page.waitForSelector('#card-modal:not([hidden]) img.card-preview', { timeout: 5000 });
  await page.waitForTimeout(300);
  const defaultCardSrc = await page.$eval('img.card-preview', (i) => i.src);
  await page.click('[data-act=closecard]');

  await page.evaluate(() => {
    const m = JSON.parse(localStorage.getItem('karmaClinic.meta') || '{}');
    m.seals = { trueGuru: 1, richScammer: 1, normal: 1, exposed: 1, bankrupt: 1 };
    m.codex = Object.assign(m.codex || {}, {
      epithets: { pureSaint: 1, honestSage: 1, megaTycoon: 1, hushMaster: 1, scareHustler: 1, sweetTalker: 1, streetSurvivor: 1, endlessLegend: 1 },
      limitedBought: { live_wax: 1, art_toy: 1, fiber_thread: 1 }
    });
    m.oracle = {
      equipped: { hat: 'hat_goldcrown', outfit: 'outfit_gold', glasses: 'glasses_shades', trinket: 'trinket_catgold' },
      bought: { trinket_cat: true, outfit_gold: true }
    };
    localStorage.setItem('karmaClinic.meta', JSON.stringify(m));
    localStorage.setItem('karmaClinic.meta.sig', window.KarmaEngine.signSavePayload('meta', m));
  });
  await forceState(page, 's.phase = "ended"; s.ending = "trueGuru"; s.day = 10; s.tier = 4; s.money = 32000; s.rep = 92; s.drama = 8;');
  await page.click('[data-act=opencodex]');
  await page.waitForSelector('#codex-modal:not([hidden])');
  await audit(page, where + ' v53-codex-ended');
  await page.click('[data-act=closecodex]');
  await page.click('[data-act=openmirror]');
  await page.waitForSelector('#mirror-modal:not([hidden])');
  await audit(page, where + ' v53-mirror-ended');
  await page.click('[data-act=closemirror]');
  await page.click('[data-act=savecard]');
  await page.waitForSelector('#card-modal:not([hidden]) img.card-preview', { timeout: 5000 });
  await page.waitForTimeout(300);
  const customCard = await page.$eval('img.card-preview', (i) => ({ ok: i.complete && i.naturalWidth === 720 && i.naturalHeight === 1080, src: i.src }));
  if (!customCard.ok || !customCard.src.startsWith('data:image/png;base64,')) {
    report(where, 'v5.3 custom Result Card invalid image');
  } else if (customCard.src === defaultCardSrc) {
    report(where, 'v5.3 custom Result Card identical to default (oraclePuppetSVG not drawn on Canvas)');
  }
  await audit(page, where + ' v53-card-custom');
  await page.click('[data-act=closecard]');

  // ---- Save Transfer & Anti-Tamper checks (Export/Import, tampered code reject, tampered localStorage alert, unsigned legacy compat) ----
  await page.evaluate(([l, ver]) => {
    const m = {
      metaVersion: 1, seals: { normal: true }, best: { day: 10, money: 14000 },
      lang: l, muted: true, hasSeenIntro: true, hasCompletedTutorial: true, seenVersion: ver,
      codex: { customersMet: { pa_somsri: true, jae_meow: true }, highestStage: { pa_somsri: 1, jae_meow: 2 }, limitedBought: { art_toy: 1 }, epithets: { honestSage: true } },
      oracle: { bought: { hat_bucket: true }, equipped: { hat: 'hat_bucket', outfit: 'outfit_classic', glasses: 'glasses_none', trinket: 'trinket_none' } }
    };
    localStorage.setItem('karmaClinic.meta', JSON.stringify(m));
    localStorage.setItem('karmaClinic.meta.sig', window.KarmaEngine.signSavePayload('meta', m));
    localStorage.removeItem('karmaClinic.save');
    localStorage.removeItem('karmaClinic.save.sig');
  }, [lang, data.config.gameVersion]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.click('[data-act=new]');
  await page.waitForSelector('[data-act=flip]');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-act=opentransfer]');

  // Open Transfer modal -> Export tab layout & valid PO2 code
  await page.click('[data-act=opentransfer]');
  await page.waitForSelector('#transfer-modal:not([hidden])');
  await audit(page, where + ' transfer-export');
  const exportedCode = await page.$eval('#transfer-output', (el) => el.value);
  if (!exportedCode || !exportedCode.startsWith('PO2.') || exportedCode.split('.').length !== 3) {
    report(where, 'transfer export code invalid: ' + exportedCode);
  }
  const origSaveBeforeBadImport = await page.evaluate(() => localStorage.getItem('karmaClinic.save'));

  // Import tab -> reject 1-char tampered code without overwriting localStorage
  await page.click('#transfer-modal [data-act=transfertab][data-tab=import]');
  await page.waitForSelector('#transfer-input');
  await audit(page, where + ' transfer-import');
  const badCode = exportedCode.slice(0, -1) + (exportedCode.slice(-1) === 'a' ? 'b' : 'a');
  await page.fill('#transfer-input', badCode);
  await page.click('#transfer-modal [data-act=importtransfer]');
  await page.waitForSelector('#transfer-modal .tr-status.err');
  await audit(page, where + ' transfer-import-err');
  const saveAfterBadImport = await page.evaluate(() => localStorage.getItem('karmaClinic.save'));
  if (saveAfterBadImport !== origSaveBeforeBadImport) {
    report(where, 'tampered import overwrote localStorage save!');
  }

  // Wipe localStorage (simulate new phone), import valid code -> loads immediately into active run & restores meta
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-act=opentransfer]');
  await page.click('[data-act=opentransfer]');
  await page.click('#transfer-modal [data-act=transfertab][data-tab=import]');
  await page.fill('#transfer-input', exportedCode);
  await page.click('#transfer-modal [data-act=importtransfer]');
  await page.waitForSelector('[data-act=flip]', { timeout: 3000 });
  const restored = await page.evaluate(() => ({
    saveSig: localStorage.getItem('karmaClinic.save.sig'),
    metaSig: localStorage.getItem('karmaClinic.meta.sig'),
    meta: JSON.parse(localStorage.getItem('karmaClinic.meta') || 'null')
  }));
  if (!restored.saveSig || !restored.metaSig || !(restored.meta && restored.meta.oracle && restored.meta.oracle.equipped && restored.meta.oracle.equipped.hat === 'hat_bucket')) {
    report(where, 'transfer import did not persist signed save+meta: ' + JSON.stringify(restored));
  }

  // Direct DevTools tamper on localStorage -> rejected on reload + visible red tamper banner
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('karmaClinic.save'));
    s.money = 999999;
    localStorage.setItem('karmaClinic.save', JSON.stringify(s));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.tamper-banner');
  await audit(page, where + ' tamper-alert');
  if (await page.$('[data-act=continue]')) report(where, 'tampered localStorage save still offered Continue button');
  await page.click('[data-act=dismisstamper]');
  await page.waitForTimeout(40);
  if (await page.$('.tamper-banner')) report(where, 'dismissing tamper banner did not hide it');

  // Unsigned legacy v4.3-v5.3 localStorage save -> loads cleanly and auto-signs on continue
  await page.click('[data-act=new]');
  await page.waitForSelector('[data-act=flip]');
  await page.evaluate(() => {
    localStorage.removeItem('karmaClinic.save.sig');
    localStorage.removeItem('karmaClinic.meta.sig');
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-act=continue]');
  if (await page.$('.tamper-banner')) report(where, 'unsigned legacy save triggered false tamper alert');
  await page.click('[data-act=continue]');
  await page.waitForSelector('[data-act=flip]');
  const autoSigned = await page.evaluate(() => ({
    saveSig: localStorage.getItem('karmaClinic.save.sig'),
    metaSig: localStorage.getItem('karmaClinic.meta.sig')
  }));
  if (!autoSigned.saveSig || !autoSigned.metaSig) {
    report(where, 'legacy save was not auto-signed on continue: ' + JSON.stringify(autoSigned));
  }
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

    // help sheet (incl. 4 ritual tools section + Quick Ritual note)
    await page.click('[data-act=help]');
    await page.waitForTimeout(80);
    {
      const hInfo = await page.evaluate(() => ({
        hasToolsSec: !!document.querySelector('#overlay .help-tools-sec'),
        hasQuickNote: !!document.querySelector('#overlay .help-quick-note'),
        toolCards: document.querySelectorAll('#overlay .help-tool-card').length
      }));
      if (!hInfo.hasToolsSec || !hInfo.hasQuickNote || hInfo.toolCards !== 4) {
        report(where, 'help modal 4-tool section wrong: ' + JSON.stringify(hInfo));
      }
    }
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
      // full 22-charm drawer (15 normal + 7 limited): two rows that scroll sideways, never pushing the tray off the table
      const full = data.items.map((i) => i.id + ':3').join(',');
      for (const lg of ['th', 'en']) {
        await forceState(page, 's.phase = "upsell"; s.ending = null; s.tier = 4; s.visit.reading = "scare"; s.visit.sale = null; s.stock = {' + full + '}; s.drama = 50;');
        if ((await page.evaluate(() => document.documentElement.lang)) !== lg) { await page.$eval('[data-act=lang]', (x) => x.click()); await page.waitForTimeout(300); }
        const rows = await page.evaluate(() => {
          const d = document.querySelector('#table .drawer.scrollable');
          if (!d) return -1;
          return new Set([...d.querySelectorAll('.charm')].map((c) => Math.round(c.offsetTop))).size;
        });
        if (rows === -1) report(where, 'drawer-18 is not scrollable (' + lg + ')');
        else if (rows > 2) report(where, 'drawer-18 has ' + rows + ' rows (' + lg + ')');
        for (const limId of ['live_wax', 'art_toy', 'fiber_thread', 'rahu_keychain', 'zodiac_blanket', 'dragon_coin', 'laser_incense']) {
          if (!(await page.$('[data-act=pick][data-id=' + limId + ']'))) report(where, 'limited charm missing from drawer: ' + limId + ' (' + lg + ')');
        }
        await page.$eval('[data-act=pick][data-id=fiber_thread]', (x) => x.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
        await page.click('[data-act=pick][data-id=fiber_thread]');
        await page.click('[data-act=price][data-m="4"]');
        await page.waitForTimeout(400);
        await audit(page, where + ' drawer-18-limited-' + lg);
        for (const nid of ['pillow_freelance', 'love_key', 'debt_cloth', 'idol_ring', 'led_ganesha', 'longevity_lamp']) {
          if (!(await page.$('[data-act=pick][data-id=' + nid + ']'))) report(where, 'new charm missing from drawer: ' + nid + ' (' + lg + ')');
        }
        await page.$eval('[data-act=pick][data-id=pillow_freelance]', (x) => x.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
        await page.click('[data-act=pick][data-id=pillow_freelance]');
        await page.click('[data-act=price][data-m="4"]');
        await page.waitForTimeout(400);
        await audit(page, where + ' drawer-18-new-' + lg);
        await page.$eval('[data-act=pick][data-id=mansion_fengshui]', (x) => x.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
        await page.click('[data-act=pick][data-id=mansion_fengshui]');
        await page.click('[data-act=price][data-m="4"]');
        await page.waitForTimeout(400);
        await audit(page, where + ' drawer-18-' + lg);
        await page.screenshot({ path: path.join(OUT, where + '_drawer18_' + lg + '.png') });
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
          openBtn: !!document.querySelector('#table .cards.siamsee-row [data-act=openritual]'),
          cardsRow: document.querySelectorAll('#table .cards').length,
          flips: document.querySelectorAll('#table [data-act=flip]').length
        }));
        if (!info.openBtn || info.cardsRow !== 1 || info.flips !== 0) report(where, 'v5.2.2 siamsee pre-shake DOM wrong: ' + JSON.stringify(info));
      }
      await audit(page, where + ' v522-siamsee-pre');
      await page.click('#table [data-act=openritual]');
      await page.waitForTimeout(100);
      {
        const mInfo = await page.evaluate(() => {
          const svg = document.querySelector('#ritual-modal:not([hidden]) use[href="#art-ritual-siamsee"]');
          const r = svg && svg.getBoundingClientRect();
          const coach = document.getElementById('coach');
          return {
            open: !!document.querySelector('#ritual-modal:not([hidden])'),
            hasArt: !!(r && r.width > 60 && r.height > 60),
            hasQuick: !!document.querySelector('#ritual-modal [data-act=togglequick]'),
            hasClose: !!document.querySelector('#ritual-modal [data-act=closeritual]'),
            hasShake: !!document.querySelector('#ritual-modal [data-act=shake]'),
            hasGuideBar: !!document.querySelector('#ritual-modal .ritual-guide-bar'),
            hasGuideChip: !!document.querySelector('#ritual-modal .ritual-guide-chip'),
            hasGuideOk: !!document.querySelector('#ritual-modal [data-act=dismissritualguide]'),
            hasPulse: !!document.querySelector('#ritual-modal .ritual-first-pulse'),
            noStackedCoach: !coach || coach.hidden
          };
        });
        if (!mInfo.open || !mInfo.hasArt || !mInfo.hasQuick || !mInfo.hasClose || !mInfo.hasShake ||
            !mInfo.hasGuideBar || !mInfo.hasGuideChip || !mInfo.hasGuideOk || !mInfo.hasPulse || !mInfo.noStackedCoach) {
          report(where, 'v5.2.2 siamsee modal pre-shake wrong: ' + JSON.stringify(mInfo));
        }
      }
      await audit(page, where + ' v522-siamsee-modal-pre');
      // Toggle Quick Ritual ON -> verify persistence + signature -> toggle back OFF for full interactive test
      await page.click('#ritual-modal [data-act=togglequick]');
      await page.waitForTimeout(80);
      {
        const qInfo = await page.evaluate(() => {
          const m = JSON.parse(localStorage.getItem('karmaClinic.meta') || 'null');
          const sig = localStorage.getItem('karmaClinic.meta.sig');
          return {
            btnOn: !!document.querySelector('#ritual-modal .ritual-quick-btn.on'),
            quickFlag: !!(m && m.quickRitual),
            sigOk: !!(m && sig && window.KarmaEngine.verifySavePayload('meta', m, sig))
          };
        });
        if (!qInfo.btnOn || !qInfo.quickFlag || !qInfo.sigOk) {
          report(where, 'quick ritual toggle ON failed: ' + JSON.stringify(qInfo));
        }
      }
      await page.click('#ritual-modal [data-act=togglequick]');
      await page.waitForTimeout(80);
      {
        const box = await page.locator('#ritual-modal [data-act=shake]').boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(480);
        await page.mouse.up();
      }
      await page.waitForTimeout(160);
      let firstStickNum = 0;
      {
        const info = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          const m = JSON.parse(localStorage.getItem('karmaClinic.meta') || 'null');
          const svg = !!document.querySelector('#ritual-modal use[href="#art-siamsee-single"]');
          const reshake = document.querySelector('#ritual-modal [data-act=reshake]');
          return {
            num: st.visit && st.visit.siamseeStick ? st.visit.siamseeStick.num : 0,
            svg,
            hasReshake: !!reshake,
            disabled: !!(reshake && reshake.disabled),
            reshakeTxt: reshake ? reshake.textContent : '',
            guideGone: !document.querySelector('#ritual-modal .ritual-guide-bar'),
            seenSaved: !!(m && m.seenRituals && m.seenRituals.siamsee === true)
          };
        });
        firstStickNum = info.num;
        if (!info.num || !info.svg || !info.hasReshake || info.disabled || !/\+2%/.test(info.reshakeTxt) || !info.guideGone || !info.seenSaved) {
          report(where, 'v5.2.2 siamsee modal post-shake wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v522-siamsee-modal-post');
      await page.click('#ritual-modal [data-act=reshake]');
      await page.waitForTimeout(120);
      {
        const info = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          const reshake = document.querySelector('#ritual-modal [data-act=reshake]');
          return {
            drama: st.drama,
            reshakes: st.visit.siamseeReshakes,
            num: st.visit.siamseeStick && st.visit.siamseeStick.num,
            dis: !!(reshake && reshake.disabled),
            txt: reshake ? reshake.textContent : ''
          };
        });
        if (info.drama !== 22 || info.reshakes !== 1 || info.num === firstStickNum || info.dis || !/\+5%/.test(info.txt)) {
          report(where, 'v5.2.2 siamsee reshake #1 wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v522-siamsee-reshake1');
      await page.click('#ritual-modal [data-act=reshake]');
      await page.waitForTimeout(120);
      {
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
        const hasReshake = !!(await page.$('#ritual-modal [data-act=reshake]'));
        if (st.drama !== 27 || st.visit.siamseeReshakes !== 2 || hasReshake) {
          report(where, 'v5.2.2 siamsee reshake #2 wrong: ' + JSON.stringify({ drama: st.drama, reshakes: st.visit.siamseeReshakes, hasReshake }));
        }
      }
      await audit(page, where + ' v522-siamsee-reshake2');
      await page.click('#ritual-modal .ritual-done-btn');
      await page.waitForTimeout(100);
      {
        const tblInfo = await page.evaluate(() => {
          const tbl = document.getElementById('table').getBoundingClientRect();
          const row = document.querySelector('#table .siamsee-row') && document.querySelector('#table .siamsee-row').getBoundingClientRect();
          const rds = document.querySelector('#table .readings') && document.querySelector('#table .readings').getBoundingClientRect();
          return {
            closed: !!document.querySelector('#ritual-modal[hidden]'),
            sticks: document.querySelectorAll('#table .stick-single').length,
            overlap: !!(row && rds && row.bottom > rds.top + 2),
            off: !!(rds && rds.bottom > tbl.bottom + 1)
          };
        });
        if (!tblInfo.closed || tblInfo.sticks !== 1 || tblInfo.overlap || tblInfo.off) {
          report(where, 'v5.2.2 siamsee table post-close wrong: ' + JSON.stringify(tblInfo));
        }
      }
      await audit(page, where + ' v522-siamsee-table');
      // drama = 95 on 2nd reshake (+5%) -> enters bribe phase & closes ritual modal
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 95; s.bribeUsed = false; s.money = 3000; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; s.visit.flipped = [true,true,true]; s.visit.siamseeStick = { num: 7, fortune: "neutral" }; s.visit.siamseeShakes = 1; s.visit.siamseeReshakes = 1; s.visit.reading = null; s.visit.sale = null;');
      await page.click('#table [data-act=openritual]');
      await page.waitForTimeout(100);
      await page.click('#ritual-modal [data-act=reshake]');
      await page.waitForTimeout(150);
      {
        const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
        const modalClosed = !!(await page.$('#ritual-modal[hidden]'));
        if (st.phase !== 'bribe' || st.bribeReturn !== 'consult' || !modalClosed) {
          report(where, 'v5.2.2 siamsee drama=95 reshake #2 did not enter bribe/close modal: ' + JSON.stringify({ phase: st.phase, bribeReturn: st.bribeReturn, modalClosed }));
        }
      }
      await audit(page, where + ' v522-siamsee-bribe');
      // v5.2.2 siamsee spilled state (table + modal)
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 21; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; s.visit.flipped = [true,true,true]; s.visit.siamseeStick = { num: 13, fortune: "bad" }; s.visit.siamseeShakes = 1; s.visit.siamseeReshakes = 0; s.visit.siamseeSpilled = true; s.visit.reading = null; s.visit.sale = null;');
      {
        const info = await page.evaluate(() => ({
          spillSvg: !!document.querySelector('#table .stick-single.spilled use[href="#art-siamsee-spill"]'),
          spillNote: !!document.querySelector('#table .stick-spill-note'),
          bonus: !!document.querySelector('#table .stick-bonus')
        }));
        if (!info.spillSvg || !info.spillNote || info.bonus) report(where, 'v5.2.2 siamsee spill DOM wrong: ' + JSON.stringify(info));
      }
      await audit(page, where + ' v522-siamsee-spill');
      // v5.2.2 minigame consult checks: palmistry (table trigger -> Ritual Modal #art-ritual-hand + 3 lines, pick 2/3)
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 20; s.ownedTools = ["palmistry"]; s.equippedTool = "palmistry"; s.visit.flipped = [false,false,false]; s.visit.palmUsed = false; s.visit.palmPicked = []; s.visit.palmWealth = false; s.visit.palmSpyChecked = false; s.visit.palmSpyDetected = false; s.visit.palmBudgetTier = null; s.visit.palmSloppy = false; s.visit.cluesFound = []; s.visit.reading = null; s.visit.sale = null;');
      {
        const info = await page.evaluate(() => ({
          openBtn: !!document.querySelector('#table .cards.palm-summary-row [data-act=openritual]'),
          oldPalm: !!document.querySelector('[data-act=palmclue]'),
          flips: document.querySelectorAll('#table [data-act=flip]').length
        }));
        if (!info.openBtn || info.oldPalm || info.flips !== 0) {
          report(where, 'v5.2.2 palmistry table pre-pick wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v522-palmistry-pre');
      await page.click('#table [data-act=openritual]');
      await page.waitForTimeout(100);
      const traceLineInModal = async (lineId) => {
        const pts = await page.evaluate((lid) => {
          const g = document.querySelector('#ritual-modal #palm-trace-svg .palm-line-g[data-line="' + lid + '"]');
          const p = g && g.querySelector('.line-progress');
          const svg = document.getElementById('palm-trace-svg');
          if (!p || !svg) return [];
          const len = p.getTotalLength();
          const ctm = svg.getScreenCTM();
          const out = [];
          for (let i = 0; i <= 14; i++) {
            const pt = p.getPointAtLength((len * i) / 14);
            const sp = pt.matrixTransform(ctm);
            out.push({ x: sp.x, y: sp.y });
          }
          return out;
        }, lineId);
        if (!pts.length) throw new Error('No SVG path points for ' + lineId);
        await page.mouse.move(pts[0].x, pts[0].y);
        await page.mouse.down();
        for (let i = 1; i < pts.length; i++) {
          await page.mouse.move(pts[i].x, pts[i].y);
          await page.waitForTimeout(15);
        }
        await page.mouse.up();
        await page.waitForTimeout(120);
      };
      {
        const mInfo = await page.evaluate(() => {
          const gs = [...document.querySelectorAll('#ritual-modal #palm-trace-svg .palm-line-g')];
          const hand = document.querySelector('#ritual-modal #palm-trace-svg use[href="#art-ritual-hand"]');
          const hr = hand && hand.getBoundingClientRect();
          return {
            hasHand: !!(hr && hr.width > 80 && hr.height > 80),
            svgLines: gs.length,
            lines: gs.map((g) => g.dataset.line),
            quickBtns: document.querySelectorAll('#ritual-modal [data-act=palmline]').length
          };
        });
        if (!mInfo.hasHand || mInfo.svgLines !== 3 || mInfo.lines.join(',') !== 'fate,heart,wealth' || mInfo.quickBtns !== 0) {
          report(where, 'v5.2.2 palmistry modal pre-pick wrong: ' + JSON.stringify(mInfo));
        }
      }
      await audit(page, where + ' v522-palmistry-modal-pre');
      // Dismiss first-use guide manually -> hides immediately, saves signed meta.seenRituals.palmistry = true, stays hidden on reopen
      {
        const hadBar = !!(await page.$('#ritual-modal .ritual-guide-bar'));
        if (!hadBar) report(where, 'palmistry first-use guide bar missing');
        else {
          await page.click('#ritual-modal [data-act=dismissritualguide]');
          await page.waitForTimeout(80);
          const dis = await page.evaluate(() => {
            const m = JSON.parse(localStorage.getItem('karmaClinic.meta') || 'null');
            const sig = localStorage.getItem('karmaClinic.meta.sig');
            return {
              barGone: !document.querySelector('#ritual-modal .ritual-guide-bar'),
              saved: !!(m && m.seenRituals && m.seenRituals.palmistry === true),
              sigOk: !!(m && sig && window.KarmaEngine.verifySavePayload('meta', m, sig))
            };
          });
          if (!dis.barGone || !dis.saved || !dis.sigOk) report(where, 'palmistry guide dismiss failed: ' + JSON.stringify(dis));
          await page.click('#ritual-modal [data-act=closeritual]');
          await page.waitForTimeout(80);
          await page.click('#table [data-act=openritual]');
          await page.waitForTimeout(80);
          if (await page.$('#ritual-modal .ritual-guide-bar')) report(where, 'palmistry guide bar reappeared after dismiss');
        }
      }
      await traceLineInModal('fate');
      await traceLineInModal('heart');
      {
        const res = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          return {
            picked: st.visit.palmPicked,
            allFlipped: st.visit.flipped.every(Boolean),
            clues: st.visit.cluesFound.length,
            spyChecked: !!st.visit.palmSpyChecked
          };
        });
        if ((res.picked || []).length !== 2 || !res.allFlipped || res.clues !== 1 || !res.spyChecked) {
          report(where, 'v5.2.2 palmistry modal post-pick wrong: ' + JSON.stringify(res));
        }
      }
      await audit(page, where + ' v522-palmistry-modal-post');
      await page.click('#ritual-modal .ritual-done-btn');
      await page.waitForTimeout(100);
      await audit(page, where + ' v522-palmistry-table');
      // switch language mid-palmistry and back
      await page.click('[data-act=lang]'); await page.waitForTimeout(120);
      await audit(page, where + ' v522-palmistry-lang');
      await page.click('[data-act=lang]'); await page.waitForTimeout(120);
      // pick heart + wealth (without fate) -> still allows reading + sets budgetTier & palmWealth
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 20; s.ownedTools = ["palmistry"]; s.equippedTool = "palmistry"; s.visit.flipped = [false,false,false]; s.visit.palmPicked = []; s.visit.palmWealth = false; s.visit.palmSpyChecked = false; s.visit.palmBudgetTier = null; s.visit.cluesFound = []; s.visit.reading = null; s.visit.sale = null;');
      await page.click('#table [data-act=openritual]');
      await page.waitForTimeout(80);
      await traceLineInModal('heart');
      await traceLineInModal('wealth');
      await page.click('#ritual-modal .ritual-done-btn');
      await page.waitForTimeout(100);
      {
        const ok = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          const rd = document.querySelector('[data-act=read][data-type=truth]');
          return !!(st.visit.palmWealth && ['1x', '2x', '4x'].includes(st.visit.palmBudgetTier) && rd && !rd.disabled);
        });
        if (!ok) report(where, 'v5.2.2 palmistry heart+wealth did not enable wealth/budgetTier/reading');
      }
      await audit(page, where + ' v522-palmistry-hw');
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
      // v5.2.2 minigame consult check: candleBowl (table trigger -> Ritual Modal #art-ritual-bowl + drip 1-3 + ruined state)
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 3; s.drama = 20; s.ownedTools = ["candleBowl"]; s.equippedTool = "candleBowl"; s.visit.flipped = [false,false,false]; s.visit.candleDrops = 0; s.visit.candleRuined = false; s.visit.reading = null; s.visit.sale = null; delete s.visit.zodiacBuff;');
      {
        const info = await page.evaluate(() => {
          const btn = document.querySelector('#table .cards.candle-row [data-act=openritual]');
          const br = btn && btn.getBoundingClientRect();
          const row = document.querySelector('#table .candle-row') && document.querySelector('#table .candle-row').getBoundingClientRect();
          const rr = document.querySelector('#table .readings') && document.querySelector('#table .readings').getBoundingClientRect();
          const tbl = document.getElementById('table').getBoundingClientRect();
          return {
            hasBtn: !!btn,
            w: br ? Math.round(br.width) : 0,
            h: br ? Math.round(br.height) : 0,
            flips: document.querySelectorAll('#table [data-act=flip]').length,
            overlapReads: !!(row && rr && row.bottom > rr.top + 2),
            offTable: !!(rr && rr.bottom > tbl.bottom + 1)
          };
        });
        if (!info.hasBtn || info.w < 44 || info.h < 44 || info.flips !== 0 || info.overlapReads || info.offTable) {
          report(where, 'v5.2.2 candleBowl table pre-drip wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v522-candlebowl-pre');
      await page.click('#table [data-act=openritual]');
      await page.waitForTimeout(100);
      {
        const mInfo = await page.evaluate(() => {
          const bowl = document.querySelector('#ritual-modal #candle-stage-svg use[href="#art-ritual-bowl"]');
          const br = bowl && bowl.getBoundingClientRect();
          const ring = document.querySelector('#ritual-modal .candle-target-ring');
          return {
            hasBowl: !!(br && br.width > 80 && br.height > 80),
            ringR: ring ? ring.getAttribute('r') : '',
            hasDrip: !!document.querySelector('#ritual-modal [data-act=dripcandle]')
          };
        });
        if (!mInfo.hasBowl || mInfo.ringR !== '58' || !mInfo.hasDrip) {
          report(where, 'v5.2.2 candleBowl modal pre-drip wrong: ' + JSON.stringify(mInfo));
        }
      }
      await audit(page, where + ' v522-candlebowl-modal-pre');
      await page.click('#ritual-modal [data-act=dripcandle]');
      await page.waitForTimeout(120);
      {
        const info = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          const ring = document.querySelector('#ritual-modal .candle-target-ring');
          return {
            drops: st.visit.candleDrops,
            ruined: !!st.visit.candleRuined,
            allFlipped: st.visit.flipped.every(Boolean),
            ringR: ring ? ring.getAttribute('r') : ''
          };
        });
        if (info.drops !== 1 || info.ruined || !info.allFlipped || info.ringR !== '40') {
          report(where, 'v5.2.2 candleBowl modal drop 1 wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v522-candlebowl-modal-drop1');
      await page.click('#ritual-modal [data-act=closeritual]');
      await page.waitForTimeout(100);
      await audit(page, where + ' v522-candlebowl-table');
      // ruined wax splash state
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 3; s.drama = 26; s.ownedTools = ["candleBowl"]; s.equippedTool = "candleBowl"; s.visit.flipped = [true,true,true]; s.visit.fortune = "bad"; s.visit.candleDrops = 2; s.visit.candleRuined = true; s.visit.reading = null; s.visit.sale = null;');
      {
        const info = await page.evaluate(() => ({
          splash: !!document.querySelector('#table .candle-row.ruined use[href="#art-candle-splash"]'),
          noOpen: !document.querySelector('#table [data-act=openritual]')
        }));
        if (!info.splash || !info.noOpen) report(where, 'v5.2.2 candleBowl ruined DOM wrong: ' + JSON.stringify(info));
      }
      await audit(page, where + ' v522-candlebowl-ruined');
      // v5.2.2 minigame consult check: zodiacWheel (table trigger -> Ritual Modal #art-ritual-wheel + spin + respin)
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 4; s.drama = 20; s.ownedTools = ["zodiacWheel"]; s.equippedTool = "zodiacWheel"; s.visit.flipped = [false,false,false]; s.visit.zodiacBuff = null; s.visit.zodiacSpins = 0; s.visit.zodiacRespins = 0; s.visit.reading = null; s.visit.sale = null;');
      {
        const info = await page.evaluate(() => {
          const btn = document.querySelector('#table .cards.zodiac-row [data-act=openritual]');
          const br = btn && btn.getBoundingClientRect();
          const row = document.querySelector('#table .zodiac-row') && document.querySelector('#table .zodiac-row').getBoundingClientRect();
          const rr = document.querySelector('#table .readings') && document.querySelector('#table .readings').getBoundingClientRect();
          const tbl = document.getElementById('table').getBoundingClientRect();
          return {
            hasBtn: !!btn,
            flips: document.querySelectorAll('#table [data-act=flip]').length,
            w: br ? Math.round(br.width) : 0,
            h: br ? Math.round(br.height) : 0,
            overlapReads: !!(row && rr && row.bottom > rr.top + 2),
            offTable: !!(rr && rr.bottom > tbl.bottom + 1)
          };
        });
        if (!info.hasBtn || info.flips !== 0 || info.h < 44 || info.w < 44 || info.overlapReads || info.offTable) {
          report(where, 'v5.2.2 zodiacWheel table pre-spin wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v522-zodiac-pre');
      await page.click('#table [data-act=openritual]');
      await page.waitForTimeout(100);
      {
        const mInfo = await page.evaluate(() => {
          const wheel = document.querySelector('#ritual-modal use[href="#art-ritual-wheel"]');
          const wr = wheel && wheel.getBoundingClientRect();
          return {
            hasWheel: !!(wr && wr.width > 80 && wr.height > 80),
            hasPtr: !!document.querySelector('#ritual-modal use[href="#ico-zodiac-pointer"]'),
            hasSpin: !!document.querySelector('#ritual-modal [data-act=spinzodiac]')
          };
        });
        if (!mInfo.hasWheel || !mInfo.hasPtr || !mInfo.hasSpin) {
          report(where, 'v5.2.2 zodiacWheel modal pre-spin wrong: ' + JSON.stringify(mInfo));
        }
      }
      await audit(page, where + ' v522-zodiac-modal-pre');
      await page.click('#ritual-modal [data-act=spinzodiac]');
      await page.waitForTimeout(180);
      await page.click('#ritual-modal [data-act=spinzodiac]');
      await page.waitForTimeout(450);
      let firstBuff = null;
      {
        const info = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          const respin = document.querySelector('#ritual-modal [data-act=respinzodiac]');
          const rb = respin && respin.getBoundingClientRect();
          return {
            buff: st.visit && st.visit.zodiacBuff,
            drama: st.drama,
            hasSpin: !!document.querySelector('#ritual-modal [data-act=spinzodiac]'),
            hasRespin: !!respin,
            respinW: rb ? Math.round(rb.width) : 0,
            respinH: rb ? Math.round(rb.height) : 0
          };
        });
        firstBuff = info.buff;
        if (!['venus', 'rahu', 'ketu'].includes(info.buff) || info.drama !== 20 || info.hasSpin || !info.hasRespin || info.respinW < 44 || info.respinH < 44) {
          report(where, 'v5.2.2 zodiacWheel modal post-spin wrong: ' + JSON.stringify(info));
        }
      }
      await audit(page, where + ' v522-zodiac-modal-post');
      await page.click('#ritual-modal [data-act=respinzodiac]');
      await page.waitForTimeout(210);
      await page.click('#ritual-modal [data-act=respinzodiac]');
      await page.waitForTimeout(450);
      {
        const info = await page.evaluate(() => {
          const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
          return {
            buff: st.visit && st.visit.zodiacBuff,
            drama: st.drama,
            respins: st.visit && st.visit.zodiacRespins,
            hasRespin: !!document.querySelector('#ritual-modal [data-act=respinzodiac]')
          };
        });
        if (!['venus', 'rahu', 'ketu'].includes(info.buff) || info.drama !== 23 || info.respins !== 1 || info.hasRespin) {
          report(where, 'v5.2.2 zodiacWheel respin wrong: ' + JSON.stringify({ firstBuff, info }));
        }
      }
      await audit(page, where + ' v522-zodiac-modal-respun');
      await page.click('#ritual-modal .ritual-done-btn');
      await page.waitForTimeout(100);
      await audit(page, where + ' v522-zodiac-table');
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
      await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('karmaClinic.meta')); m.hasSeenIntro = false; m.hasCompletedTutorial = false; localStorage.setItem('karmaClinic.meta', JSON.stringify(m)); localStorage.setItem('karmaClinic.meta.sig', window.KarmaEngine.signSavePayload('meta', m)); localStorage.removeItem('karmaClinic.save'); localStorage.removeItem('karmaClinic.save.sig'); });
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
      // ---- v5.3 checks: Client Codex, Oracle Mirror, Result Card puppet, Netizen Banter, old meta compat ----
      await checkV53CodexAndMirror(page, where, vname, lang);
      await ctx.close();
      process.stderr.write('[qa] done ' + where + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + 's)\n');
  }
  const jobs = [];
  for (const [vname, vp] of views) for (const lang of langs) if (!process.env.QA_ONLY || process.env.QA_ONLY === vname + '-' + lang) jobs.push([vname, vp, lang]); // QA_ONLY=short-en reruns a single view
  await Promise.all(jobs.map(([vname, vp, lang]) => runOne(vname, vp, lang)));
  // 6) narrow phone spot check: endless day 14, big money, full incense
  await Promise.all(langs.map(async (lang) => {
    const where = 'narrow-' + lang;
    const ctx = await newQaContext(browser, { width: 360, height: 640 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => report(where, 'page error: ' + e.message));
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-act=new]');
    await page.evaluate((l) => { const m = { metaVersion: 1, seals: {}, best: { day: 0, money: 0 }, lang: l, muted: false, hasSeenIntro: true, hasCompletedTutorial: true, seenVersion: '0.0' }; localStorage.setItem('karmaClinic.meta', JSON.stringify(m)); localStorage.setItem('karmaClinic.meta.sig', window.KarmaEngine.signSavePayload('meta', m)); }, lang);
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('#overlay [data-act=whatsnewok]', { timeout: 3000 }).catch(() => {});
    // returning player on an older version: "what's new" first, once
    if (!(await page.$('#overlay [data-act=whatsnewok]'))) report(where, "what's new sheet not shown to a returning player");
    await audit(page, where + ' whatsnew');
    await page.screenshot({ path: path.join(OUT, where + '_whatsnew.png') });
    await page.click('[data-act=whatsnewok]'); await page.waitForTimeout(80);
    // narrow 360x640 check for Transfer Save modal (Export + Import tabs)
    await page.click('[data-act=opentransfer]');
    await page.waitForSelector('#transfer-modal:not([hidden])');
    await audit(page, where + ' transfer-export');
    await page.click('#transfer-modal [data-act=transfertab][data-tab=import]');
    await page.waitForSelector('#transfer-input');
    await audit(page, where + ' transfer-import');
    await page.click('[data-act=closetransfer]');
    await page.waitForSelector('#transfer-modal[hidden]', { state: 'attached' });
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
    // v5.2.2 minigame narrow phone spot check: all 4 tools (table + Ritual Modal) on 360x640
    for (const [toolId, tier, extra] of [
      ['siamsee', 2, 's.visit.siamseeStick = null; s.visit.siamseeShakes = 0; s.visit.siamseeReshakes = 0; s.visit.siamseeSpilled = false;'],
      ['palmistry', 2, 's.visit.palmPicked = []; s.visit.palmWealth = false; s.visit.palmSpyChecked = false; s.visit.palmBudgetTier = null;'],
      ['candleBowl', 3, 's.visit.candleDrops = 0; s.visit.candleRuined = false; delete s.visit.zodiacBuff;'],
      ['zodiacWheel', 4, 's.visit.zodiacBuff = null; s.visit.zodiacSpins = 0; s.visit.zodiacRespins = 0;']
    ]) {
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = ' + tier + '; s.ownedTools = ["' + toolId + '"]; s.equippedTool = "' + toolId + '"; s.visit.flipped = [false,false,false]; s.visit.reading = null; s.visit.sale = null; ' + extra);
      await audit(page, where + ' v522-' + toolId + '-table');
      await page.click('#table [data-act=openritual]');
      await page.waitForTimeout(80);
      {
        const gOk = await page.evaluate(() => !!document.querySelector('#ritual-modal .ritual-guide-bar') && !!document.querySelector('#ritual-modal [data-act=togglequick]'));
        if (!gOk) report(where, 'narrow ritual guide bar or quick button missing for ' + toolId);
      }
      await audit(page, where + ' v522-' + toolId + '-modal');
      await page.click('#ritual-modal [data-act=closeritual]');
      await page.waitForTimeout(60);
    }
    // narrow 360x640 check for help modal with 4 ritual tools section
    await page.click('[data-act=help]');
    await page.waitForTimeout(80);
    await audit(page, where + ' help-360');
    await page.click('#overlay [data-act=help]');
    await page.waitForTimeout(60);
    // v5.3 narrow phone (360x640) spot check: Client Codex (3 tabs) + Oracle Mirror (4 slots)
    await forceState(page, 's.phase = "prep"; s.ending = null; s.tier = 2; s.money = 6000;');
    await page.click('[data-act=opencodex]');
    await page.waitForSelector('#codex-modal:not([hidden])');
    for (const tab of ['clients', 'titles', 'limited']) {
      await page.click('#codex-modal [data-act=codextab][data-tab=' + tab + ']');
      await page.waitForTimeout(50);
      await audit(page, where + ' v53-codex-' + tab);
    }
    await page.click('[data-act=closecodex]');
    await page.waitForSelector('#codex-modal[hidden]', { state: 'attached' });
    await page.click('[data-act=openmirror]');
    await page.waitForSelector('#mirror-modal:not([hidden])');
    for (const slot of ['hat', 'outfit', 'glasses', 'trinket']) {
      await page.click('#mirror-modal [data-act=mirrortab][data-slot=' + slot + ']');
      await page.waitForTimeout(50);
      await audit(page, where + ' v53-mirror-' + slot);
    }
    await page.click('[data-act=closemirror]');
    await page.waitForSelector('#mirror-modal[hidden]', { state: 'attached' });
    await ctx.close();
    process.stderr.write('[qa] done ' + where + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + 's)\n');
  }));
  // 7) v5.2.2 Interactive Motion checks (reducedMotion: 'no-preference') on 390x660
  const hasTag = (c, tag) => (c.clues || []).some((cl) => cl.tag === tag);
  const spyCust = (data.customers.find((c) => hasTag(c, 'spy')) || data.customers[0]).id;
  const richCust = (data.customers.find((c) => !hasTag(c, 'spy') && hasTag(c, 'rich') && (hasTag(c, 'gullible') || hasTag(c, 'believer'))) || data.customers[0]).id;
  const brokeCust = (data.customers.find((c) => !hasTag(c, 'spy') && hasTag(c, 'broke')) || data.customers[0]).id;
  const normalCust = (data.customers.find((c) => !hasTag(c, 'spy') && !hasTag(c, 'broke') && !(hasTag(c, 'rich') && (hasTag(c, 'gullible') || hasTag(c, 'believer')))) || data.customers[0]).id;
  async function tracePalmLine(page, lineId, opts) {
    const o = Object.assign({ offsetPx: 0, stopRatio: 1, sloppyMoves: 0 }, opts);
    const pts = await page.evaluate(({ id, stopRatio }) => {
      const svg = document.getElementById('palm-trace-svg');
      const g = svg && svg.querySelector('.palm-line-g[data-line="' + id + '"]');
      const prog = g && g.querySelector('.line-progress');
      if (!svg || !prog || !prog.getTotalLength) return null;
      const ctm = svg.getScreenCTM();
      const len = prog.getTotalLength();
      const out = [];
      const steps = 22;
      for (let i = 0; i <= Math.round(steps * stopRatio); i++) {
        const p = prog.getPointAtLength((len * i) / steps);
        const sp = svg.createSVGPoint();
        sp.x = p.x; sp.y = p.y;
        const sc = sp.matrixTransform(ctm);
        out.push({ x: sc.x, y: sc.y });
      }
      return out;
    }, { id: lineId, stopRatio: o.stopRatio });
    if (!pts || !pts.length) throw new Error('palm path missing for ' + lineId);
    await page.dispatchEvent('#palm-trace-svg .palm-line-g[data-line="' + lineId + '"]', 'pointerdown', {
      pointerId: 11, isPrimary: true, clientX: pts[0].x, clientY: pts[0].y, bubbles: true
    });
    for (let k = 0; k < o.sloppyMoves; k++) {
      await page.evaluate(({ x, y }) => window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 11, clientX: x, clientY: y })), {
        x: pts[0].x + (k % 2 ? o.offsetPx : -o.offsetPx),
        y: pts[0].y + o.offsetPx
      });
    }
    for (let i = 1; i < pts.length; i++) {
      await page.evaluate(({ x, y }) => window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 11, clientX: x, clientY: y })), pts[i]);
    }
    await page.evaluate(({ x, y }) => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 11, clientX: x, clientY: y })), pts[pts.length - 1]);
  }
  await Promise.all(langs.map(async (lang) => {
    const where = 'motion-' + lang;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 660 }, reducedMotion: 'no-preference' });
    await ctx.addInitScript(() => {
      const origReq = window.requestAnimationFrame.bind(window);
      const origCancel = window.cancelAnimationFrame.bind(window);
      const active = new Set();
      window.__qaRaf = { activeCount: () => active.size, ticks: 0 };
      window.requestAnimationFrame = (cb) => {
        const id = origReq((ts) => { active.delete(id); window.__qaRaf.ticks++; cb(ts); });
        active.add(id);
        return id;
      };
      window.cancelAnimationFrame = (id) => { active.delete(id); return origCancel(id); };
    });
    await ctx.route(/fonts\.googleapis\.com|fonts\.gstatic\.com/, (rt) => rt.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await ctx.route(/gc\.zgo\.at|goatcounter\.com|abacus\.jasoncameron\.dev/, (rt) => rt.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => report(where, 'page error: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') report(where, 'console error: ' + m.text()); });
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-act=new]');
    await page.evaluate(([l, ver]) => { const m = { metaVersion: 1, seals: {}, best: { day: 0, money: 0 }, lang: l, muted: true, hasSeenIntro: true, hasCompletedTutorial: true, seenVersion: ver, quickRitual: false }; localStorage.setItem('karmaClinic.meta', JSON.stringify(m)); localStorage.setItem('karmaClinic.meta.sig', window.KarmaEngine.signSavePayload('meta', m)); }, [lang, data.config.gameVersion]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.click('[data-act=new]');
    await page.waitForTimeout(200);
    // 7a) siamsee in modal: pointercancel resets, light (<30%) no-op, gold (30-78%) clean 1-shot, over (>78%) spill + reshake
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 20; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; s.visit.flipped = [false,false,false]; s.visit.siamseeStick = null; s.visit.siamseeShakes = 0; s.visit.siamseeReshakes = 0; s.visit.siamseeSpilled = false; s.visit.reading = null; s.visit.sale = null;');
    await page.click('#table [data-act=openritual]');
    await page.waitForTimeout(100);
    await page.dispatchEvent('#ritual-modal [data-act=shake]', 'pointerdown', { pointerId: 1, isPrimary: true, bubbles: true });
    await page.waitForTimeout(220);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 })));
    await page.waitForTimeout(100);
    {
      const info = await page.evaluate(() => {
        const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
        const fill = document.querySelector('#ritual-modal .siamsee-fill');
        const btn = document.querySelector('#ritual-modal [data-act=shake]');
        return { stick: st.visit.siamseeStick, fillW: fill ? fill.style.width : '', holding: !!(btn && btn.classList.contains('holding')) };
      });
      if (info.stick || info.fillW !== '0%' || info.holding) report(where, 'siamsee pointercancel did not reset: ' + JSON.stringify(info));
    }
    // light (<30%)
    await page.dispatchEvent('#ritual-modal [data-act=shake]', 'pointerdown', { pointerId: 2, isPrimary: true, bubbles: true });
    await page.waitForTimeout(100);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2 })));
    await page.waitForTimeout(100);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (st.visit.siamseeStick || st.drama !== 20) report(where, 'siamsee light shake opened or added drama: ' + JSON.stringify({ stick: st.visit.siamseeStick, drama: st.drama }));
    }
    // gold zone (30-78%)
    await page.dispatchEvent('#ritual-modal [data-act=shake]', 'pointerdown', { pointerId: 3, isPrimary: true, bubbles: true });
    await page.waitForTimeout(640);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 3 })));
    await page.waitForTimeout(120);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (!st.visit.siamseeStick || st.visit.siamseeSpilled || st.drama !== 20) {
        report(where, 'siamsee gold hold failed: ' + JSON.stringify({ stick: st.visit.siamseeStick, spilled: st.visit.siamseeSpilled, drama: st.drama }));
      }
    }
    await audit(page, where + ' siamsee-gold');
    // over zone (>78% -> spill +1% drama) + reshake in modal
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 20; s.ownedTools = ["siamsee"]; s.equippedTool = "siamsee"; s.visit.flipped = [false,false,false]; s.visit.siamseeStick = null; s.visit.siamseeShakes = 0; s.visit.siamseeReshakes = 0; s.visit.siamseeSpilled = false; s.visit.reading = null; s.visit.sale = null;');
    await page.click('#table [data-act=openritual]');
    await page.waitForTimeout(80);
    await page.dispatchEvent('#ritual-modal [data-act=shake]', 'pointerdown', { pointerId: 4, isPrimary: true, bubbles: true });
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 4 })));
    await page.waitForTimeout(120);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (!st.visit.siamseeStick || !st.visit.siamseeSpilled || st.drama !== 21) {
        report(where, 'siamsee spill hold failed: ' + JSON.stringify({ stick: st.visit.siamseeStick, spilled: st.visit.siamseeSpilled, drama: st.drama }));
      }
    }
    await page.click('#ritual-modal [data-act=reshake]');
    await page.waitForTimeout(100);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (st.visit.siamseeReshakes !== 1 || st.drama !== 23) report(where, 'siamsee modal reshake failed: ' + JSON.stringify({ reshakes: st.visit.siamseeReshakes, drama: st.drama }));
    }
    await page.click('#ritual-modal [data-act=closeritual]');
    await page.waitForTimeout(80);
    // 7b) palmistry Trace-the-Line: incomplete reset, clean fate/heart(spy)/wealth(1x,2x,4x), sloppy (+1% drama, no palmWealth/palmSpyChecked)
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 20; s.ownedTools = ["palmistry"]; s.equippedTool = "palmistry"; s.queue[s.queueIndex] = "' + spyCust + '"; s.visit.customerId = "' + spyCust + '"; s.visit.flipped = [false,false,false]; s.visit.palmPicked = []; s.visit.palmWealth = false; s.visit.palmSpyChecked = false; s.visit.palmSpyDetected = false; s.visit.palmBudgetTier = null; s.visit.palmSloppy = false; s.visit.cluesFound = []; s.visit.reading = null; s.visit.sale = null;');
    await page.click('#table [data-act=openritual]');
    await page.waitForTimeout(100);
    await tracePalmLine(page, 'fate', { stopRatio: 0.35 });
    await page.waitForTimeout(80);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if ((st.visit.palmPicked || []).length !== 0 || st.drama !== 20) report(where, 'palmistry incomplete trace recorded line: ' + JSON.stringify(st.visit.palmPicked));
    }
    await tracePalmLine(page, 'fate', { stopRatio: 1 });
    await page.waitForTimeout(80);
    await tracePalmLine(page, 'heart', { stopRatio: 1 });
    await page.waitForTimeout(100);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (!st.visit.flipped.every(Boolean) || !st.visit.palmSpyChecked || !st.visit.palmSpyDetected || st.drama !== 20) {
        report(where, 'palmistry clean spy trace failed: ' + JSON.stringify({ flipped: st.visit.flipped, spyChecked: st.visit.palmSpyChecked, spyDetected: st.visit.palmSpyDetected, drama: st.drama }));
      }
    }
    await audit(page, where + ' palm-spy-clean');
    // check budgetTier across 3 customer profiles + sloppy trace
    for (const [cid, expectedTier] of [[richCust, '4x'], [brokeCust, '1x'], [normalCust, '2x']]) {
      await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 20; s.ownedTools = ["palmistry"]; s.equippedTool = "palmistry"; s.queue[s.queueIndex] = "' + cid + '"; s.visit.customerId = "' + cid + '"; s.visit.flipped = [false,false,false]; s.visit.palmPicked = []; s.visit.palmWealth = false; s.visit.palmSpyChecked = false; s.visit.palmSpyDetected = false; s.visit.palmBudgetTier = null; s.visit.palmSloppy = false; s.visit.cluesFound = []; s.visit.reading = null; s.visit.sale = null;');
      await page.click('#table [data-act=openritual]');
      await page.waitForTimeout(80);
      await tracePalmLine(page, 'wealth', { stopRatio: 1 });
      await page.waitForTimeout(80);
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (st.visit.palmBudgetTier !== expectedTier || !st.visit.palmWealth) {
        report(where, 'palmistry budgetTier wrong for ' + cid + ': expected ' + expectedTier + ' got ' + JSON.stringify({ tier: st.visit.palmBudgetTier, wealth: st.visit.palmWealth }));
      }
      await page.click('#ritual-modal [data-act=closeritual]');
      await page.waitForTimeout(60);
    }
    // sloppy trace on wealth -> +1% drama, palmSloppy=true, palmWealth=false
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 2; s.drama = 20; s.ownedTools = ["palmistry"]; s.equippedTool = "palmistry"; s.queue[s.queueIndex] = "' + normalCust + '"; s.visit.customerId = "' + normalCust + '"; s.visit.flipped = [false,false,false]; s.visit.palmPicked = []; s.visit.palmWealth = false; s.visit.palmSpyChecked = false; s.visit.palmSloppy = false; s.visit.reading = null; s.visit.sale = null;');
    await page.click('#table [data-act=openritual]');
    await page.waitForTimeout(80);
    await tracePalmLine(page, 'wealth', { offsetPx: 55, sloppyMoves: 18, stopRatio: 1 });
    await page.waitForTimeout(100);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (!st.visit.palmSloppy || st.visit.palmWealth || st.drama !== 21) {
        report(where, 'palmistry sloppy trace failed: ' + JSON.stringify({ sloppy: st.visit.palmSloppy, wealth: st.visit.palmWealth, drama: st.drama }));
      }
    }
    await page.click('#ritual-modal [data-act=closeritual]');
    await page.waitForTimeout(60);
    // 7c) candleBowl top-down in modal: orbit tip moves via rAF, drop 1 safe, drop 2 hit, drop 3 miss (+6% drama + bad + ruined)
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 3; s.drama = 20; s.ownedTools = ["candleBowl"]; s.equippedTool = "candleBowl"; s.visit.flipped = [false,false,false]; s.visit.candleDrops = 0; s.visit.candleRuined = false; s.visit.reading = null; s.visit.sale = null;');
    await page.click('#table [data-act=openritual]');
    await page.waitForTimeout(80);
    const tip1 = await page.$eval('#ritual-modal .candle-orbit-tip', (el) => el.getAttribute('cx') + ',' + el.getAttribute('cy'));
    await page.waitForTimeout(130);
    const tip2 = await page.$eval('#ritual-modal .candle-orbit-tip', (el) => el.getAttribute('cx') + ',' + el.getAttribute('cy'));
    if (tip1 === tip2) report(where, 'candleBowl orbit tip did not move via rAF (' + tip1 + ')');
    await page.click('#ritual-modal [data-act=dripcandle]');
    await page.waitForTimeout(100);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (st.visit.candleDrops !== 1 || st.visit.candleRuined) report(where, 'candleBowl drop 1 failed: ' + JSON.stringify(st.visit));
    }
    // Wait until tip is inside ring (r <= 36 for drop 2 where targetR = 40)
    await page.waitForFunction(() => {
      const tip = document.querySelector('#ritual-modal .candle-orbit-tip');
      if (!tip) return false;
      const dx = parseFloat(tip.getAttribute('cx')) - 120;
      const dy = (parseFloat(tip.getAttribute('cy')) - 120) / 0.85;
      return Math.hypot(dx, dy) <= 34;
    }, null, { timeout: 5000 });
    await page.click('#ritual-modal [data-act=dripcandle]');
    await page.waitForTimeout(100);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (st.visit.candleDrops !== 2 || st.visit.candleRuined || st.drama !== 20) report(where, 'candleBowl drop 2 hit failed: ' + JSON.stringify({ drops: st.visit.candleDrops, ruined: st.visit.candleRuined, drama: st.drama }));
    }
    // Wait until tip is outside ring (dist > 34 for drop 3 where targetR = 25) -> ruined +6% drama + bad
    await page.waitForFunction(() => {
      const tip = document.querySelector('#ritual-modal .candle-orbit-tip');
      if (!tip) return false;
      const dx = parseFloat(tip.getAttribute('cx')) - 120;
      const dy = (parseFloat(tip.getAttribute('cy')) - 120) / 0.85;
      return Math.hypot(dx, dy) >= 42;
    }, null, { timeout: 5000 });
    await page.click('#ritual-modal [data-act=dripcandle]');
    await page.waitForTimeout(120);
    {
      const st = await page.evaluate(() => JSON.parse(localStorage.getItem('karmaClinic.save')));
      if (!st.visit.candleRuined || st.drama !== 26 || st.visit.fortune !== 'bad') {
        report(where, 'candleBowl drop 3 miss did not ruin: ' + JSON.stringify({ ruined: st.visit.candleRuined, drama: st.drama, fortune: st.visit.fortune }));
      }
    }
    await audit(page, where + ' candle-ruined-modal');
    await page.click('#ritual-modal [data-act=closeritual]');
    await page.waitForTimeout(80);
    // 7d) zodiacWheel in modal: spin -> disc rotates -> brake -> angle matches buff 100% + force-spin (respin)
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 4; s.drama = 20; s.ownedTools = ["zodiacWheel"]; s.equippedTool = "zodiacWheel"; s.visit.flipped = [false,false,false]; s.visit.zodiacBuff = null; s.visit.zodiacSpins = 0; s.visit.zodiacRespins = 0; s.visit.reading = null; s.visit.sale = null;');
    await page.click('#table [data-act=openritual]');
    await page.waitForTimeout(80);
    await page.click('#ritual-modal [data-act=spinzodiac]');
    await page.waitForTimeout(180);
    const spinCheck = await page.evaluate(() => {
      const btn = document.querySelector('#ritual-modal [data-act=spinzodiac]');
      const disc = document.querySelector('#ritual-modal .zodiac-disc');
      return { live: !!(btn && btn.classList.contains('spinning-live')), tf: disc ? disc.style.transform : '' };
    });
    if (!spinCheck.live || !spinCheck.tf || spinCheck.tf === 'rotate(0.0deg)') report(where, 'zodiacWheel did not start spinning: ' + JSON.stringify(spinCheck));
    await page.click('#ritual-modal [data-act=spinzodiac]');
    await page.waitForTimeout(480);
    {
      const res = await page.evaluate(() => {
        const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
        const disc = document.querySelector('#ritual-modal .zodiac-disc');
        const m = disc && disc.style.transform.match(/rotate\(([-\d.]+)deg\)/);
        const deg = m ? parseFloat(m[1]) : NaN;
        const sec = ((360 - (deg % 360)) + 360) % 360;
        const expected = sec < 120 ? 'venus' : (sec < 240 ? 'rahu' : 'ketu');
        return { buff: st.visit.zodiacBuff, expected, deg };
      });
      if (!res.buff || res.buff !== res.expected) report(where, 'zodiacWheel stopped angle mismatch: ' + JSON.stringify(res));
    }
    await audit(page, where + ' zodiac-braked');
    // Force-spin (respin) inside modal
    await page.click('#ritual-modal [data-act=respinzodiac]');
    await page.waitForTimeout(160);
    await page.click('#ritual-modal [data-act=respinzodiac]');
    await page.waitForTimeout(480);
    {
      const res = await page.evaluate(() => {
        const st = JSON.parse(localStorage.getItem('karmaClinic.save'));
        const disc = document.querySelector('#ritual-modal .zodiac-disc');
        const m = disc && disc.style.transform.match(/rotate\(([-\d.]+)deg\)/);
        const deg = m ? parseFloat(m[1]) : NaN;
        const sec = ((360 - (deg % 360)) + 360) % 360;
        const expected = sec < 120 ? 'venus' : (sec < 240 ? 'rahu' : 'ketu');
        return { buff: st.visit.zodiacBuff, expected, respins: st.visit.zodiacRespins };
      });
      if (res.respins !== 1 || res.buff !== res.expected) report(where, 'zodiacWheel force-spin mismatch: ' + JSON.stringify(res));
    }
    await page.click('#ritual-modal [data-act=closeritual]');
    await page.waitForTimeout(80);
    // 7e) rAF cleanup check: close modal mid-spin & mid-candle + switch language mid-modal
    await forceState(page, 's.phase = "consult"; s.ending = null; s.tier = 4; s.drama = 20; s.ownedTools = ["zodiacWheel"]; s.equippedTool = "zodiacWheel"; s.visit.flipped = [false,false,false]; s.visit.zodiacBuff = null; s.visit.zodiacSpins = 0; s.visit.zodiacRespins = 0; s.visit.reading = null; s.visit.sale = null;');
    await page.click('#table [data-act=openritual]');
    await page.waitForTimeout(60);
    await page.click('#ritual-modal [data-act=spinzodiac]');
    await page.waitForTimeout(120);
    // switch language mid-spin (via HUD button) -> must not leak rAF
    await page.$eval('#hud [data-act=lang]', (b) => b.click());
    await page.waitForTimeout(100);
    await page.click('#ritual-modal [data-act=closeritual]');
    await page.waitForTimeout(120);
    const rafAfterClose = await page.evaluate(async () => {
      const t1 = window.__qaRaf.ticks;
      await new Promise((r) => setTimeout(r, 220));
      return { active: window.__qaRaf.activeCount(), delta: window.__qaRaf.ticks - t1, buff: JSON.parse(localStorage.getItem('karmaClinic.save')).visit.zodiacBuff };
    });
    if (rafAfterClose.active !== 0 || rafAfterClose.delta !== 0 || rafAfterClose.buff) {
      report(where, 'zodiacWheel mid-spin close/lang leaked rAF or state: ' + JSON.stringify(rafAfterClose));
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
