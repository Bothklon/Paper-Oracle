/*
 * Paper Oracle — live synthesized audio (Web Audio API, no sound files).
 * Sounds: chime, paperFlip, clueFound, bell, coin, dramaAlert.
 * The AudioContext is created lazily on the first user gesture (unlock()).
 */
(function (root) {
  'use strict';
  const SOUNDS = ['chime', 'paperFlip', 'clueFound', 'bell', 'coin', 'dramaAlert', 'siamseeShake', 'palmOpen', 'candleDrip', 'zodiacSpin', 'zodiacTick', 'bookOpen', 'pageFlip', 'mirrorEquip', 'cosmeticUnlock', 'secretArrive', 'tvIntro', 'tvRival', 'tvDeclare', 'tvCounter', 'tvTrophy'];
  const MASTER = 0.5;
  let ctx = null, master = null, noiseBuf = null, primed = false;
  let muted = false;
  const lastPlayed = {};

  function ensure() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = MASTER;
    // soft top end (phone speakers turn bright partials shrill), then a gentle limiter
    const tame = ctx.createBiquadFilter();
    tame.type = 'lowpass'; tame.frequency.value = 5200; tame.Q.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
    master.connect(tame); tame.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  /** One enveloped oscillator. */
  function tone(freq, start, dur, opts) {
    opts = opts || {};
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = opts.type || 'sine';
    o.frequency.setValueAtTime(freq, start);
    if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(opts.slideTo, start + dur * 0.6);
    if (opts.detune) o.detune.value = opts.detune;
    const peak = opts.gain || 0.2;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + (opts.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g);
    g.connect(opts.out || master);
    o.start(start);
    o.stop(start + dur + 0.05);
    return o;
  }

  function noise(start, dur, opts) {
    opts = opts || {};
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = opts.rate || 1;
    const f = ctx.createBiquadFilter();
    f.type = opts.filter || 'bandpass';
    f.frequency.setValueAtTime(opts.freq || 2500, start);
    if (opts.sweepTo) f.frequency.exponentialRampToValueAtTime(opts.sweepTo, start + dur);
    f.Q.value = opts.q || 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(opts.gain || 0.3, start + (opts.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(start, Math.random() * 0.3);
    src.stop(start + dur + 0.02);
  }

  const PENTA = [1568, 1760, 2093, 2349, 2637, 3136];

  const synth = {
    // Wind chime when a customer arrives: a few bright bars with inharmonic overtones.
    chime(t) {
      const n = 4 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) {
        const f = PENTA[Math.floor(Math.random() * PENTA.length)];
        const s = t + i * (0.07 + Math.random() * 0.09);
        tone(f, s, 1.6, { gain: 0.07, attack: 0.002 });
        tone(f * 2.76, s, 0.6, { gain: 0.025, attack: 0.002 });
      }
    },
    // Paper flick: filtered white noise burst, ~80ms.
    paperFlip(t) {
      noise(t, 0.08, { freq: 2200 + Math.random() * 900, sweepTo: 5200, q: 0.9, gain: 0.32 });
      noise(t + 0.012, 0.05, { filter: 'highpass', freq: 5000, gain: 0.12 });
    },
    // Soft "ping" when a tell is spotted.
    clueFound(t) {
      tone(1320, t, 0.18, { type: 'triangle', gain: 0.12 });
      tone(1976, t + 0.07, 0.35, { type: 'sine', gain: 0.1 });
    },
    // Brass temple bell: warm low partials, upper partials kept quiet so it never stings.
    bell(t) {
      const base = 330;
      [[0.5, 0.11, 3.2], [1, 0.13, 2.6], [1.19, 0.05, 2.0], [1.56, 0.035, 1.5], [2, 0.035, 1.2], [2.51, 0.015, 0.8], [3.01, 0.01, 0.6]]
        .forEach(([r, g, d]) => tone(base * r, t, d, { gain: g, attack: 0.006, detune: (Math.random() - 0.5) * 8 }));
      noise(t, 0.025, { freq: 1800, q: 1.5, gain: 0.05 });
    },
    // Coins dropping on the brass tray: short metallic pings, bouncing.
    coin(t) {
      const bounces = [0, 0.09, 0.15, 0.19];
      bounces.forEach((dt, i) => {
        const g = 0.09 * (1 - i * 0.2);
        tone(2400 + Math.random() * 300, t + dt, 0.12, { type: 'triangle', gain: g });
        tone(3900 + Math.random() * 400, t + dt, 0.08, { type: 'sine', gain: g * 0.6 });
      });
    },
    // Phone notification + vibration buzz when the exposé page strikes.
    dramaAlert(t) {
      const buzz = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const bg = ctx.createGain();
      buzz.type = 'sawtooth'; buzz.frequency.value = 150;
      lp.type = 'lowpass'; lp.frequency.value = 420;
      bg.gain.setValueAtTime(0.0001, t);
      [0, 0.22].forEach((o) => {
        bg.gain.setValueAtTime(0.0001, t + o);
        bg.gain.exponentialRampToValueAtTime(0.12, t + o + 0.02);
        bg.gain.setValueAtTime(0.12, t + o + 0.14);
        bg.gain.exponentialRampToValueAtTime(0.0001, t + o + 0.17);
      });
      buzz.connect(lp); lp.connect(bg); bg.connect(master);
      buzz.start(t); buzz.stop(t + 0.45);
      // soft rounded "ding-ding-dong" instead of square-wave beeps
      tone(659, t + 0.05, 0.16, { type: 'triangle', gain: 0.06 });
      tone(784, t + 0.19, 0.16, { type: 'triangle', gain: 0.06 });
      tone(988, t + 0.33, 0.3, { type: 'triangle', gain: 0.05 });
    },
    // Bamboo fortune sticks rattling in a cup.
    siamseeShake(t) {
      const hits = [0, 0.05, 0.11, 0.16, 0.22, 0.28, 0.34];
      hits.forEach((dt, i) => {
        const f = 950 + ((i * 197) % 650) + Math.random() * 140;
        noise(t + dt, 0.032, { freq: f, q: 3.2, gain: 0.24 - i * 0.015 });
        tone(f * 1.15, t + dt, 0.045, { type: 'triangle', gain: 0.06, attack: 0.002 });
      });
    },
    // Unfurling the palm chart + soft chime.
    palmOpen(t) {
      noise(t, 0.11, { freq: 1800, sweepTo: 4200, q: 0.8, gain: 0.26 });
      tone(1046, t + 0.06, 0.22, { type: 'triangle', gain: 0.1 });
      tone(1568, t + 0.13, 0.32, { type: 'sine', gain: 0.09 });
    },
    // Soft wax droplet hitting holy water in a brass bowl.
    candleDrip(t) {
      tone(620, t, 0.12, { type: 'sine', slideTo: 1180, gain: 0.11, attack: 0.004 });
      tone(1480, t + 0.06, 0.22, { type: 'sine', gain: 0.05, attack: 0.008 });
    },
    // Paper zodiac wheel spinning with soft clicks then a chime on land.
    zodiacSpin(t) {
      const ticks = [0, 0.045, 0.095, 0.155, 0.225, 0.31];
      ticks.forEach((dt, i) => {
        noise(t + dt, 0.025, { freq: 1600 + i * 180, q: 2.2, gain: 0.18 - i * 0.015 });
      });
      tone(880, t + 0.34, 0.28, { type: 'triangle', gain: 0.11, attack: 0.004 });
      tone(1320, t + 0.38, 0.36, { type: 'sine', gain: 0.09, attack: 0.006 });
    },
    // Soft single wooden click for wheel ticks / cup rattle.
    zodiacTick(t) {
      noise(t, 0.02, { freq: 1850 + Math.random() * 250, q: 2.6, gain: 0.14 });
    },
    // v5.3 Client Codex opening: soft hardcover thud + mulberry paper spread.
    bookOpen(t) {
      tone(145, t, 0.09, { type: 'sine', slideTo: 82, gain: 0.11, attack: 0.008 });
      noise(t + 0.015, 0.17, { freq: 680, sweepTo: 1850, q: 0.7, gain: 0.24, attack: 0.025 });
      noise(t + 0.09, 0.13, { freq: 1350, sweepTo: 920, q: 0.9, gain: 0.14, attack: 0.018 });
    },
    // v5.3 Codex tab flip: crisp, short paper rustle.
    pageFlip(t) {
      noise(t, 0.055, { freq: 1900 + Math.random() * 450, sweepTo: 3800, q: 1.3, gain: 0.22, attack: 0.004 });
      noise(t + 0.014, 0.038, { filter: 'highpass', freq: 3400, gain: 0.075, attack: 0.005 });
    },
    // v5.3 Mirror equip: paper-cutout placement + warm marimba & brass-mirror fifth.
    mirrorEquip(t) {
      noise(t, 0.05, { freq: 1450 + Math.random() * 250, sweepTo: 2400, q: 1.2, gain: 0.2, attack: 0.005 });
      tone(587.33, t + 0.015, 0.13, { type: 'triangle', gain: 0.11, attack: 0.003 });
      tone(880, t + 0.055, 0.24, { type: 'sine', gain: 0.085, attack: 0.005 });
      tone(1760, t + 0.06, 0.16, { type: 'sine', gain: 0.025, attack: 0.006 });
    },
    // v5.3 Cosmetic unlock / purchase: cozy golden bell arpeggio (G5 -> C6 -> E6 -> G6).
    cosmeticUnlock(t) {
      noise(t, 0.06, { freq: 1600, sweepTo: 3200, q: 0.9, gain: 0.11, attack: 0.006 });
      tone(392, t + 0.01, 0.42, { type: 'triangle', gain: 0.045, attack: 0.01 });
      tone(784, t + 0.24, 0.65, { type: 'triangle', gain: 0.05, attack: 0.01 });
      const notes = [
        [784, 0.01, 0.48, 0.085],
        [1046.5, 0.085, 0.52, 0.09],
        [1318.5, 0.16, 0.58, 0.09],
        [1568, 0.24, 0.92, 0.105]
      ];
      notes.forEach(([freq, dt, dur, gain]) => {
        const s = t + dt;
        tone(freq, s, dur, { type: 'sine', gain, attack: 0.006, detune: (Math.random() - 0.5) * 4 });
        tone(freq * 2, s, Math.min(0.28, dur * 0.45), { type: 'sine', gain: gain * 0.24, attack: 0.005 });
      });
    },
    // v1.6 Secret Guest curtain draw: soft velvet brush + mysterious pentatonic chime.
    secretArrive(t) {
      noise(t, 0.22, { freq: 920, sweepTo: 1900, q: 0.9, gain: 0.19, attack: 0.04 });
      tone(523.25, t + 0.06, 0.55, { type: 'triangle', gain: 0.075, attack: 0.01 });
      tone(783.99, t + 0.14, 0.65, { type: 'sine', gain: 0.085, attack: 0.008 });
      tone(1174.66, t + 0.22, 0.85, { type: 'sine', gain: 0.09, attack: 0.006 });
      tone(1567.98, t + 0.30, 0.95, { type: 'sine', gain: 0.07, attack: 0.006 });
    },
    // v1.6 TV Show opening jingle (~1.05s): cue-card flick + breaking-news pips + warm studio fanfare.
    tvIntro(t) {
      noise(t, 0.045, { freq: 2100, sweepTo: 3600, q: 1.2, gain: 0.16, attack: 0.003 });
      [0, 0.08, 0.16].forEach((dt, i) => {
        tone(783.99, t + dt, 0.05, { type: 'triangle', gain: 0.072 + i * 0.007, attack: 0.003 });
      });
      tone(261.63, t + 0.23, 0.2, { type: 'triangle', gain: 0.06, attack: 0.004 });
      [[523.25, 0.23, 0.15, 0.095], [587.33, 0.34, 0.15, 0.095], [783.99, 0.45, 0.17, 0.1]].forEach(([f, dt, d, g]) => {
        tone(f, t + dt, d, { type: 'triangle', gain: g, attack: 0.004 });
      });
      noise(t + 0.57, 0.03, { freq: 2400, q: 2.2, gain: 0.11, attack: 0.002 });
      tone(523.25, t + 0.57, 0.46, { type: 'triangle', gain: 0.055, attack: 0.005 });
      tone(783.99, t + 0.57, 0.46, { type: 'triangle', gain: 0.065, attack: 0.005 });
      tone(1046.5, t + 0.57, 0.48, { type: 'sine', gain: 0.105, attack: 0.004 });
      tone(1567.98, t + 0.58, 0.24, { type: 'sine', gain: 0.028, attack: 0.004 });
    },
    // v1.6 AI Rival entrance (~0.86s): paper-fan snap + Thai TV drama cheeky minor-tritone bend.
    tvRival(t) {
      noise(t, 0.045, { freq: 1750, sweepTo: 3200, q: 1.8, gain: 0.23, attack: 0.002 });
      tone(880, t, 0.045, { type: 'triangle', slideTo: 520, gain: 0.09, attack: 0.002 });
      [[220, 440, 0.05], [261.63, 523.25, 0.18]].forEach(([lo, hi, dt]) => {
        tone(lo, t + dt, 0.14, { type: 'triangle', gain: 0.08, attack: 0.004 });
        tone(hi, t + dt, 0.14, { type: 'triangle', gain: 0.12, attack: 0.004 });
      });
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 960; lp.Q.value = 1.3;
      lp.connect(master);
      tone(311.13, t + 0.32, 0.52, { type: 'sawtooth', slideTo: 293.66, gain: 0.088, attack: 0.006, out: lp });
      tone(622.25, t + 0.32, 0.54, { type: 'triangle', slideTo: 587.33, gain: 0.125, attack: 0.005 });
      tone(932.33, t + 0.33, 0.34, { type: 'sine', slideTo: 880, gain: 0.038, attack: 0.005 });
    },
    // v1.6 "Declare!" podium button (~0.66s): punchy button slam + lit podium power-chord lock.
    tvDeclare(t) {
      tone(196, t, 0.14, { type: 'triangle', slideTo: 78, gain: 0.145, attack: 0.002 });
      tone(294, t, 0.08, { type: 'sine', slideTo: 125, gain: 0.095, attack: 0.002 });
      noise(t, 0.035, { freq: 2100, sweepTo: 950, q: 1.6, gain: 0.23, attack: 0.002 });
      tone(783.99, t + 0.02, 0.11, { type: 'triangle', gain: 0.09, attack: 0.002 });
      noise(t + 0.05, 0.065, { freq: 2600, sweepTo: 4400, q: 1.1, gain: 0.14, attack: 0.004 });
      tone(523.25, t + 0.055, 0.48, { type: 'triangle', gain: 0.105, attack: 0.003 });
      tone(783.99, t + 0.055, 0.52, { type: 'triangle', gain: 0.085, attack: 0.003 });
      tone(1046.5, t + 0.055, 0.6, { type: 'sine', gain: 0.115, attack: 0.003 });
      tone(1318.51, t + 0.06, 0.4, { type: 'sine', gain: 0.048, attack: 0.004 });
    },
    // v1.6 Countered / live studio drama spike (~0.62s): desk jolt + downward sting & soft buzzer.
    tvCounter(t) {
      noise(t, 0.06, { freq: 1500, sweepTo: 620, q: 1.4, gain: 0.23, attack: 0.002 });
      tone(175, t, 0.13, { type: 'triangle', slideTo: 88, gain: 0.115, attack: 0.003 });
      tone(523.25, t + 0.015, 0.14, { type: 'triangle', gain: 0.085, attack: 0.003 });
      tone(739.99, t + 0.015, 0.14, { type: 'triangle', gain: 0.09, attack: 0.003 });
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 1.4;
      lp.connect(master);
      tone(220, t + 0.14, 0.48, { type: 'sawtooth', slideTo: 185, gain: 0.095, attack: 0.005, out: lp });
      tone(440, t + 0.14, 0.48, { type: 'triangle', slideTo: 392, gain: 0.085, attack: 0.004 });
      tone(622.25, t + 0.14, 0.46, { type: 'triangle', slideTo: 554.37, gain: 0.09, attack: 0.004 });
    },
    // v1.6 Champion trophy / live news sign-off (~1.85s): paper confetti + proud golden shrine bell.
    tvTrophy(t) {
      noise(t, 0.09, { freq: 1700, sweepTo: 3300, q: 1.0, gain: 0.12, attack: 0.01 });
      noise(t + 0.11, 0.08, { freq: 2300, sweepTo: 4000, q: 1.1, gain: 0.085, attack: 0.01 });
      tone(261.63, t + 0.02, 0.52, { type: 'triangle', gain: 0.05, attack: 0.008 });
      [[523.25, 0.02, 0.34, 0.08, 'triangle'], [659.25, 0.11, 0.36, 0.085, 'triangle'], [783.99, 0.2, 0.4, 0.085, 'sine'], [880, 0.29, 0.42, 0.08, 'sine']]
        .forEach(([f, dt, d, g, tp]) => tone(f, t + dt, d, { type: tp, gain: g, attack: 0.006 }));
      noise(t + 0.4, 0.025, { freq: 1800, q: 1.5, gain: 0.045, attack: 0.003 });
      [[261.63, 0.065, 1.45, 'sine', 0], [329.63, 0.06, 1.38, 'sine', -3], [523.25, 0.08, 1.32, 'sine', 3], [659.25, 0.05, 1.18, 'triangle', 0], [783.99, 0.055, 1.12, 'sine', -4], [1046.5, 0.09, 1.28, 'sine', 2], [1567.98, 0.024, 0.62, 'sine', 0]]
        .forEach(([f, g, d, tp, det]) => tone(f, t + 0.4, d, { type: tp, gain: g, attack: 0.006, detune: det }));
    }
  };

  /** Resume a suspended/"interrupted" (iOS) context and push one silent buffer through it. */
  function wake() {
    const c = ensure();
    if (!c) return;
    if (c.state !== 'running') { try { c.resume(); } catch (e) { /* ignore */ } }
    if (!primed) {
      try {
        const src = c.createBufferSource();
        src.buffer = c.createBuffer(1, 1, 22050);
        src.connect(c.destination);
        src.start(0);
        primed = true;
      } catch (e) { /* ignore */ }
    }
  }

  root.KarmaAudio = {
    SOUNDS,
    /** Call from a user gesture (tap) so mobile browsers allow sound. */
    unlock() {
      if (muted) return;
      wake();
    },
    /**
     * Unlock on the first touch/pointer/key anywhere (iOS needs touchend/pointerup
     * inside the gesture), and wake the context again when the tab returns.
     */
    installUnlock(target) {
      const evs = ['touchend', 'pointerup', 'mousedown', 'keydown'];
      const once = () => {
        if (muted) return;
        wake();
        if (ctx && ctx.state === 'running') evs.forEach((e) => target.removeEventListener(e, once, true));
      };
      evs.forEach((e) => target.addEventListener(e, once, true));
      target.addEventListener('visibilitychange', () => {
        if (!target.hidden && ctx && ctx.state !== 'running' && !muted) { try { ctx.resume(); } catch (e) { /* ignore */ } }
      });
    },
    play(name) {
      if (muted || !synth[name]) return;
      const c = ensure();
      if (!c) return;
      if (c.state !== 'running') { try { c.resume(); } catch (e) { /* ignore */ } }
      // de-bounce: rapid taps never stack the same sound more than every 40ms
      const now = c.currentTime;
      if (lastPlayed[name] && now - lastPlayed[name] < 0.04) return;
      lastPlayed[name] = now;
      try { synth[name](now + 0.01); } catch (e) { /* audio must never break the game */ }
    },
    setMuted(m) {
      muted = !!m;
      if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : MASTER, ctx.currentTime, 0.02);
    },
    isMuted() { return muted; },
    bookOpen() { this.play('bookOpen'); },
    pageFlip() { this.play('pageFlip'); },
    mirrorEquip() { this.play('mirrorEquip'); },
    cosmeticUnlock() { this.play('cosmeticUnlock'); },
    secretArrive() { this.play('secretArrive'); },
    tvIntro() { this.play('tvIntro'); },
    tvRival() { this.play('tvRival'); },
    tvDeclare() { this.play('tvDeclare'); },
    tvCounter() { this.play('tvCounter'); },
    tvTrophy() { this.play('tvTrophy'); }
  };
})(typeof self !== 'undefined' ? self : this);
