/*
 * Karma Clinic — live synthesized audio (Web Audio API, no sound files).
 * Sounds: chime, paperFlip, clueFound, bell, coin, dramaAlert.
 * The AudioContext is created lazily on the first user gesture (unlock()).
 */
(function (root) {
  'use strict';
  const SOUNDS = ['chime', 'paperFlip', 'clueFound', 'bell', 'coin', 'dramaAlert'];
  let ctx = null, master = null, noiseBuf = null;
  let muted = false;
  const lastPlayed = {};

  function ensure() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    // gentle limiter so stacked sounds never clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ctx.destination);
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
    // Brass temple bell: additive partials with long decay.
    bell(t) {
      const base = 392;
      [[0.5, 0.10, 3.2], [1, 0.16, 2.6], [1.19, 0.07, 2.0], [1.56, 0.06, 1.6], [2, 0.07, 1.4], [2.51, 0.04, 1.0], [2.66, 0.035, 0.9], [3.01, 0.03, 0.7]]
        .forEach(([r, g, d]) => tone(base * r, t, d, { gain: g, attack: 0.003, detune: (Math.random() - 0.5) * 8 }));
      noise(t, 0.03, { freq: 3000, q: 2, gain: 0.08 });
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
      tone(880, t + 0.05, 0.12, { type: 'square', gain: 0.05 });
      tone(1175, t + 0.18, 0.12, { type: 'square', gain: 0.05 });
      tone(1568, t + 0.31, 0.22, { type: 'square', gain: 0.045 });
    }
  };

  root.KarmaAudio = {
    SOUNDS,
    /** Call from a user gesture (tap) so mobile browsers allow sound. */
    unlock() {
      if (muted) return;
      const c = ensure();
      if (c && c.state === 'suspended') c.resume();
    },
    play(name) {
      if (muted || !synth[name]) return;
      const c = ensure();
      if (!c) return;
      if (c.state === 'suspended') c.resume();
      // de-bounce: rapid taps never stack the same sound more than every 40ms
      const now = c.currentTime;
      if (lastPlayed[name] && now - lastPlayed[name] < 0.04) return;
      lastPlayed[name] = now;
      try { synth[name](now + 0.01); } catch (e) { /* audio must never break the game */ }
    },
    setMuted(m) {
      muted = !!m;
      if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.02);
    },
    isMuted() { return muted; }
  };
})(typeof self !== 'undefined' ? self : this);
