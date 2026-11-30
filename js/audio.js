/*
 * Karma Clinic — audio.
 * Round 1: API stub only (silent). Round 2 replaces the bodies with live
 * Web Audio synthesis: chime, paperFlip, clueFound, bell, coin, dramaAlert.
 */
(function (root) {
  'use strict';
  let muted = false;
  const SOUNDS = ['chime', 'paperFlip', 'clueFound', 'bell', 'coin', 'dramaAlert'];
  root.KarmaAudio = {
    SOUNDS,
    unlock() {},
    play(name) { if (muted || SOUNDS.indexOf(name) === -1) return; },
    setMuted(m) { muted = !!m; },
    isMuted() { return muted; }
  };
})(typeof self !== 'undefined' ? self : this);
