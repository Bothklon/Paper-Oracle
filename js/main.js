/*
 * Karma Clinic — glue: loads data, routes taps to the engine, saves to localStorage.
 */
(function () {
  'use strict';
  // Run save (wiped on a new run / when its saveVersion is outdated) and
  // meta progress (seals, endless records, language, sound) that survives runs.
  const SAVE_KEY = 'karmaClinic.save';
  const META_KEY = 'karmaClinic.meta';
  const LEGACY_KEYS = ['karmaClinic.save.v1'];
  const LEGACY_PREFS = 'karmaClinic.prefs.v1';
  const app = document.getElementById('app');
  const audio = window.KarmaAudio;

  const safe = (fn, fallback) => { try { return fn(); } catch (e) { return fallback; } };

  const store = {
    get: (k) => safe(() => JSON.parse(localStorage.getItem(k)), null),
    set: (k, v) => safe(() => localStorage.setItem(k, JSON.stringify(v))),
    del: (k) => safe(() => localStorage.removeItem(k))
  };

  /** Meta progress, migrated from the old prefs key on first run. */
  function loadMeta() {
    let m = store.get(META_KEY);
    if (!m || typeof m !== 'object' || m.metaVersion !== 1) {
      const old = store.get(LEGACY_PREFS) || {};
      m = { metaVersion: 1, seals: {}, best: { day: 0, money: 0 }, lang: old.lang, muted: !!old.muted };
    }
    m.seals = m.seals && typeof m.seals === 'object' ? m.seals : {};
    m.best = m.best && typeof m.best === 'object' ? m.best : { day: 0, money: 0 };
    m.hasSeenIntro = !!m.hasSeenIntro;
    m.hasCompletedTutorial = !!m.hasCompletedTutorial;
    const cx = (m.codex && typeof m.codex === 'object') ? m.codex : {};
    m.codex = {
      customersMet: (cx.customersMet && typeof cx.customersMet === 'object') ? cx.customersMet : {},
      highestStage: (cx.highestStage && typeof cx.highestStage === 'object') ? cx.highestStage : {},
      limitedBought: (cx.limitedBought && typeof cx.limitedBought === 'object') ? cx.limitedBought : {},
      epithets: (cx.epithets && typeof cx.epithets === 'object') ? cx.epithets : {}
    };
    return m;
  }

  async function boot() {
    let data;
    try {
      if (window.__GAME_DATA__) {
        data = window.__GAME_DATA__;
      } else {
        const res = await fetch('data/game_data.json', { cache: 'no-cache' });
        data = await res.json();
      }
    } catch (e) {
      document.getElementById('table').innerHTML =
        '<p class="hint">โหลดข้อมูลเกมไม่ได้ — เปิดผ่านเว็บเซิร์ฟเวอร์ (GitHub Pages / npx serve)<br>Could not load game data — serve this folder over HTTP.</p>';
      return;
    }

    /** Clipboard with a fallback for in-app browsers that block navigator.clipboard. */
    async function copyText(text) {
      try {
        if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
      } catch (e) { /* fall through */ }
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e) { return false; }
    }

    const eng = window.KarmaEngine.createEngine(data);
    const ui = window.KarmaUI.createUI(app, eng, data);

    /** The run save, or null. An outdated/broken save is cleared quietly. */
    function loadSave() {
      LEGACY_KEYS.forEach((k) => { if (safe(() => localStorage.getItem(k), null) !== null) store.del(k); });
      const s = store.get(SAVE_KEY);
      if (s === null) return null;
      if (eng.isCompatible(s)) return s;
      store.del(SAVE_KEY);
      return null;
    }

    const meta = loadMeta();
    eng.ensureOracleMeta(meta); // v5.3: optional meta.oracle (older metas get the default look)
    // v5.3 sounds arrive in phase 2: call them when present, else a stock paper/bell cue.
    const sfx = audio;
    const cue = (name, fallback) => {
      if (typeof sfx[name] === 'function') sfx[name]?.();
      else if (fallback) audio.play(fallback);
    };
    ui.lang = meta.lang === 'en' ? 'en' : 'th';
    ui.muted = !!meta.muted;
    audio.setMuted(ui.muted);
    document.documentElement.lang = ui.lang;

    let state = null;
    let onTitle = true;
    let busy = false;
    let newSeal = null;
    let freshTimer = null;

    const saveMeta = () => { meta.lang = ui.lang; meta.muted = ui.muted; store.set(META_KEY, meta); };
    // Migrate old prefs into meta before dropping them, so lang/sound survive a close on the title.
    if (safe(() => localStorage.getItem(LEGACY_PREFS), null) !== null) { saveMeta(); store.del(LEGACY_PREFS); }

    /**
     * Tutorial step (1-5) for the first visit of day 1, or 0. Derived from the
     * game state every time, so it can never get stuck on a step.
     */
    function tutorialStep() {
      if (meta.hasCompletedTutorial || !state || onTitle) return 0;
      if (state.day !== 1 || state.queueIndex !== 0 || !state.visit) return 0;
      const v = state.visit;
      if (state.phase === 'consult') {
        if (!v.flipped.every(Boolean)) return 1;
        return v.cluesFound.length ? 3 : 2;
      }
      if (state.phase === 'pitch') return 4;
      if (state.phase === 'upsell') return 5;
      return 0;
    }
    /** The first visit is over (or skipped): never coach again. */
    function finishTutorialIfDone() {
      if (meta.hasCompletedTutorial || !state || onTitle) return;
      const firstVisit = state.day === 1 && state.queueIndex === 0 && ['consult', 'pitch', 'upsell', 'bribe'].indexOf(state.phase) !== -1;
      if (!firstVisit) { meta.hasCompletedTutorial = true; saveMeta(); }
    }
    function newRun() {
      store.del(SAVE_KEY);
      state = eng.newGame();
      onTitle = false; newSeal = null; ui.cardUrl = null; ui.eventModal = false; ui.codexOpen = false; ui.mirrorOpen = false;
      if (!meta.hasCompletedTutorial) eng.seatTutorialCustomer(state);
      if (!meta.hasSeenIntro) ui.comic = 1;
      countOnce('started');
    }
    /** Record seals + endless bests + codex; remembers which seal is new for the ending sheet. */
    function track() {
      if (!state) return;
      const lookBefore = eng.oracleUnlockedIds(meta);
      if (state.phase === 'ended' && state.ending && !meta.seals[state.ending]) { meta.seals[state.ending] = true; newSeal = state.ending; }
      if (state.phase === 'ended' && state.ending) countOnce('finished');
      if (state.endless) {
        meta.best.day = Math.max(meta.best.day || 0, state.day);
        meta.best.money = Math.max(meta.best.money || 0, state.money);
      }
      eng.updateCodex(meta, state);
      announceNewLooks(lookBefore);
      saveMeta();
    }
    /** A seal / title / codex milestone opened a Mirror look: chime + toast (bought looks are announced by the shop). */
    function announceNewLooks(before) {
      const fresh = eng.oracleUnlockedIds(meta).filter((id) => before.indexOf(id) === -1 && eng.oracleItemCost(id) === null);
      if (!fresh.length) return;
      cue('cosmeticUnlock', 'bell');
      ui.showToast(ui.t('mirrorUnlockToast').replace('{name}', fresh.map((id) => ui.L(eng.oracleItems[id].name)).join(', ')));
    }
    const save = () => { if (state) { store.set(SAVE_KEY, state); finishTutorialIfDone(); track(); } };
    const savePrefs = saveMeta;

    function draw() {
      if (onTitle) { stopMinigames(); ui.render(null, { title: true, hasSave: !!loadSave(), meta }); return; }
      const r = ui.render(state, { meta, newSeal: state.phase === 'ended' ? newSeal : null, coachStep: tutorialStep() });
      if (r.entered) audio.play('chime');
      syncMinigames();
      // the puppet slides in / cards settle: re-place the coach marks once they land
      clearTimeout(coachTimer);
      if (tutorialStep()) coachTimer = setTimeout(() => ui.renderCoach(tutorialStep()), 800);
    }
    let coachTimer = null;

    // ---------- 4-table interactive mini-games ----------
    const isQuick = () => false;
    const mg = {
      visitKey: null,
      siamseeRaf: 0, siamseeActive: false, siamseePower: 0, siamseeJustHeld: false,
      palmTrace: null,
      candleRaf: 0, candleT: 0, candleDist: 0, candleLast: 0,
      zodiacRaf: 0, zodiacActive: false, zodiacBraking: false, zodiacRespin: false,
      zodiacAngle: 0, zodiacSpeed: 0, zodiacLast: 0, zodiacTickSector: -1, zodiacBrakeStart: 0, zodiacBrakeSpeed: 0
    };

    function stopMinigames() {
      if (mg.siamseeRaf) { cancelAnimationFrame(mg.siamseeRaf); mg.siamseeRaf = 0; }
      mg.siamseeActive = false;
      mg.palmTrace = null;
      if (mg.candleRaf) { cancelAnimationFrame(mg.candleRaf); mg.candleRaf = 0; }
      if (mg.zodiacRaf) { cancelAnimationFrame(mg.zodiacRaf); mg.zodiacRaf = 0; }
      mg.zodiacActive = false; mg.zodiacBraking = false;
    }

    function syncMinigames() {
      if (!state || state.phase !== 'consult' || !state.visit || !ui.ritualOpen) {
        stopMinigames();
        if (!state || state.phase !== 'consult') mg.visitKey = null;
        return;
      }
      if (mg.visitKey !== ui.visitKey) {
        stopMinigames();
        mg.visitKey = ui.visitKey;
        mg.candleT = 0; mg.candleDist = 0;
      }
      const v = state.visit;
      // Init palm trace dash lengths
      if (state.equippedTool === 'palmistry') {
        app.querySelectorAll('#palm-trace-svg .palm-line-g').forEach((g) => {
          const prog = g.querySelector('.line-progress');
          if (!prog || !prog.getTotalLength) return;
          const len = prog.getTotalLength();
          prog.style.strokeDasharray = String(len);
          prog.style.strokeDashoffset = g.classList.contains('done') ? '0' : String(len);
        });
      }
      const needCandle = state.equippedTool === 'candleBowl' && !v.candleRuined && (v.candleDrops || 0) < 3 && !isQuick();
      if (needCandle && !mg.candleRaf) {
        mg.candleLast = performance.now();
        const stepCandle = (now) => {
          if (!ui.ritualOpen || !state || state.phase !== 'consult' || state.equippedTool !== 'candleBowl' || !state.visit || state.visit.candleRuined || (state.visit.candleDrops || 0) >= 3) {
            mg.candleRaf = 0;
            return;
          }
          const dt = Math.min(0.05, (now - mg.candleLast) / 1000);
          mg.candleLast = now;
          const drops = state.visit.candleDrops || 0;
          const spd = drops === 0 ? 1.8 : (drops === 1 ? 2.7 : 3.7);
          mg.candleT += dt * spd;
          const dist = 10 + 66 * (0.5 + 0.5 * Math.sin(mg.candleT));
          mg.candleDist = dist;
          const cx = 120 + Math.cos(mg.candleT * 0.85) * dist;
          const cy = 120 + Math.sin(mg.candleT * 0.85) * dist * 0.85;
          const tip = app.querySelector('.candle-orbit-tip');
          if (tip) { tip.setAttribute('cx', cx.toFixed(1)); tip.setAttribute('cy', cy.toFixed(1)); }
          mg.candleRaf = requestAnimationFrame(stepCandle);
        };
        mg.candleRaf = requestAnimationFrame(stepCandle);
      } else if (!needCandle && mg.candleRaf) {
        cancelAnimationFrame(mg.candleRaf);
        mg.candleRaf = 0;
      }
    }

    function startPalmTrace(e, g) {
      if (!state || state.phase !== 'consult' || state.equippedTool !== 'palmistry' || !state.visit) return;
      const id = g.dataset.line;
      const picked = state.visit.palmPicked || [];
      if (picked.indexOf(id) !== -1 || picked.length >= 2) return;
      if (isQuick()) {
        const before = snap();
        const res = eng.readPalmLine(state, id, { quality: 'clean' });
        if (res) { audio.play('palmOpen'); save(); draw(); feedback(before); }
        return;
      }
      const svg = document.getElementById('palm-trace-svg');
      const prog = g.querySelector('.line-progress');
      if (!svg || !prog || !prog.getTotalLength) return;
      e.preventDefault();
      audio.unlock();
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const len = prog.getTotalLength();
      const pts = [];
      for (let i = 0; i <= 20; i++) {
        const pt = prog.getPointAtLength((len * i) / 20);
        pts.push({ x: pt.x, y: pt.y });
      }
      mg.palmTrace = { id, svg, prog, len, pts, maxIdx: 0, offCount: 0, moves: 0 };
      audio.play('zodiacTick');

      const onMove = (ev) => {
        if (!mg.palmTrace) return;
        let px, py;
        const ctm = mg.palmTrace.svg.getScreenCTM && mg.palmTrace.svg.getScreenCTM();
        if (ctm && mg.palmTrace.svg.createSVGPoint) {
          const pt = mg.palmTrace.svg.createSVGPoint();
          pt.x = ev.clientX; pt.y = ev.clientY;
          const loc = pt.matrixTransform(ctm.inverse());
          px = loc.x; py = loc.y;
        } else {
          const r = mg.palmTrace.svg.getBoundingClientRect();
          px = ((ev.clientX - r.left) / r.width) * 260;
          py = ((ev.clientY - r.top) / r.height) * 280;
        }
        mg.palmTrace.moves += 1;
        let bestIdx = mg.palmTrace.maxIdx;
        let bestDist = Infinity;
        for (let i = Math.max(0, mg.palmTrace.maxIdx - 2); i <= Math.min(mg.palmTrace.pts.length - 1, mg.palmTrace.maxIdx + 5); i++) {
          const d = Math.hypot(px - mg.palmTrace.pts[i].x, py - mg.palmTrace.pts[i].y);
          if (d < bestDist) { bestDist = d; bestIdx = i; }
        }
        if (bestDist <= 30) {
          if (bestIdx > mg.palmTrace.maxIdx) {
            mg.palmTrace.maxIdx = bestIdx;
            const pct = mg.palmTrace.maxIdx / (mg.palmTrace.pts.length - 1);
            mg.palmTrace.prog.style.strokeDashoffset = String(mg.palmTrace.len * (1 - pct));
            if (mg.palmTrace.maxIdx >= mg.palmTrace.pts.length - 2) {
              const clean = mg.palmTrace.offCount <= Math.max(5, mg.palmTrace.moves * 0.35);
              const lineId = mg.palmTrace.id;
              cleanup();
              const before = snap();
              const res = eng.readPalmLine(state, lineId, { quality: clean ? 'clean' : 'sloppy' });
              if (res) {
                audio.play(clean ? 'palmOpen' : 'dramaAlert');
                if (!clean) ui.showToast(ui.t('palmSloppyToast'), true);
                save(); draw(); feedback(before);
              }
            }
          }
        } else {
          mg.palmTrace.offCount += 1;
        }
      };
      const onEnd = () => {
        if (mg.palmTrace) mg.palmTrace.prog.style.strokeDashoffset = String(mg.palmTrace.len);
        cleanup();
      };
      const cleanup = () => {
        mg.palmTrace = null;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd, { once: true });
      window.addEventListener('pointercancel', onEnd, { once: true });
    }

    function startSiamseeHold(btn) {
      if (mg.siamseeActive || !state || state.phase !== 'consult' || state.equippedTool !== 'siamsee' || !state.visit || state.visit.siamseeStick) return;
      audio.unlock();
      mg.siamseeActive = true;
      mg.siamseePower = 0;
      btn.classList.add('holding');
      const stage = btn.closest('.siamsee-stage');
      if (stage) stage.classList.add('holding');
      let last = performance.now();
      let lastTick = 0;
      const tick = (now) => {
        if (!mg.siamseeActive) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        mg.siamseePower = Math.min(100, mg.siamseePower + dt * 78);
        const fill = app.querySelector('.siamsee-fill');
        if (fill) fill.style.width = mg.siamseePower.toFixed(1) + '%';
        if (now - lastTick > 160) { lastTick = now; audio.play('zodiacTick'); }
        mg.siamseeRaf = requestAnimationFrame(tick);
      };
      mg.siamseeRaf = requestAnimationFrame(tick);

      const finish = (cancelled) => {
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        if (!mg.siamseeActive) return;
        mg.siamseeActive = false;
        if (mg.siamseeRaf) { cancelAnimationFrame(mg.siamseeRaf); mg.siamseeRaf = 0; }
        btn.classList.remove('holding');
        if (stage) stage.classList.remove('holding');
        mg.siamseeJustHeld = true;
        setTimeout(() => { mg.siamseeJustHeld = false; }, 60);
        if (cancelled || !state || state.phase !== 'consult') {
          const fill = app.querySelector('.siamsee-fill');
          if (fill) fill.style.width = '0%';
          return;
        }
        const before = snap();
        const res = eng.shakeSiamsee(state, { power: Math.round(mg.siamseePower) });
        if (!res) return;
        if (res.outcome === 'light') {
          const fill = app.querySelector('.siamsee-fill');
          if (fill) fill.style.width = '0%';
          ui.showToast(ui.t('siamseeTooLight'), false);
          return;
        }
        ui.local.shook = Date.now();
        if (res.outcome === 'spill') {
          audio.play('dramaAlert');
          ui.showToast(ui.t('siamseeSpillToast'), true);
        } else {
          audio.play('siamseeShake');
          ui.showToast(ui.t('siamseePerfect'), false);
        }
        save();
        draw();
        feedback(before);
      };
      const onUp = () => finish(false);
      const onCancel = () => finish(true);
      window.addEventListener('pointerup', onUp, { once: true });
      window.addEventListener('pointercancel', onCancel, { once: true });
    }

    function zodiacSectorBuff(angle) {
      const sector = ((360 - (angle % 360)) + 360) % 360;
      if (sector < 120) return 'venus';
      if (sector < 240) return 'rahu';
      return 'ketu';
    }

    function startOrStopZodiac(b, isRespin) {
      if (!state || state.phase !== 'consult' || state.equippedTool !== 'zodiacWheel') return;
      if (isQuick()) {
        const buff = isRespin ? eng.respinZodiac(state) : eng.spinZodiac(state);
        if (buff) { audio.play('zodiacSpin'); ui.local.spun = Date.now(); ui.fx.confettiAt(b); }
        return;
      }
      if (!mg.zodiacActive) {
        mg.zodiacActive = true;
        mg.zodiacBraking = false;
        mg.zodiacRespin = isRespin;
        mg.zodiacAngle = ui.local.zodiacAngle || 0;
        mg.zodiacSpeed = isRespin ? 540 : 360;
        mg.zodiacLast = performance.now();
        mg.zodiacTickSector = Math.floor(mg.zodiacAngle / 60);
        b.classList.add('spinning-live');
        const lbl = b.querySelector('span') || b;
        lbl.textContent = ui.t(isRespin ? 'zodiacRespinStopBtn' : 'zodiacStopBtn');
        const stepZodiac = (now) => {
          if (!mg.zodiacActive || !state || state.phase !== 'consult' || state.equippedTool !== 'zodiacWheel') {
            mg.zodiacRaf = 0; mg.zodiacActive = false; mg.zodiacBraking = false;
            return;
          }
          const dt = Math.min(0.05, (now - mg.zodiacLast) / 1000);
          mg.zodiacLast = now;
          if (mg.zodiacBraking) {
            const t = Math.min(1, (now - mg.zodiacBrakeStart) / 300);
            mg.zodiacSpeed = mg.zodiacBrakeSpeed * (1 - t);
            mg.zodiacAngle = (mg.zodiacAngle + mg.zodiacSpeed * dt) % 360;
            const disc = app.querySelector('.zodiac-disc');
            if (disc) disc.style.transform = 'rotate(' + mg.zodiacAngle.toFixed(1) + 'deg)';
            if (t >= 1) {
              mg.zodiacRaf = 0; mg.zodiacActive = false; mg.zodiacBraking = false;
              ui.local.zodiacAngle = mg.zodiacAngle;
              const buff = zodiacSectorBuff(mg.zodiacAngle);
              const before = snap();
              const res = mg.zodiacRespin ? eng.respinZodiac(state, { buff }) : eng.spinZodiac(state, { buff });
              if (res) {
                audio.play('zodiacSpin');
                ui.local.spun = Date.now();
                save();
                draw();
                feedback(before);
              }
              return;
            }
          } else {
            mg.zodiacAngle = (mg.zodiacAngle + mg.zodiacSpeed * dt) % 360;
            const sec = Math.floor(mg.zodiacAngle / 60);
            if (sec !== mg.zodiacTickSector) {
              mg.zodiacTickSector = sec;
              audio.play('zodiacTick');
              const ptr = app.querySelector('.ritual-wheel-pointer');
              if (ptr) { ptr.classList.remove('tick'); void ptr.offsetWidth; ptr.classList.add('tick'); }
            }
            const disc = app.querySelector('.zodiac-disc');
            if (disc) disc.style.transform = 'rotate(' + mg.zodiacAngle.toFixed(1) + 'deg)';
          }
          mg.zodiacRaf = requestAnimationFrame(stepZodiac);
        };
        mg.zodiacRaf = requestAnimationFrame(stepZodiac);
      } else if (!mg.zodiacBraking) {
        mg.zodiacBraking = true;
        mg.zodiacBrakeStart = performance.now();
        mg.zodiacBrakeSpeed = mg.zodiacSpeed;
      }
    }
    // ---------- update notices ----------
    const VERSION = data.config.gameVersion || '';
    // brand-new players have nothing to compare against: start them on this version silently
    if (!meta.seenVersion && !meta.hasSeenIntro && !Object.keys(meta.seals).length) { meta.seenVersion = VERSION; saveMeta(); }
    if (data.whatsNew && meta.seenVersion !== VERSION) ui.whatsNew = true;
    /** Ask the server which build is live; show the reload strip if it is not this one. */
    let updateShown = false;
    async function checkForUpdate() {
      if (updateShown || !VERSION || location.protocol === 'file:') return;
      try {
        const res = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
        if (!res.ok) return;
        const v = (await res.json()).version;
        if (v && v !== VERSION) { updateShown = true; ui.showUpdateBar(true); }
      } catch (e) { /* offline or blocked: try again next time */ }
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });
    setInterval(checkForUpdate, 10 * 60 * 1000);
    setTimeout(checkForUpdate, 3000);

    window.addEventListener('resize', () => { if (!onTitle) ui.renderCoach(tutorialStep()); });

    function morningNotes() {
      if (!state.morning.length) return;
      const parts = state.morning.map((m) => {
        if (m.type === 'event') {
          const ev = eng.events[m.eventId];
          return ev ? ui.t('eventToast').replace('{name}', ui.L(ev.name)).replace('{desc}', ui.L(ev.desc)) : '';
        }
        if (m.type === 'extraCustomer') return ui.t('adsToast');
        if (m.type === 'lookout') return m.spies > 0 ? ui.t('lookoutSpyToast').replace('{n}', m.spies) : ui.t('lookoutClearToast');
        return m.type === 'blessing' ? ui.t('blessedToast') : ui.t('reviewToast');
      }).filter(Boolean);
      if (!parts.length) return;
      ui.showToast(parts.join(' · '), state.morning.some((m) => m.type === 'badReview' || (m.type === 'lookout' && m.spies > 0)));
    }

    const snap = () => ({ money: state.money, drama: state.drama, rep: state.rep });
    /** Sounds + HUD feedback after any state change, run after the redraw. */
    function feedback(before) {
      if (!state || !before) return;
      if (state.money > before.money) audio.play('coin');
      if (state.phase === 'bribe' || (state.ending === 'exposed' && state.phase === 'ended')) { audio.play('dramaAlert'); ui.fx.bumpHud('alarm'); }
      else if (state.drama - before.drama >= 10) ui.fx.bumpHud('alarm');
      else if (state.money !== before.money || state.rep !== before.rep) ui.fx.bumpHud('bump');
      if (before.drama < 75 && state.drama >= 75 && state.phase !== 'ended' && state.phase !== 'bribe') ui.showToast(ui.t('dramaWarnToast'), true);
    }

    const actions = {
      lang() { ui.lang = ui.lang === 'th' ? 'en' : 'th'; document.documentElement.lang = ui.lang; stopMinigames(); savePrefs(); },
      setlang(b) { ui.lang = b.dataset.l; document.documentElement.lang = ui.lang; stopMinigames(); savePrefs(); },
      sound() { ui.muted = !ui.muted; audio.setMuted(ui.muted); savePrefs(); },
      boost(b) { if (eng.buyBoost(state, b.dataset.id)) audio.play(b.dataset.id === 'charity' ? 'bell' : 'paperFlip'); },
      buytool(b) { if (eng.buyTool(state, b.dataset.id)) audio.play('bell'); },
      equiptool(b) { if (eng.equipTool(state, b.dataset.id)) audio.play('paperFlip'); },
      shake() {
        if (mg.siamseeJustHeld) return;
        const res = eng.shakeSiamsee(state);
        if (res && res.outcome !== 'light') { audio.play('siamseeShake'); ui.local.shook = Date.now(); }
      },
      reshake() { if (eng.reshakeSiamsee(state)) { audio.play('siamseeShake'); ui.local.shook = Date.now(); } },
      palmclue(b) {
        const clue = eng.usePalmistry(state);
        if (!clue) return;
        audio.play('palmOpen');
        ui.fx.confettiAt(b);
        clearTimeout(freshTimer);
        const vk = ui.visitKey;
        ui.local.fresh = clue.id;
        freshTimer = setTimeout(() => {
          if (ui.visitKey === vk && ui.local.fresh === clue.id) {
            ui.local.fresh = null;
            if (!onTitle) draw();
          }
        }, 2600);
      },
      palmline(b) {
        const res = eng.readPalmLine(state, b.dataset.line);
        if (!res) return;
        audio.play('palmOpen');
        ui.fx.confettiAt(b);
        if (res.line === 'heart' && res.clue) {
          clearTimeout(freshTimer);
          const vk = ui.visitKey;
          ui.local.fresh = res.clue.id;
          freshTimer = setTimeout(() => {
            if (ui.visitKey === vk && ui.local.fresh === res.clue.id) {
              ui.local.fresh = null;
              if (!onTitle) draw();
            }
          }, 2600);
        }
      },
      openritual() { ui.ritualOpen = true; audio.play('paperFlip'); },
      closeritual() { ui.ritualOpen = false; stopMinigames(); audio.play('paperFlip'); },
      dripcandle(b) {
        const drops = (state && state.visit && state.visit.candleDrops) || 0;
        let opts = undefined;
        if (!isQuick()) {
          const targetR = drops === 0 ? 58 : (drops === 1 ? 40 : 25);
          const hit = drops === 0 ? true : (mg.candleDist <= targetR);
          opts = { hit };
        }
        const res = eng.dripCandle(state, opts);
        if (!res) return;
        ui.local.dripped = Date.now();
        if (res.ruined) {
          audio.play('dramaAlert');
          ui.fx.bumpHud('alarm');
          ui.showToast(ui.t('candleMissZone'), true);
        } else {
          audio.play('candleDrip');
          ui.fx.confettiAt(b);
          if (opts && drops > 0) ui.showToast(ui.t('candleHitPerfect'), false);
        }
      },
      spinzodiac(b) { startOrStopZodiac(b, false); },
      respinzodiac(b) { startOrStopZodiac(b, true); },
      eventinfo() { ui.eventModal = !ui.eventModal; audio.play('paperFlip'); },
      closeevent() { ui.eventModal = false; audio.play('paperFlip'); },
      help() { ui.help = !ui.help; audio.play('paperFlip'); },
      // ---------- v5.3 Client Codex + Oracle Mirror ----------
      opencodex() { ui.mirrorOpen = false; ui.codexOpen = true; ui.codexTab = ui.codexTab || 'clients'; cue('bookOpen', 'paperFlip'); },
      closecodex() { ui.codexOpen = false; cue('bookOpen', 'paperFlip'); },
      codextab(b) { if (ui.codexTab !== b.dataset.tab) { ui.codexTab = b.dataset.tab; cue('pageFlip', 'paperFlip'); } },
      openmirror() { ui.codexOpen = false; ui.mirrorOpen = true; ui.mirrorTab = ui.mirrorTab || 'hat'; cue('pageFlip', 'paperFlip'); },
      closemirror() { ui.mirrorOpen = false; cue('pageFlip', 'paperFlip'); },
      mirrortab(b) { if (ui.mirrorTab !== b.dataset.slot) { ui.mirrorTab = b.dataset.slot; cue('pageFlip', 'paperFlip'); } },
      mirrorequip(b) {
        if (!eng.equipOracleItem(meta, b.dataset.id)) return;
        ui.mirrorLast = b.dataset.id;
        saveMeta();
        cue('mirrorEquip', 'paperFlip');
      },
      mirrorbuy(b) {
        const it = eng.oracleItems[b.dataset.id];
        if (!it || !eng.buyOracleItem(meta, state, it.id)) return;
        ui.mirrorLast = it.id;
        saveMeta();
        cue('cosmeticUnlock', 'coin');
        ui.showToast(ui.t('mirrorBoughtToast').replace('{name}', ui.L(it.name)));
      },
      new() { newRun(); },
      continue() {
        state = loadSave(); onTitle = !state; newSeal = null; ui.codexOpen = false; ui.mirrorOpen = false;
        // refreshed mid-intro: show the comic again instead of skipping it
        if (state && !meta.hasSeenIntro && state.day === 1 && state.queueIndex === 0 && state.phase === 'consult' &&
          state.visit && !state.visit.flipped.some(Boolean) && !state.visit.reading) ui.comic = 1;
      },
      restart() { newRun(); },
      comicnext() { if (ui.comic && ui.comic < 4) { ui.comic += 1; audio.play('paperFlip'); } },
      // draw() mounts the first customer with .enter and plays the chime itself
      comicdone() { ui.comic = 0; meta.hasSeenIntro = true; saveMeta(); },
      replayintro() { ui.help = false; ui.comic = 1; audio.play('paperFlip'); },
      whatsnewok() { ui.whatsNew = false; meta.seenVersion = VERSION; saveMeta(); audio.play('paperFlip'); },
      reload() { save(); location.reload(); },
      skiptut() { meta.hasCompletedTutorial = true; saveMeta(); },

      flip(b) { if (eng.flipCard(state, +b.dataset.i)) audio.play(state.equippedTool === 'candleBowl' ? 'candleDrip' : 'paperFlip'); },
      clue(b) {
        const id = b.dataset.id;
        if (!eng.findClue(state, id)) return;
        audio.play('clueFound');
        ui.fx.confettiAt(b);
        clearTimeout(freshTimer);
        const vk = ui.visitKey;
        ui.local.fresh = id;
        freshTimer = setTimeout(() => {
          if (ui.visitKey === vk && ui.local.fresh === id) {
            ui.local.fresh = null;
            if (!onTitle) draw();
          }
        }, 2600);
      },
      read(b) {
        eng.chooseReading(state, b.dataset.type);
        return 'react';
      },
      pitch() { eng.openDrawer(state); audio.play('paperFlip'); },
      endvisit() { eng.skipSale(state); },
      pick(b) {
        ui.local.item = b.dataset.id;
        if (!ui.local.mult) ui.local.mult = 1;
        audio.play('paperFlip');
      },
      price(b) { ui.local.mult = +b.dataset.m; },
      deal() {
        if (!ui.local.item || !ui.local.mult) return;
        audio.play('bell');
        const sale = eng.closeDeal(state, ui.local.item, ui.local.mult);
        return sale.accepted ? 'react' : 'nope';
      },
      letgo() { eng.skipSale(state); },
      async next() {
        busy = true;
        await ui.leavePuppet();
        eng.next(state);
        if ((state.news || []).some((n) => n.alert)) audio.play('dramaAlert');
      },
      'bribe-yes'() { eng.payBribe(state); },
      'bribe-no'() { eng.declineBribe(state); },
      dayok() { ui.eventModal = false; eng.acknowledgeDayEnd(state); },
      buy(b) {
        const qty = +(b.dataset.qty || 1);
        if (eng.buyStock(state, b.dataset.id, qty)) audio.play(qty >= 5 ? 'coin' : 'paperFlip');
      },
      buywholesaler() {
        const wo = eng.buyWholesaler(state);
        if (wo) {
          eng.updateCodex(meta, state, wo);
          audio.play('coin');
        }
      },
      upgrade() { if (eng.upgrade(state)) audio.play('bell'); },
      openday() { ui.eventModal = false; eng.openNextDay(state); morningNotes(); },
      endless() { eng.continueEndless(state); newSeal = null; ui.cardUrl = null; },
      async savecard() {
        if (!state || state.phase !== 'ended') return;
        ui.cardUrl = await ui.generateResultCard(state, meta);
        audio.play('paperFlip');
      },
      async sharecard() {
        if (!ui.cardUrl) return;
        try {
          const blob = await (await fetch(ui.cardUrl)).blob();
          const file = new File([blob], 'karma-clinic-result.png', { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: ui.t('title'), text: ui.shareText(state) });
          }
        } catch (err) { if (!err || err.name !== 'AbortError') console.warn(err); }
      },
      donate() { ui.donate = true; audio.play('bell'); },
      closedonate() { ui.donate = false; audio.play('paperFlip'); },
      closecard() { ui.cardUrl = null; audio.play('paperFlip'); },
      async share(b) {
        const ok = await copyText(ui.shareText(state));
        audio.play(ok ? 'coin' : 'paperFlip');
        // the sheet is re-drawn after every action, so flash the label once it settles
        setTimeout(() => {
          const btn = app.querySelector('[data-act=share] span');
          if (!btn) return;
          btn.textContent = ui.t(ok ? 'shareDone' : 'shareFail');
          btn.parentNode.classList.toggle('done', ok);
          setTimeout(() => { if (btn.isConnected) { btn.textContent = ui.t('copyTextBtn'); btn.parentNode.classList.remove('done'); } }, 2400);
        }, 0);
      }
    };

    app.addEventListener('pointerdown', (e) => {
      const palmG = e.target.closest('#palm-trace-svg .palm-line-g');
      if (palmG && !busy) { startPalmTrace(e, palmG); return; }
      const b = e.target.closest('[data-act="shake"]');
      if (!b || b.disabled || busy || isQuick()) return;
      startSiamseeHold(b);
    });

    app.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled || busy) return;
      const fn = actions[b.dataset.act];
      if (!fn) return;
      audio.unlock();
      if (b.dataset.act === 'continue' && !state && !loadSave()) { draw(); return; }
      busy = true;
      const before = state ? snap() : null;
      let anim = null;
      try {
        anim = await fn(b);
      } catch (err) {
        console.error(err);
      }
      busy = false;
      save();
      draw();
      if (!onTitle) {
        feedback(before);
        if (anim) ui.fx.react(anim);
      }
    });

    draw();
  }

  // Anonymous player counters: one ping per device per counter (no ids, no personal data),
  // only on the public site. Fails silently when offline or blocked.
  //   players  = opened the game, started = pressed start, finished = reached an ending once
  const COUNTERS = { players: 'karmaClinic.counted', started: 'karmaClinic.counted.started', finished: 'karmaClinic.counted.finished' };
  function countOnce(name) {
    safe(() => {
      if (!/\.github\.io$/.test(location.hostname)) return;
      const flag = COUNTERS[name];
      if (!flag || localStorage.getItem(flag)) return;
      fetch('https://abacus.jasoncameron.dev/hit/paper-oracle-karma-clinic/' + name, { mode: 'cors' })
        .then((r) => { if (r.ok) localStorage.setItem(flag, '1'); })
        .catch(() => {});
    });
  }
  function countPlayer() { countOnce('players'); }

  // iOS/Safari only start audio inside a real touch: unlock on the very first one.
  audio.installUnlock(document);
  boot();
  countPlayer();
})();
