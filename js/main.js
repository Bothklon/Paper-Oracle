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
      limitedBought: (cx.limitedBought && typeof cx.limitedBought === 'object') ? cx.limitedBought : {}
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
      onTitle = false; newSeal = null; ui.cardUrl = null; ui.eventModal = false;
      if (!meta.hasCompletedTutorial) eng.seatTutorialCustomer(state);
      if (!meta.hasSeenIntro) ui.comic = 1;
    }
    /** Record seals + endless bests + codex; remembers which seal is new for the ending sheet. */
    function track() {
      if (!state) return;
      if (state.phase === 'ended' && state.ending && !meta.seals[state.ending]) { meta.seals[state.ending] = true; newSeal = state.ending; }
      if (state.endless) {
        meta.best.day = Math.max(meta.best.day || 0, state.day);
        meta.best.money = Math.max(meta.best.money || 0, state.money);
      }
      eng.updateCodex(meta, state);
      saveMeta();
    }
    const save = () => { if (state) { store.set(SAVE_KEY, state); finishTutorialIfDone(); track(); } };
    const savePrefs = saveMeta;

    function draw() {
      if (onTitle) { ui.render(null, { title: true, hasSave: !!loadSave(), meta }); return; }
      const r = ui.render(state, { meta, newSeal: state.phase === 'ended' ? newSeal : null, coachStep: tutorialStep() });
      if (r.entered) audio.play('chime');
      // the puppet slides in / cards settle: re-place the coach marks once they land
      clearTimeout(coachTimer);
      if (tutorialStep()) coachTimer = setTimeout(() => ui.renderCoach(tutorialStep()), 800);
    }
    let coachTimer = null;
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
      lang() { ui.lang = ui.lang === 'th' ? 'en' : 'th'; document.documentElement.lang = ui.lang; savePrefs(); },
      setlang(b) { ui.lang = b.dataset.l; document.documentElement.lang = ui.lang; savePrefs(); },
      sound() { ui.muted = !ui.muted; audio.setMuted(ui.muted); savePrefs(); },
      boost(b) { if (eng.buyBoost(state, b.dataset.id)) audio.play(b.dataset.id === 'charity' ? 'bell' : 'paperFlip'); },
      buytool(b) { if (eng.buyTool(state, b.dataset.id)) audio.play('bell'); },
      equiptool(b) { if (eng.equipTool(state, b.dataset.id)) audio.play('paperFlip'); },
      shake() { if (eng.shakeSiamsee(state)) { audio.play('siamseeShake'); ui.local.shook = Date.now(); } },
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
      dripcandle(b) {
        const res = eng.dripCandle(state);
        if (!res) return;
        ui.local.dripped = Date.now();
        if (res.ruined) {
          audio.play('dramaAlert');
          ui.fx.bumpHud('alarm');
        } else {
          audio.play('candleDrip');
          ui.fx.confettiAt(b);
        }
      },
      spinzodiac(b) {
        const buff = eng.spinZodiac(state);
        if (!buff) return;
        audio.play('zodiacSpin');
        ui.local.spun = Date.now();
        ui.fx.confettiAt(b);
      },
      respinzodiac(b) {
        const buff = eng.respinZodiac(state);
        if (!buff) return;
        audio.play('zodiacSpin');
        ui.local.spun = Date.now();
        ui.fx.confettiAt(b);
      },
      eventinfo() { ui.eventModal = !ui.eventModal; audio.play('paperFlip'); },
      closeevent() { ui.eventModal = false; audio.play('paperFlip'); },
      help() { ui.help = !ui.help; audio.play('paperFlip'); },
      new() { newRun(); },
      continue() {
        state = loadSave(); onTitle = !state; newSeal = null;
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

  // iOS/Safari only start audio inside a real touch: unlock on the very first one.
  audio.installUnlock(document);
  boot();
})();
