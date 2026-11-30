/*
 * Karma Clinic — glue: loads data, routes taps to the engine, saves to localStorage.
 */
(function () {
  'use strict';
  const SAVE_KEY = 'karmaClinic.save.v1';
  const PREF_KEY = 'karmaClinic.prefs.v1';
  const app = document.getElementById('app');
  const audio = window.KarmaAudio;

  const safe = (fn, fallback) => { try { return fn(); } catch (e) { return fallback; } };

  function loadSave() {
    return safe(() => {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      return s && s.version === 2 ? s : null;
    }, null);
  }

  async function boot() {
    let data;
    try {
      const res = await fetch('data/game_data.json');
      data = await res.json();
    } catch (e) {
      document.getElementById('table').innerHTML =
        '<p class="hint">โหลดข้อมูลเกมไม่ได้ — เปิดผ่านเว็บเซิร์ฟเวอร์ (GitHub Pages / npx serve)<br>Could not load game data — serve this folder over HTTP.</p>';
      return;
    }

    const eng = window.KarmaEngine.createEngine(data);
    const ui = window.KarmaUI.createUI(app, eng, data);
    const prefs = safe(() => JSON.parse(localStorage.getItem(PREF_KEY)), null) || {};
    ui.lang = prefs.lang === 'en' ? 'en' : 'th';
    ui.muted = !!prefs.muted;
    audio.setMuted(ui.muted);
    document.documentElement.lang = ui.lang;

    let state = null;
    let onTitle = true;
    let busy = false;

    const save = () => { if (state) safe(() => localStorage.setItem(SAVE_KEY, JSON.stringify(state))); };
    const savePrefs = () => safe(() => localStorage.setItem(PREF_KEY, JSON.stringify({ lang: ui.lang, muted: ui.muted })));

    function draw() {
      if (onTitle) { ui.render(null, { title: true, hasSave: !!loadSave() }); return; }
      const r = ui.render(state);
      if (r.entered) {
        audio.play('chime');
        const a = state.visit && state.visit.arrive;
        if (a && a.note) ui.showToast(ui.L(a.note), (a.drama || 0) > 0);
      }
    }

    function morningNotes() {
      if (!state.morning.length) return;
      const parts = state.morning.map((m) => (m.type === 'blessing' ? ui.t('blessedToast') : ui.t('reviewToast')));
      ui.showToast(parts.join(' · '), state.morning.some((m) => m.type === 'badReview'));
    }

    const snap = () => ({ money: state.money, drama: state.drama, rep: state.rep });
    /** Sounds + HUD feedback after any state change, run after the redraw. */
    function feedback(before) {
      if (!state || !before) return;
      if (state.money > before.money) audio.play('coin');
      if (state.phase === 'bribe' || (state.ending === 'exposed' && state.phase === 'ended')) { audio.play('dramaAlert'); ui.fx.bumpHud('alarm'); }
      else if (state.drama - before.drama >= 10) ui.fx.bumpHud('alarm');
      else if (state.money !== before.money || state.rep !== before.rep) ui.fx.bumpHud('bump');
    }

    const actions = {
      lang() { ui.lang = ui.lang === 'th' ? 'en' : 'th'; document.documentElement.lang = ui.lang; savePrefs(); },
      setlang(b) { ui.lang = b.dataset.l; document.documentElement.lang = ui.lang; savePrefs(); },
      sound() { ui.muted = !ui.muted; audio.setMuted(ui.muted); savePrefs(); },
      help() { ui.help = !ui.help; audio.play('paperFlip'); },
      new() { state = eng.newGame(); onTitle = false; },
      continue() { state = loadSave(); onTitle = !state; },
      restart() { safe(() => localStorage.removeItem(SAVE_KEY)); state = eng.newGame(); onTitle = false; },

      flip(b) { if (eng.flipCard(state, +b.dataset.i)) audio.play('paperFlip'); },
      clue(b) {
        const id = b.dataset.id;
        if (!eng.findClue(state, id)) return;
        audio.play('clueFound');
        ui.fx.confettiAt(b);
        ui.local.fresh = id;
        setTimeout(() => { if (ui.local.fresh === id) { ui.local.fresh = null; if (!onTitle) draw(); } }, 2600);
      },
      read(b) {
        eng.chooseReading(state, b.dataset.type);
        return 'react';
      },
      offer() {
        eng.offerUpsell(state);
        audio.play('paperFlip');
      },
      async endq() {
        eng.endQueue(state);
        // Close the queue right away: no outcome slip, straight to the next customer.
        if (state.phase !== 'outcome') return;
        busy = true;
        await ui.leavePuppet();
        eng.next(state);
        if ((state.news || []).some((n) => n.alert)) audio.play('dramaAlert');
      },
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
      dayok() { eng.acknowledgeDayEnd(state); },
      buy(b) { if (eng.buyStock(state, b.dataset.id, 1)) audio.play('paperFlip'); },
      upgrade() { if (eng.upgrade(state)) audio.play('bell'); },
      openday() { eng.openNextDay(state); morningNotes(); },
      endless() { eng.continueEndless(state); }
    };

    app.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled || busy) return;
      const fn = actions[b.dataset.act];
      if (!fn) return;
      audio.unlock();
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

  boot();
})();
