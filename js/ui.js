/*
 * Karma Clinic — rendering. Builds paper-cut SVG puppets, backdrops, the table
 * and overlay sheets. Reads engine state; never changes it.
 */
(function (root) {
  'use strict';

  const INK = '#231A14';

  // ---------- small helpers ----------
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function prng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  /** Slightly irregular blob — the "hand-cut with scissors" outline. */
  function blob(cx, cy, rx, ry, n, seed, j) {
    const r = prng(seed);
    let d = '';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = 1 + (r() - 0.5) * j;
      const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k;
      d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1) + ' ';
    }
    return d + 'Z';
  }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.max(0, Math.min(255, Math.round(r + amt))); g = Math.max(0, Math.min(255, Math.round(g + amt))); b = Math.max(0, Math.min(255, Math.round(b + amt)));
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const use = (id, cls) => '<svg class="' + (cls || '') + '" aria-hidden="true"><use href="#' + id + '"/></svg>';

  // ---------- puppet (viewBox 0 0 200 320) ----------
  const HAND_L = [52, 207], HAND_R = [148, 207];

  function face(expr, a) {
    const hideEyes = a.acc.indexOf('sunglasses') !== -1;
    let s = '';
    if (expr === 'happy') {
      if (!hideEyes) s += '<path d="M77 86 Q84 77 91 86 M109 86 Q116 77 123 86" stroke="' + INK + '" stroke-width="3.2" fill="none" stroke-linecap="round"/>';
      s += '<path d="M76 70 L90 67 M110 67 L124 70" stroke="' + INK + '" stroke-width="3" stroke-linecap="round"/>';
      s += '<ellipse cx="72" cy="98" rx="7" ry="4" fill="#D98A80" opacity=".7"/><ellipse cx="128" cy="98" rx="7" ry="4" fill="#D98A80" opacity=".7"/>';
      s += '<path d="M86 102 Q100 118 114 102 Z" fill="#6E1D1D"/>';
    } else if (expr === 'shocked') {
      if (!hideEyes) s += '<circle cx="84" cy="85" r="7.5" fill="#FBF7EE"/><circle cx="116" cy="85" r="7.5" fill="#FBF7EE"/><circle cx="84" cy="86" r="2.8" fill="' + INK + '"/><circle cx="116" cy="86" r="2.8" fill="' + INK + '"/>';
      s += '<path d="M74 66 Q84 58 92 64 M108 64 Q116 58 126 66" stroke="' + INK + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
      s += '<ellipse cx="100" cy="108" rx="6" ry="8" fill="#6E1D1D"/>';
      s += '<path d="M134 58 Q140 68 134 72 Q128 68 134 58 Z" fill="#9FC3C9"/>';
    } else if (expr === 'suspicious') {
      if (!hideEyes) s += '<path d="M76 86 L92 86 M108 86 L124 86" stroke="' + INK + '" stroke-width="3" stroke-linecap="round"/><circle cx="86" cy="89" r="2.6" fill="' + INK + '"/><circle cx="118" cy="89" r="2.6" fill="' + INK + '"/>';
      s += '<path d="M76 72 L92 77 M108 77 L124 72" stroke="' + INK + '" stroke-width="3.2" stroke-linecap="round"/>';
      s += '<path d="M90 108 L112 104" stroke="' + INK + '" stroke-width="3" stroke-linecap="round"/>';
    } else {
      if (!hideEyes) s += '<ellipse cx="84" cy="86" rx="3.6" ry="4.6" fill="' + INK + '"/><ellipse cx="116" cy="86" rx="3.6" ry="4.6" fill="' + INK + '"/>';
      s += '<path d="M77 73 L91 72 M109 72 L123 73" stroke="' + INK + '" stroke-width="3" stroke-linecap="round"/>';
      s += '<path d="M92 106 Q100 110 108 106" stroke="' + INK + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
    }
    return '<g class="face">' + s + '</g>';
  }

  function hairBack(a) {
    const c = a.hairColor;
    switch (a.hair) {
      case 'long': return '<path d="M56 74 Q58 30 100 30 Q142 30 144 74 L150 158 L50 158 Z" fill="' + c + '"/>';
      case 'waves': return '<path d="M54 72 Q56 28 100 28 Q144 28 146 72 Q156 96 146 116 Q158 136 144 162 L56 162 Q42 136 54 116 Q44 96 54 72 Z" fill="' + c + '"/>';
      case 'bob': return '<path d="M54 76 Q56 32 100 32 Q144 32 146 76 L148 118 L52 118 Z" fill="' + c + '"/>';
      case 'ponytail': return '<path d="M134 50 Q168 56 160 112 Q156 132 146 140 Q150 104 132 68 Z" fill="' + c + '"/>';
      case 'veil': return '<path d="M48 80 Q50 26 100 24 Q150 26 152 80 L164 170 L36 170 Z" fill="' + a.hairColor + '"/><path d="M48 80 Q50 26 100 24 Q150 26 152 80 L164 170 L150 170 L140 82 Q136 40 100 38 Q64 40 60 82 L50 170 L36 170 Z" fill="' + shade(a.hairColor, -18) + '"/>';
      default: return '';
    }
  }

  function hairFront(a, seed) {
    const c = a.hairColor;
    switch (a.hair) {
      case 'bun':
        return '<circle cx="100" cy="34" r="15" fill="' + c + '"/><path d="M60 80 Q58 40 100 38 Q142 40 140 80 Q126 58 100 56 Q74 58 60 80 Z" fill="' + c + '"/><path d="M92 26 L108 42" stroke="' + shade(c, -30) + '" stroke-width="2.5"/>';
      case 'short':
        return '<path d="M58 82 Q54 36 100 34 Q146 36 142 82 L134 64 L124 70 L116 58 L104 66 L94 56 L84 66 L74 58 L66 70 Z" fill="' + c + '"/>';
      case 'ponytail':
        return '<path d="M58 82 Q56 38 100 36 Q144 38 142 82 Q130 56 104 58 Q78 56 58 82 Z" fill="' + c + '"/><rect x="134" y="54" width="10" height="8" fill="#C2456B" transform="rotate(20 139 58)"/>';
      case 'long':
        return '<path d="M58 84 Q56 36 100 34 Q144 36 142 84 Q128 52 104 54 L100 44 L96 54 Q72 52 58 84 Z" fill="' + c + '"/>';
      case 'bob':
        return '<path d="M56 84 Q54 34 100 34 Q146 34 144 84 L144 70 L56 70 Z" fill="' + c + '"/><path d="M60 70 L140 70 L140 62 Q100 54 60 62 Z" fill="' + shade(c, -20) + '"/>';
      case 'slick':
        return '<path d="M58 80 Q56 36 102 34 Q146 38 142 80 Q140 54 112 52 Q80 50 58 80 Z" fill="' + c + '"/><path d="M80 44 Q104 36 128 48" stroke="' + shade(c, 50) + '" stroke-width="3" fill="none"/>';
      case 'cap':
        return '<path d="M58 72 Q58 30 100 30 Q142 30 142 72 Z" fill="#2F3A4F"/><path d="M56 72 L150 72 L168 80 L56 80 Z" fill="#232C3D"/><rect x="92" y="42" width="16" height="12" fill="' + '#C99A3B' + '"/>';
      case 'bald':
        return '<path d="M60 92 Q58 76 64 70 L66 96 Z M140 92 Q142 76 136 70 L134 96 Z" fill="' + c + '"/><path d="M78 48 Q90 42 100 44" stroke="' + shade('#ffffff', -40) + '" stroke-width="3" fill="none" opacity=".5"/>';
      case 'waves':
        return '<path d="M56 86 Q52 32 100 32 Q148 32 144 86 Q138 56 118 54 Q90 50 72 66 Q62 74 56 86 Z" fill="' + c + '"/>';
      case 'veil':
        return '<path d="M60 70 Q100 48 140 70 L140 78 Q100 58 60 78 Z" fill="' + shade(a.hairColor, -30) + '"/>';
      default: return '';
    }
  }

  function torso(a) {
    const o = a.outfitColor, dk = shade(o, -28), acc = a.accent || '#C99A3B';
    const long = a.outfit === 'robe';
    const dress = a.outfit === 'dress';
    let s = '';
    if (long) {
      s += '<path d="M64 140 L136 140 L156 296 L44 296 Z" fill="' + o + '"/>';
      s += '<path d="M100 140 L100 296" stroke="' + dk + '" stroke-width="2"/><path d="M60 214 L140 214 L142 224 L58 224 Z" fill="' + dk + '"/>';
    } else if (dress) {
      s += '<path d="M66 140 L134 140 L138 214 L62 214 Z" fill="' + o + '"/>';
      s += '<path d="M62 210 L138 210 L158 272 L42 272 Z" fill="' + o + '"/><path d="M62 210 L138 210 L140 218 L60 218 Z" fill="' + dk + '"/>';
      s += '<path d="M88 140 L100 158 L112 140 Z" fill="' + a.skin + '"/>';
    } else {
      s += '<path d="M62 140 L138 140 L146 232 L54 232 Z" fill="' + o + '"/>';
      if (a.outfit === 'shirt' || a.outfit === 'polo' || a.outfit === 'uniform') {
        s += '<path d="M84 138 L100 156 L116 138 L112 134 L100 146 L88 134 Z" fill="' + shade(o, 40) + '"/>';
        s += '<path d="M100 156 L100 230" stroke="' + dk + '" stroke-width="2"/>';
        if (a.outfit === 'uniform') s += '<rect x="112" y="166" width="16" height="12" fill="' + dk + '"/><path d="M70 160 L84 160 L82 172 L72 172 Z" fill="' + acc + '"/><rect x="58" y="146" width="22" height="5" fill="' + dk + '"/><rect x="120" y="146" width="22" height="5" fill="' + dk + '"/>';
        if (a.outfit === 'polo') s += '<circle cx="100" cy="164" r="2" fill="' + dk + '"/><circle cx="100" cy="174" r="2" fill="' + dk + '"/>';
      } else if (a.outfit === 'suit') {
        s += '<path d="M88 140 L100 190 L112 140 Z" fill="#F4ECD8"/><path d="M96 146 L104 146 L106 186 L100 194 L94 186 Z" fill="' + acc + '"/>';
        s += '<path d="M84 140 L100 196 L78 168 L86 160 Z M116 140 L100 196 L122 168 L114 160 Z" fill="' + dk + '"/>';
      } else if (a.outfit === 'hoodie') {
        s += '<path d="M70 140 Q100 166 130 140 L124 136 Q100 154 76 136 Z" fill="' + dk + '"/><path d="M92 150 L90 176 M108 150 L110 176" stroke="#F4ECD8" stroke-width="2"/><path d="M72 196 L128 196 L124 222 L76 222 Z" fill="' + dk + '"/>';
      } else if (a.outfit === 'blouse') {
        s += '<path d="M86 140 Q100 158 114 140" fill="' + a.skin + '"/><circle cx="76" cy="180" r="4" fill="' + acc + '"/><circle cx="124" cy="196" r="4" fill="' + acc + '"/><circle cx="96" cy="210" r="4" fill="' + acc + '"/><circle cx="118" cy="164" r="3" fill="' + acc + '"/>';
      } else {
        s += '<path d="M88 140 Q100 150 112 140" stroke="' + dk + '" stroke-width="4" fill="none"/>';
      }
    }
    return s;
  }

  function arms(a) {
    const o = a.outfitColor, sk = a.skin;
    return '<path d="M64 142 L44 198 L58 206 L76 158 Z" fill="' + shade(o, -12) + '"/>' +
      '<path d="M136 142 L156 198 L142 206 L124 158 Z" fill="' + shade(o, -12) + '"/>' +
      '<path d="' + blob(HAND_L[0], HAND_L[1], 10, 9, 9, 3, 0.18) + '" fill="' + sk + '"/>' +
      '<path d="' + blob(HAND_R[0], HAND_R[1], 10, 9, 9, 5, 0.18) + '" fill="' + sk + '"/>';
  }

  function legs(a) {
    if (a.outfit === 'robe') return a.ghost ? '' : '<path d="M78 292 L98 292 L98 300 L72 300 Z M102 292 L122 292 L128 300 L102 300 Z" fill="#5A4A3C"/>';
    const pants = a.outfit === 'dress' ? a.skin : (a.pants || '#3A3632');
    return '<rect x="78" y="226" width="19" height="62" fill="' + pants + '"/><rect x="103" y="226" width="19" height="62" fill="' + pants + '"/>' +
      '<path d="M74 286 L98 286 L98 298 L66 298 Z M102 286 L126 286 L134 298 L102 298 Z" fill="' + (a.shoes || '#231A14') + '"/>';
  }

  function accessories(a) {
    let s = '';
    a.acc.forEach((k) => {
      if (k === 'glasses') s += '<circle cx="84" cy="86" r="10" fill="none" stroke="' + INK + '" stroke-width="2.5"/><circle cx="116" cy="86" r="10" fill="none" stroke="' + INK + '" stroke-width="2.5"/><path d="M94 86 L106 86" stroke="' + INK + '" stroke-width="2.5"/>';
      if (k === 'sunglasses') s += '<path d="M70 78 L96 78 L94 94 L74 94 Z M104 78 L130 78 L126 94 L106 94 Z" fill="' + INK + '"/><path d="M96 82 L104 82" stroke="' + INK + '" stroke-width="3"/><path d="M76 82 L84 82" stroke="#5A4A3C" stroke-width="2"/>';
      if (k === 'amulets') s += '<path d="M80 140 L100 168 L120 140" stroke="#5A4A3C" stroke-width="1.5" fill="none"/><rect x="95" y="166" width="10" height="13" fill="#C99A3B"/><rect x="84" y="154" width="8" height="10" fill="#C99A3B" transform="rotate(-20 88 159)"/><rect x="108" y="154" width="8" height="10" fill="#C99A3B" transform="rotate(20 112 159)"/>';
      if (k === 'goldchain') s += '<path d="M76 140 Q100 170 124 140" stroke="#E0BE6A" stroke-width="6" fill="none" stroke-dasharray="5 2"/>';
      if (k === 'mic') s += '<path d="M80 160 Q74 190 70 224" stroke="' + INK + '" stroke-width="1" fill="none"/><rect x="76" y="154" width="8" height="10" fill="' + INK + '"/>';
      if (k === 'rings') s += '<circle cx="46" cy="204" r="3.5" fill="none" stroke="#E0BE6A" stroke-width="2.5"/><circle cx="54" cy="212" r="3.5" fill="none" stroke="#E0BE6A" stroke-width="2.5"/><circle cx="58" cy="202" r="3.5" fill="none" stroke="#E0BE6A" stroke-width="2.5"/>';
      if (k === 'watch') s += '<rect x="42" y="190" width="20" height="8" fill="#C99A3B" transform="rotate(20 52 194)"/><circle cx="52" cy="194" r="4" fill="#F4ECD8"/>';
      if (k === 'bracelet') s += '<g fill="#B85C7A"><circle cx="44" cy="194" r="3"/><circle cx="50" cy="196" r="3"/><circle cx="56" cy="198" r="3"/></g><g fill="#4A6B5D"><circle cx="46" cy="188" r="2.6"/><circle cx="52" cy="190" r="2.6"/><circle cx="58" cy="192" r="2.6"/></g>';
      if (k === 'beads') s += '<path d="M78 142 Q100 188 122 142" stroke="#8A6E4B" stroke-width="5" fill="none" stroke-dasharray="1 5" stroke-linecap="round"/><rect x="94" y="164" width="14" height="8" fill="#F4ECD8" stroke="#8B2626" stroke-width="1.2"/>';
      if (k === 'lanyard') s += '<path d="M84 140 L100 178 L116 140" stroke="#2F5D8A" stroke-width="3" fill="none"/><rect x="90" y="176" width="20" height="26" fill="#F4ECD8"/><rect x="94" y="180" width="12" height="10" fill="#9DB8B5"/>';
      if (k === 'bag') s += '<path d="M128 146 L158 236" stroke="#5A4A3C" stroke-width="3"/><path d="M140 236 L170 236 L174 276 L136 276 Z" fill="' + (a.bagColor || '#8A6E4B') + '"/><path d="M146 246 L164 246" stroke="' + INK + '" stroke-width="1.5" stroke-dasharray="3 2"/>';
    });
    return s;
  }

  function prop(a) {
    switch (a.prop) {
      case 'lottery': return '<g transform="rotate(-14 52 200)"><rect x="34" y="186" width="36" height="20" fill="#F2D16B"/><path d="M38 192 H64 M38 198 H58" stroke="' + INK + '" stroke-width="1.5"/></g>' + '<path d="' + blob(HAND_L[0], HAND_L[1] + 3, 9, 7, 8, 11, 0.2) + '" fill="' + a.skin + '"/>';
      case 'coffee': return '<path d="M140 180 L160 180 L157 206 L143 206 Z" fill="#F4ECD8"/><rect x="138" y="176" width="24" height="5" fill="#8A6E4B"/><rect x="141" y="190" width="18" height="7" fill="#4A6B5D"/>';
      case 'wallet': return '<rect x="36" y="200" width="28" height="18" fill="#7A5235" transform="rotate(-8 50 209)"/><path d="M40 206 L60 203" stroke="#523621" stroke-width="1.5"/>';
      case 'phone': return '<rect x="142" y="180" width="16" height="28" fill="' + INK + '"/><rect x="144" y="183" width="12" height="20" fill="#7C8FA6"/>';
      case 'ringlight': return '<path d="M150 204 L162 136" stroke="' + INK + '" stroke-width="4"/><circle cx="164" cy="118" r="20" fill="none" stroke="#F4ECD8" stroke-width="7"/><circle cx="164" cy="118" r="20" fill="none" stroke="' + INK + '" stroke-width="1.2" stroke-dasharray="2 3"/>';
      case 'laptop': return '<path d="M26 190 L70 182 L74 214 L30 222 Z" fill="#9A9690"/><circle cx="50" cy="202" r="4" fill="#E5DEC9"/>';
      case 'selfie': return '<path d="M148 204 L170 120" stroke="' + INK + '" stroke-width="3"/><rect x="160" y="96" width="20" height="30" fill="' + INK + '" transform="rotate(14 170 111)"/>';
      case 'flashlight': return '<rect x="138" y="196" width="34" height="11" fill="#3E4A3D" transform="rotate(-20 155 201)"/><path d="M170 186 L196 166 L198 186 L174 198 Z" fill="#F2D16B" opacity=".35"/>';
      default: return '';
    }
  }

  function puppetSVG(customer, expr) {
    const a = Object.assign({ acc: [] }, customer.avatar);
    const seed = hash(customer.id);
    let s = '<svg viewBox="0 0 200 320" aria-hidden="true">';
    s += '<g class="sway">';
    if (!a.ghost) s += '<rect x="95" y="292" width="10" height="40" fill="#8A6A48"/><rect x="95" y="292" width="4" height="40" fill="#A6865F"/>';
    s += hairBack(a);
    s += legs(a);
    s += torso(a);
    s += arms(a);
    s += '<rect x="89" y="112" width="22" height="32" fill="' + shade(a.skin, -14) + '"/>';
    s += '<path d="' + blob(60, 90, 7, 10, 7, seed + 1, 0.2) + '" fill="' + a.skin + '"/><path d="' + blob(140, 90, 7, 10, 7, seed + 2, 0.2) + '" fill="' + a.skin + '"/>';
    s += '<path d="' + blob(100, 84, 41, 45, 18, seed, 0.06) + '" fill="' + a.skin + '"/>';
    s += '<g class="face-wrap">' + face(expr, a) + '</g>';
    s += hairFront(a, seed);
    s += accessories(a);
    s += prop(a);
    s += '</g></svg>';
    return s;
  }

  // ---------- backdrops (viewBox 0 0 360 300) ----------
  const BACKDROPS = {
    1: () => '<svg viewBox="0 0 360 300" preserveAspectRatio="xMidYMid slice">' +
      '<rect width="360" height="300" fill="#3E4A5C"/>' +
      '<path d="M0 170 L0 110 L30 110 L30 90 L64 90 L64 120 L96 120 L96 70 L130 70 L130 130 L230 130 L230 84 L262 84 L262 110 L300 110 L300 76 L332 76 L332 120 L360 120 L360 170 Z" fill="#33404F"/>' +
      '<g fill="#F2D16B" opacity=".55"><rect x="104" y="82" width="6" height="6"/><rect x="116" y="96" width="6" height="6"/><rect x="240" y="96" width="6" height="6"/><rect x="310" y="88" width="6" height="6"/><rect x="40" y="100" width="6" height="6"/></g>' +
      '<rect x="0" y="0" width="360" height="40" fill="#9A958D"/><rect x="0" y="36" width="360" height="10" fill="#7E7972"/>' +
      '<path d="M0 0 L360 0 L360 6 L0 6 Z" fill="#B5B0A6"/><g fill="#7E7972"><rect x="20" y="8" width="4" height="22"/><rect x="70" y="8" width="4" height="22"/><rect x="120" y="8" width="4" height="22"/><rect x="236" y="8" width="4" height="22"/><rect x="286" y="8" width="4" height="22"/><rect x="336" y="8" width="4" height="22"/></g>' +
      '<rect x="14" y="46" width="44" height="210" fill="#A9A49B"/><rect x="46" y="46" width="12" height="210" fill="#8E8981"/>' +
      '<rect x="302" y="46" width="44" height="210" fill="#A9A49B"/><rect x="302" y="46" width="12" height="210" fill="#8E8981"/>' +
      '<path d="M20 120 L40 118 M24 150 L50 152 M310 100 L336 104" stroke="#6E6A63" stroke-width="2"/>' +
      '<rect x="306" y="160" width="36" height="26" fill="#F4ECD8" transform="rotate(4 324 173)"/><path d="M312 168 H336 M312 176 H330" stroke="#8B2626" stroke-width="2"/>' +
      '<path d="M0 60 Q90 100 180 64 Q270 30 360 70" stroke="#231A14" stroke-width="2" fill="none"/><path d="M0 74 Q120 120 250 60" stroke="#231A14" stroke-width="1.5" fill="none"/>' +
      '<g class="bulb-swing"><path d="M250 46 L250 98" stroke="#231A14" stroke-width="2"/><path d="M216 254 L250 104 L284 254 Z" fill="#F2D16B" opacity=".14"/><rect x="244" y="96" width="12" height="8" fill="#5A4A3C"/><circle cx="250" cy="110" r="9" fill="#F2D16B"/></g>' +
      '<rect x="0" y="246" width="360" height="54" fill="#5E5A54"/><path d="M0 246 L360 246 L360 252 L0 252 Z" fill="#6E6A63"/><path d="M60 270 L90 262 L104 276 M250 280 L270 268" stroke="#4A4641" stroke-width="2" fill="none"/>' +
      '</svg>',
    2: () => '<svg viewBox="0 0 360 300" preserveAspectRatio="xMidYMid slice">' +
      '<rect width="360" height="300" fill="#9DB8B5"/>' +
      '<rect y="0" width="360" height="22" fill="#E9DEC2"/><rect y="20" width="360" height="5" fill="#C9B88F"/>' +
      '<rect y="168" width="360" height="90" fill="#E9DEC2"/><rect y="164" width="360" height="6" fill="#C9B88F"/>' +
      '<path d="M40 120 L44 100 L60 110 M300 70 L310 90" stroke="#86A19E" stroke-width="2" fill="none"/>' +
      '<g transform="rotate(-3 54 80)"><rect x="24" y="44" width="62" height="78" fill="#F4ECD8"/><rect x="24" y="44" width="62" height="18" fill="#8B2626"/><circle cx="55" cy="40" r="3" fill="#231A14"/>' +
      '<g fill="#C9B88F"><rect x="30" y="68" width="8" height="7"/><rect x="42" y="68" width="8" height="7"/><rect x="54" y="68" width="8" height="7"/><rect x="66" y="68" width="8" height="7"/><rect x="30" y="80" width="8" height="7"/><rect x="42" y="80" width="8" height="7"/><rect x="66" y="80" width="8" height="7"/><rect x="30" y="92" width="8" height="7"/><rect x="42" y="92" width="8" height="7"/><rect x="54" y="92" width="8" height="7"/><rect x="66" y="92" width="8" height="7"/></g><rect x="54" y="80" width="8" height="7" fill="#8B2626"/></g>' +
      '<rect x="262" y="48" width="78" height="96" fill="#5D7A86"/><rect x="266" y="52" width="34" height="88" fill="#7FA0A8"/><rect x="302" y="52" width="34" height="88" fill="#7FA0A8"/>' +
      '<g stroke="#5D7A86" stroke-width="3"><path d="M266 64 H300 M266 78 H300 M266 92 H300 M266 106 H300 M266 120 H300 M302 64 H336 M302 78 H336 M302 92 H336 M302 106 H336 M302 120 H336"/></g>' +
      '<rect x="176" y="22" width="8" height="22" fill="#5A4A3C"/>' +
      '<g class="fan-blades"><path d="M180 26 L250 18 L250 30 Z" fill="#E9DEC2"/><path d="M180 26 L110 34 L110 22 Z" fill="#E9DEC2"/><circle cx="180" cy="26" r="8" fill="#5A4A3C"/></g>' +
      '<path d="M120 60 Q140 84 160 60" stroke="#C2456B" stroke-width="5" fill="none" stroke-dasharray="3 3"/><rect x="134" y="74" width="12" height="14" fill="#F4ECD8"/><path d="M118 56 L162 56" stroke="#8A6A48" stroke-width="4"/>' +
      '<rect x="0" y="250" width="360" height="50" fill="#8A6A48"/><g stroke="#6E5236" stroke-width="2"><path d="M0 266 H360 M0 284 H360 M60 250 V266 M160 266 V284 M260 250 V266 M320 284 V300 M100 284 V300"/></g>' +
      '</svg>',
    3: () => {
      let flames = '';
      for (let i = 0; i < 6; i++) {
        const x = 18 + i * 56;
        flames += '<path d="M' + x + ' 150 Q' + (x + 6) + ' 118 ' + (x + 20) + ' 100 Q' + (x + 16) + ' 120 ' + (x + 28) + ' 126 Q' + (x + 36) + ' 104 ' + (x + 34) + ' 84 Q' + (x + 50) + ' 116 ' + (x + 40) + ' 150 Z" fill="#C99A3B"/>';
        flames += '<path d="M' + (x + 14) + ' 150 Q' + (x + 20) + ' 134 ' + (x + 28) + ' 132 Q' + (x + 30) + ' 142 ' + (x + 26) + ' 150 Z" fill="#6E1D1D"/>';
      }
      return '<svg viewBox="0 0 360 300" preserveAspectRatio="xMidYMid slice">' +
        '<rect width="360" height="300" fill="#7A2424"/>' +
        '<rect x="0" y="0" width="360" height="20" fill="#561616"/>' +
        '<rect x="8" y="30" width="344" height="190" fill="#561616"/>' +
        '<g>' + flames + '</g>' +
        '<g transform="translate(0 92) scale(1 -1) translate(0 -232)" opacity=".85">' + flames + '</g>' +
        '<path d="M8 30 L352 30 L352 38 L8 38 Z M8 212 L352 212 L352 220 L8 220 Z" fill="#C99A3B"/>' +
        '<path d="M120 30 V220 M240 30 V220" stroke="#C99A3B" stroke-width="6"/>' +
        '<g><path d="M24 196 L62 196 L56 230 L30 230 Z" fill="#8A6424"/><rect x="20" y="190" width="46" height="8" fill="#C99A3B"/>' +
        '<path d="M38 190 V150 M44 190 V146 M50 190 V152" stroke="#8B5E3C" stroke-width="2"/><circle cx="38" cy="150" r="2" fill="#E07B39"/><circle cx="44" cy="146" r="2" fill="#E07B39"/><circle cx="50" cy="152" r="2" fill="#E07B39"/>' +
        '<path class="smoke-rise" d="M44 142 Q36 126 46 112 Q56 98 44 84" stroke="#E5DEC9" stroke-width="4" fill="none" stroke-linecap="round"/></g>' +
        '<g><rect x="312" y="150" width="8" height="70" fill="#8A6424"/><path d="M300 150 L332 150 L324 128 L308 128 Z" fill="#F2D16B"/></g>' +
        '<rect x="0" y="238" width="360" height="62" fill="#6E4A2E"/><path d="M0 238 L360 238 L360 246 L0 246 Z" fill="#8A6424"/>' +
        '</svg>';
    },
    4: () => '<svg viewBox="0 0 360 300" preserveAspectRatio="xMidYMid slice">' +
      '<rect width="360" height="300" fill="#5E1A26"/>' +
      '<path d="M40 300 L40 120 Q40 20 180 14 Q320 20 320 120 L320 300 Z" fill="#C99A3B"/>' +
      '<path d="M62 300 L62 128 Q62 40 180 34 Q298 40 298 128 L298 300 Z" fill="#E9DEC2"/>' +
      '<path d="M84 300 L84 136 Q84 60 180 54 Q276 60 276 136 L276 300 Z" fill="#B0832F"/>' +
      '<path d="M104 300 L104 144 Q104 78 180 72 Q256 78 256 144 L256 300 Z" fill="#7A2424"/>' +
      '<path d="M180 14 L172 0 L188 0 Z M150 20 L140 6 L156 8 Z M210 20 L220 6 L204 8 Z" fill="#C99A3B"/>' +
      '<path d="M120 300 L180 66 L240 300 Z" fill="#F4ECD8" opacity=".16"/>' +
      '<path d="M0 0 L70 0 Q60 80 74 160 Q60 230 80 300 L0 300 Z" fill="#8B2626"/><path d="M20 0 Q14 150 30 300 M46 0 Q40 150 56 300" stroke="#6E1D1D" stroke-width="5" fill="none"/>' +
      '<path d="M360 0 L290 0 Q300 80 286 160 Q300 230 280 300 L360 300 Z" fill="#8B2626"/><path d="M340 0 Q346 150 330 300 M314 0 Q320 150 304 300" stroke="#6E1D1D" stroke-width="5" fill="none"/>' +
      '<path d="M0 0 L360 0 L360 26 Q300 40 240 26 Q180 44 120 26 Q60 40 0 26 Z" fill="#6E1D1D"/><path d="M0 26 Q60 40 120 26 Q180 44 240 26 Q300 40 360 26" stroke="#C99A3B" stroke-width="3" fill="none"/>' +
      '<rect x="0" y="252" width="360" height="48" fill="#4A2A1C"/><path d="M0 252 H360" stroke="#C99A3B" stroke-width="3"/>' +
      '</svg>'
  };

  // ---------- incense drama gauge ----------
  function incense(drama) {
    const len = 84 * (1 - drama / 100);
    const tip = 10 + len;
    return '<svg viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">' +
      '<rect x="0" y="5" width="10" height="5" fill="#8B2626"/>' +
      '<rect x="10" y="6.4" width="' + len.toFixed(1) + '" height="2.2" fill="#8B5E3C"/>' +
      (len > 0.5 ? '<rect x="' + (tip - 2).toFixed(1) + '" y="6.1" width="2.6" height="2.8" fill="#8B2626" class="ember"/>' : '') +
      '<path class="smoke-wisp" d="M' + tip.toFixed(1) + ' 5 Q' + (tip - 2).toFixed(1) + ' 2.5 ' + (tip + 1).toFixed(1) + ' 0" stroke="#A8A08C" stroke-width="0.8" fill="none"/>' +
      '<g fill="#9A958D">' + (drama > 10 ? '<rect x="' + (tip + 4) + '" y="11.5" width="2" height="1"/>' : '') + (drama > 40 ? '<rect x="' + (tip + 9) + '" y="12" width="3" height="1"/>' : '') + (drama > 70 ? '<rect x="' + (tip + 6) + '" y="12.6" width="2" height="1"/>' : '') + '</g>' +
      '</svg>';
  }

  // ---------- public renderer ----------
  function createUI(app, eng, data) {
    const $ = (sel) => app.querySelector(sel);
    const hud = $('#hud'), backdrop = $('#backdrop'), pwrap = $('#puppet-wrap'), bubble = $('#bubble'), toast = $('#toast'), table = $('#table'), overlay = $('#overlay');
    const ui = { lang: 'th', muted: false, backTier: 0, visitKey: null, local: {} };

    const t = (k) => (data.ui[ui.lang][k] !== undefined ? data.ui[ui.lang][k] : k);
    const L = (o) => (o ? o[ui.lang] || o.th : '');
    ui.t = t; ui.L = L;

    function renderHUD(s) {
      const tierName = s ? L(eng.tiers[s.tier - 1].name) : '';
      hud.innerHTML = '<div class="hud-wrap"><span class="pin l"></span><span class="pin r"></span><div class="hud-sign">' +
        (s ? '<div class="hud-day"><small>' + t('day') + '</small><b>' + s.day + '</b><small>' + (s.endless ? t('endlessBadge') : '/ ' + data.config.maxDays) + '</small></div>' +
          '<div class="hud-stats"><span class="money">' + t('money') + ' ' + fmt(s.money) + '</span><span class="rep">' + t('rep') + ' ' + s.rep + '</span>' + (s.buff.repDouble ? '<span class="buff">' + t('blessed') + '</span>' : '') + '</div>' +
          '<div class="incense" title="' + esc(tierName) + '"><span>' + t('drama') + '</span>' + incense(s.drama) + '<span class="pct">' + s.drama + '%</span></div>'
          : '<div class="hud-day"><b>' + t('title') + '</b></div><div></div><div></div>') +
        '<div class="hud-btns"><button class="hud-btn" data-act="lang">' + (ui.lang === 'th' ? 'EN' : 'TH') + '</button>' +
        '<button class="hud-btn" data-act="sound" aria-label="' + t('sound') + '">' + use(ui.muted ? 'ico-sound-off' : 'ico-sound-on') + '</button></div>' +
        '</div></div>';
    }

    function renderBackdrop(tier) {
      if (ui.backTier === tier) return;
      ui.backTier = tier;
      backdrop.innerHTML = BACKDROPS[tier]();
    }

    function puppetExpression(s) {
      const v = s.visit;
      if (s.phase === 'upsell' && ui.local.item && ui.local.mult) {
        const c = eng.chanceFor(s, ui.local.item, ui.local.mult);
        if (c < 40) return 'suspicious';
        if (c >= 70) return v.expression === 'shocked' ? 'shocked' : 'happy';
      }
      return v.expression;
    }

    function clueChip(clue, withDesc, pop) {
      const tag = data.tags[clue.tag];
      return '<div class="tagchip' + (pop ? ' pop' : '') + (withDesc ? '' : ' mini') + '" style="left:' + clue.x + '%;top:' + clue.y + '%"><b>[' + esc(L(tag)) + ']</b><small>' + esc(L(clue.desc)) + '</small></div>';
    }

    /** Draw/refresh the customer puppet. Returns true if a new customer entered. */
    function renderPuppet(s) {
      const showing = s.visit && ['consult', 'upsell', 'outcome', 'bribe'].indexOf(s.phase) !== -1;
      if (!showing) { pwrap.innerHTML = ''; ui.visitKey = null; return false; }
      const cust = eng.current(s);
      const key = s.day + ':' + s.queueIndex + ':' + cust.id;
      const expr = puppetExpression(s);
      if (ui.visitKey !== key) {
        ui.visitKey = key;
        ui.local = {};
        pwrap.innerHTML = '<div class="puppet enter' + (cust.avatar.ghost ? ' ghost' : '') + '" data-expr="' + expr + '">' + puppetSVG(cust, expr) + '</div>';
        renderClues(s);
        return true;
      }
      const p = pwrap.querySelector('.puppet');
      if (p && p.dataset.expr !== expr) {
        p.dataset.expr = expr;
        p.querySelector('.face-wrap').innerHTML = face(expr, Object.assign({ acc: [] }, cust.avatar));
      }
      renderClues(s);
      return false;
    }

    function renderClues(s) {
      const cust = eng.current(s);
      const p = pwrap.querySelector('.puppet');
      if (!p) return;
      p.querySelectorAll('.clue, .tagchip').forEach((n) => n.remove());
      let html = '';
      cust.clues.forEach((c) => {
        const found = s.visit.cluesFound.indexOf(c.id) !== -1;
        html += '<button class="clue' + (found ? ' found' : '') + '" data-act="clue" data-id="' + c.id + '" style="left:' + c.x + '%;top:' + c.y + '%" aria-label="' + t('tapClues') + '"></button>';
        if (found) html += clueChip(c, ui.local.fresh === c.id, ui.local.fresh === c.id);
      });
      p.insertAdjacentHTML('beforeend', html);
    }

    function say(who, text) {
      if (!text) { bubble.hidden = true; return; }
      bubble.hidden = false;
      bubble.className = 'bubble';
      void bubble.offsetWidth;
      bubble.className = 'bubble say';
      bubble.innerHTML = '<div class="inner">' + (who ? '<span class="who">' + esc(who) + '</span>' : '') + esc(text) + '</div><span class="tail"></span>';
    }

    function renderBubble(s) {
      if (!s.visit || ['consult', 'upsell', 'outcome', 'bribe'].indexOf(s.phase) === -1) { say(null, null); return; }
      const cust = eng.current(s);
      const name = L(cust.name);
      if (s.phase === 'consult') return say(name, L(cust.intro));
      const expr = puppetExpression(s);
      const map = { normal: 'reactNormal', happy: 'reactHappy', shocked: 'reactShocked', suspicious: 'reactSuspicious' };
      say(name, t(map[expr]));
    }

    function showToast(text, bad) {
      toast.hidden = false;
      toast.className = 'toast' + (bad ? ' bad' : '');
      toast.textContent = text;
      clearTimeout(ui.toastT);
      ui.toastT = setTimeout(() => { toast.hidden = true; }, 3200);
    }

    // ---------- table ----------
    function tableConsult(s) {
      const v = s.visit;
      const key = 'consult:' + ui.visitKey;
      if (table.dataset.key === key) {
        table.querySelectorAll('.card').forEach((c, i) => c.classList.toggle('flipped', v.flipped[i]));
        return;
      }
      table.dataset.key = key;
      const capName = { good: { th: 'ดวงดี', en: 'Good' }, neutral: { th: 'กลางๆ', en: 'So-so' }, bad: { th: 'ดวงตก', en: 'Bad' } };
      let cards = '';
      v.cards.forEach((f, i) => {
        cards += '<button class="card' + (v.flipped[i] ? ' flipped' : '') + '" data-act="flip" data-i="' + i + '" aria-label="card ' + (i + 1) + '"><span class="flip">' +
          '<span class="face back">' + use('card-back') + '</span>' +
          '<span class="face front">' + use('card-' + f) + '<span class="cap">' + L(capName[f]) + '</span></span></span></button>';
      });
      table.innerHTML = '<div class="hint">' + t('flipHint') + '</div><div class="cards">' + cards + '</div>' +
        '<div class="readings">' +
        '<button class="btn" data-act="read" data-type="truth">' + t('truth') + '<small>' + t('truthSub') + '</small></button>' +
        '<button class="btn" data-act="read" data-type="flatter">' + t('flatter') + '<small>' + t('flatterSub') + '</small></button>' +
        '<button class="btn" data-act="read" data-type="scare">' + t('scare') + '<small>' + t('scareSub') + '</small></button>' +
        '</div>';
    }

    function tableUpsell(s) {
      table.dataset.key = 'upsell';
      const items = data.items.filter((it) => it.minTier <= s.tier);
      const inStock = items.filter((it) => (s.stock[it.id] || 0) > 0);
      const loc = ui.local;
      if (loc.item && !(s.stock[loc.item] > 0)) loc.item = null;
      let drawer = '';
      inStock.forEach((it) => {
        drawer += '<button class="charm' + (loc.item === it.id ? ' sel' : '') + '" data-act="pick" data-id="' + it.id + '">' + use('ico-' + it.id) + esc(L(it.name)) + '<span class="qty">' + s.stock[it.id] + '</span></button>';
      });
      let mood = '';
      if (loc.item && loc.mult) {
        const c = eng.chanceFor(s, loc.item, loc.mult);
        const price = eng.items[loc.item].basePrice * loc.mult;
        mood = '<b>' + t('money') + ' ' + fmt(price) + '</b>' + t(c >= 70 ? 'moodHigh' : c >= 40 ? 'moodMid' : 'moodLow');
      } else {
        mood = t('pickItem');
      }
      const priceBtn = (m, k) => {
        const p = loc.item ? fmt(eng.items[loc.item].basePrice * m) : '—';
        return '<button class="btn' + (loc.mult === m ? ' sel' : '') + '" data-act="price" data-m="' + m + '"' + (loc.item ? '' : ' disabled') + '>' + t(k) + '<small>' + m + 'x · ' + p + '</small></button>';
      };
      table.innerHTML = '<div class="upsell">' +
        (inStock.length ? '<div class="drawer">' + drawer + '</div>' : '<div class="empty-drawer">' + t('noStock') + '</div>') +
        '<div class="tray-row"><div class="tray">' + (loc.item ? use('ico-' + loc.item, 'on-tray') : '') + use('phan', 'phan') + '</div><div class="mood">' + mood + '</div></div>' +
        '<div class="prices">' + priceBtn(1, 'price1') + priceBtn(2, 'price2') + priceBtn(4, 'price4') + '</div>' +
        '<div class="deal-row"><button class="btn gold" data-act="deal"' + (loc.item && loc.mult ? '' : ' disabled') + '>' + use('ico-bell', 'ico') + t('ringBell') + '</button>' +
        '<button class="btn wood" data-act="letgo">' + t('letGo') + '</button></div>' +
        '</div>';
    }

    function deltaChips(d) {
      const chip = (label, val, money) => {
        if (!val) return '';
        const cls = val > 0 ? (label === t('drama') ? 'down' : 'up') : (label === t('drama') ? 'up' : 'down');
        return '<span class="' + cls + '">' + label + ' ' + (val > 0 ? '+' : '') + (money ? fmt(val) : val) + '</span>';
      };
      return '<div class="deltas">' + chip(t('money'), d.money, true) + chip(t('rep'), d.rep) + chip(t('drama'), d.drama) + '</div>';
    }

    function tableOutcome(s) {
      table.dataset.key = 'outcome';
      const v = s.visit;
      let title, cls = '';
      if (v.outcome === 'scam') { title = t('sold'); cls = 'good'; }
      else if (v.outcome === 'fail') { title = t('refused'); cls = 'bad'; }
      else if (v.outcome === 'released') { title = t('released'); }
      else { title = t('paid'); cls = 'good'; }
      const last = s.queueIndex >= s.queue.length - 1;
      table.innerHTML = '<div class="outcome"><div class="slip-wrap"><div class="slip ' + cls + '"><h3>' + title + '</h3>' + deltaChips(v.deltas) + '</div></div>' +
        '<button class="btn wood" data-act="next">' + t(last ? 'lastOne' : 'next') + '</button></div>';
    }

    function tableIdle() {
      table.dataset.key = 'idle';
      table.innerHTML = '<div class="tray-row" style="flex:1"><div class="tray">' + use('phan', 'phan') + '</div></div>';
    }

    function renderTable(s) {
      if (!s) return tableIdle();
      if (s.phase === 'consult') return tableConsult(s);
      if (s.phase === 'upsell') return tableUpsell(s);
      if (s.phase === 'outcome' || (s.phase === 'bribe' && s.bribeReturn === 'outcome')) return tableOutcome(s);
      if (s.phase === 'bribe' && s.bribeReturn === 'upsell') return tableUpsell(s);
      return tableIdle();
    }

    // ---------- overlays ----------
    function sheet(inner, cls) {
      return '<div class="sheet-wrap"><div class="sheet ' + (cls || '') + '">' + inner + '</div></div>';
    }

    function newsText(n) {
      const cust = n.customerId ? eng.customers[n.customerId] : null;
      const name = cust ? L(cust.name) : '';
      if (n.generic) return L(data.genericNews[n.key]).replace('{name}', name);
      return L(cust.news[n.key]);
    }

    function overlayDayEnd(s) {
      let posts = '';
      const handles = data.newsHandles;
      const list = s.news.length ? s.news : [{ key: 'quiet', generic: true }];
      list.forEach((n, i) => {
        posts += '<div class="post' + (n.alert ? ' alert' : '') + '"><div class="av"></div><div><div class="h">' + handles[(s.day + i) % handles.length] + '</div><div class="t">' + esc(newsText(n)) + '</div></div></div>';
      });
      return sheet('<h2>' + t('newsTitle') + '<small>' + t('day') + ' ' + s.day + '</small></h2>' + posts +
        '<div class="rentline"><span>' + t('rentPaid') + '</span><span class="down">-' + fmt(s.lastRent) + '</span></div>' +
        '<button class="btn wood" data-act="dayok">' + t('closeShop') + '</button>', 'newspaper');
    }

    function overlayPrep(s) {
      const st = eng.upgradeStatus(s);
      let up = '<div class="upgrade-box"><div class="tiername">' + t('tierLabel') + ' ' + s.tier + ' · ' + esc(L(eng.tiers[s.tier - 1].name)) + '</div>';
      if (st.reason === 'max') up += '<div>' + t('maxTier') + '</div>';
      else {
        up += '<button class="btn gold" data-act="upgrade"' + (st.ok ? '' : ' disabled') + '>' + t('upgradeTo') + ' ' + esc(L(st.next.name)) + '<small>' + t('money') + ' ' + fmt(st.next.upgradeCost) + ' · ' + t('rep') + ' ' + st.next.minRep + '+</small></button>';
        if (st.reason === 'rep') up += '<div class="need">' + t('needRep') + ' ' + st.next.minRep + '</div>';
      }
      up += '</div>';
      let rows = '';
      data.items.forEach((it) => {
        const locked = it.minTier > s.tier;
        rows += '<div class="prep-row' + (locked ? ' locked' : '') + '">' + use('ico-' + it.id) +
          '<div class="nm">' + esc(L(it.name)) + '<small>' + t('cost') + ' ' + fmt(it.cost) + ' · ' + t('owned') + ' ' + (s.stock[it.id] || 0) + '</small></div>' +
          (locked ? '<span>' + t('tierLabel') + ' ' + it.minTier + '</span>' : '<button class="btn" data-act="buy" data-id="' + it.id + '"' + (s.money >= it.cost ? '' : ' disabled') + '>+1</button>') +
          '</div>';
      });
      return sheet('<h2>' + t('prepTitle') + '<small>' + t('money') + ' ' + fmt(s.money) + ' · ' + t('rep') + ' ' + s.rep + '</small></h2>' + up +
        '<div class="section-title">' + t('restock') + '</div>' + rows +
        '<button class="btn wood" data-act="openday">' + t('openDay') + '</button>');
    }

    function overlayBribe(s) {
      const cost = Math.floor(s.money * data.config.bribe.moneyShare);
      return sheet('<h2>' + t('bribeTitle') + '</h2><p>' + t('bribeText') + '</p><div class="cost">' + t('bribeCost') + ' ' + t('money') + ' ' + fmt(cost) + '</div>' +
        '<button class="btn gold" data-act="bribe-yes">' + t('bribeYes') + '</button><button class="btn wood" data-act="bribe-no">' + t('bribeNo') + '</button>', 'bribe');
    }

    function overlayEnded(s) {
      const e = data.endings[s.ending];
      const day10 = ['trueGuru', 'richScammer', 'normal'].indexOf(s.ending) !== -1;
      const stamp = { good: 'ico-lotus', rich: 'ico-coin', normal: 'ico-lotus', bad: 'card-bad' }[e.kind];
      const stats = t('statsLine').replace('{sold}', s.stats.sold).replace('{truth}', s.stats.truth);
      return sheet('<div class="stamp">' + use(stamp) + '</div><h2>' + esc(L(e.title)) + '</h2><p>' + esc(L(e.text)) + '</p>' +
        '<div class="stats">' + t('day') + ' ' + s.day + ' · ' + t('money') + ' ' + fmt(s.money) + ' · ' + t('rep') + ' ' + s.rep + '<br>' + stats + '</div>' +
        (day10 ? '<button class="btn gold" data-act="endless">' + t('endless') + '</button>' : '') +
        '<button class="btn wood" data-act="restart">' + t('restart') + '</button>', 'ending ' + e.kind);
    }

    function overlayTitle(hasSave) {
      return sheet('<div class="title-sign"><div class="title-art">' + use('card-back') + use('card-good') + use('card-bad') + '</div>' +
        '<div class="logo">' + data.ui.th.title + '</div><div class="logo-en">' + data.ui.en.title + '</div><p>' + t('subtitle') + '</p></div>' +
        (hasSave ? '<button class="btn gold" data-act="continue">' + t('continue') + '</button>' : '') +
        '<button class="btn wood" data-act="new">' + t('newGame') + '</button>' +
        '<div class="lang-row"><button class="btn' + (ui.lang === 'th' ? ' sel' : '') + '" data-act="setlang" data-l="th">ไทย</button><button class="btn' + (ui.lang === 'en' ? ' sel' : '') + '" data-act="setlang" data-l="en">English</button></div>');
    }

    function renderOverlay(s, opts) {
      let html = '';
      if (opts && opts.title) html = overlayTitle(opts.hasSave);
      else if (s && s.phase === 'bribe') html = overlayBribe(s);
      else if (s && s.phase === 'dayEnd') html = overlayDayEnd(s);
      else if (s && s.phase === 'prep') html = overlayPrep(s);
      else if (s && s.phase === 'ended') html = overlayEnded(s);
      if (!html) { overlay.hidden = true; overlay.innerHTML = ''; overlay.dataset.key = ''; return; }
      const key = (opts && opts.title ? 'title' : s.phase) + ':' + ui.lang;
      const keepScroll = overlay.dataset.key === key;
      const sc = keepScroll && overlay.querySelector('.sheet') ? overlay.querySelector('.sheet').scrollTop : 0;
      overlay.hidden = false;
      overlay.innerHTML = html;
      if (keepScroll) {
        overlay.querySelector('.sheet-wrap').style.animation = 'none';
        overlay.querySelector('.sheet').scrollTop = sc;
      }
      overlay.dataset.key = key;
    }

    /** Full render. Returns { entered } so callers can trigger sounds. */
    function render(s, opts) {
      renderHUD(s);
      renderBackdrop(s ? s.tier : 1);
      const entered = s ? renderPuppet(s) : (pwrap.innerHTML = '', false);
      if (s) renderBubble(s); else say(null, null);
      if (entered || !s || s.phase !== 'consult') delete table.dataset.key;
      renderTable(s);
      renderOverlay(s, opts);
      return { entered };
    }

    function leavePuppet() {
      const p = pwrap.querySelector('.puppet');
      if (!p) return Promise.resolve();
      p.classList.remove('enter');
      p.classList.add('leave');
      say(null, null);
      return new Promise((r) => setTimeout(r, 420));
    }

    ui.render = render;
    ui.leavePuppet = leavePuppet;
    ui.showToast = showToast;
    ui.newsText = newsText;
    ui.puppetSVG = puppetSVG;
    return ui;
  }

  root.KarmaUI = { createUI, puppetSVG, blob };
})(typeof self !== 'undefined' ? self : this);
