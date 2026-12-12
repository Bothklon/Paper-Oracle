/*
 * Karma Clinic — rendering. Builds paper-cut SVG puppets, backdrops, the table
 * and overlay sheets. Reads engine state; never changes it.
 */
(function (root) {
  'use strict';

  const INK = '#231A14';
  const CREAM = '#F4ECD8';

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
    const mouthDark = '#6E1D1D';
    let s = '';
    if (expr === 'happy') {
      if (!hideEyes) s += '<path d="M76 87 Q84 76 92 87 M108 87 Q116 76 124 87" stroke="' + INK + '" stroke-width="3.4" fill="none" stroke-linecap="round"/>';
      s += '<path d="M75 69 Q83 64 91 67 M109 67 Q117 64 125 69" stroke="' + INK + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
      s += '<path d="' + blob(71, 99, 8, 4.5, 8, 21, 0.2) + '" fill="#D98A80" opacity=".75"/><path d="' + blob(129, 99, 8, 4.5, 8, 22, 0.2) + '" fill="#D98A80" opacity=".75"/>';
      s += '<path d="M85 101 Q100 121 115 101 Z" fill="' + mouthDark + '"/><path d="M93 110 Q100 106 107 110 Q104 116 100 116 Q96 116 93 110 Z" fill="#C0504D"/>';
      s += '<path d="M150 46 L153 54 L161 56 L153 58 L150 66 L147 58 L139 56 L147 54 Z" fill="#C99A3B" class="sparkle"/>';
    } else if (expr === 'shocked') {
      if (!hideEyes) {
        s += '<path d="' + blob(84, 85, 8.5, 9, 10, 31, 0.1) + '" fill="#FBF7EE"/><path d="' + blob(116, 85, 8.5, 9, 10, 32, 0.1) + '" fill="#FBF7EE"/>';
        s += '<circle cx="84" cy="86" r="2.6" fill="' + INK + '"/><circle cx="116" cy="86" r="2.6" fill="' + INK + '"/>';
      }
      s += '<path d="M73 65 Q83 55 93 62 M107 62 Q117 55 127 65" stroke="' + INK + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
      s += '<path d="' + blob(100, 109, 6.5, 8.5, 9, 33, 0.12) + '" fill="' + mouthDark + '"/>';
      s += '<path d="M136 56 Q143 68 136 73 Q129 68 136 56 Z M146 74 Q151 82 146 86 Q141 82 146 74 Z" fill="#9FC3C9"/>';
      s += '<path d="M62 40 L56 30 M72 34 L70 22 M128 34 L130 22 M138 40 L144 30" stroke="' + INK + '" stroke-width="2.6" stroke-linecap="round"/>';
    } else if (expr === 'suspicious') {
      if (!hideEyes) {
        s += '<path d="M75 84 L93 84 L91 90 L77 90 Z M107 84 L125 84 L123 90 L109 90 Z" fill="#FBF7EE"/>';
        s += '<circle cx="90" cy="88" r="2.6" fill="' + INK + '"/><circle cx="122" cy="88" r="2.6" fill="' + INK + '"/>';
        s += '<path d="M74 84 L94 84 M106 84 L126 84" stroke="' + INK + '" stroke-width="3.2" stroke-linecap="round"/>';
      }
      s += '<path d="M75 71 L93 77" stroke="' + INK + '" stroke-width="3.2" stroke-linecap="round"/><path d="M107 72 Q116 64 126 68" stroke="' + INK + '" stroke-width="3.2" fill="none" stroke-linecap="round"/>';
      s += '<path d="M90 108 Q102 104 112 101" stroke="' + INK + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
      s += '<path d="M128 96 L134 94 M128 101 L135 101" stroke="' + INK + '" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>';
    } else {
      if (!hideEyes) s += '<g class="eyes"><ellipse cx="84" cy="86" rx="3.8" ry="4.8" fill="' + INK + '"/><ellipse cx="116" cy="86" rx="3.8" ry="4.8" fill="' + INK + '"/><circle cx="85.4" cy="84.2" r="1.2" fill="' + CREAM + '"/><circle cx="117.4" cy="84.2" r="1.2" fill="' + CREAM + '"/></g>';
      s += '<path d="M77 73 L91 72 M109 72 L123 73" stroke="' + INK + '" stroke-width="3" stroke-linecap="round"/>';
      s += '<path d="M92 106 Q100 111 108 106" stroke="' + INK + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
    }
    return '<g class="face expr-' + expr + '">' + s + '</g>';
  }

  function hairBack(a) {
    const c = a.hairColor;
    switch (a.hair) {
      case 'long': return '<path d="M56 74 Q58 30 100 30 Q142 30 144 74 L150 158 L134 150 L118 160 L100 152 L82 160 L66 150 L50 158 Z" fill="' + c + '"/>';
      case 'waves': return '<path d="M54 72 Q56 28 100 28 Q144 28 146 72 Q156 96 146 116 Q158 136 144 162 L56 162 Q42 136 54 116 Q44 96 54 72 Z" fill="' + c + '"/><path d="M144 116 Q150 136 140 156" stroke="' + shade(c, 25) + '" stroke-width="3" fill="none"/>';
      case 'bob': return '<path d="M54 76 Q56 32 100 32 Q144 32 146 76 L148 118 L52 118 Z" fill="' + c + '"/>';
      case 'sunhat':
        return '<ellipse cx="100" cy="48" rx="76" ry="18" fill="' + c + '"/><ellipse cx="100" cy="50" rx="70" ry="14" fill="' + shade(c, -18) + '"/>' +
          '<path d="M56 76 Q58 46 100 46 Q142 46 144 76 L146 130 Q100 144 54 130 Z" fill="#4A2E22"/>';
      case 'bowwaves':
        return '<path d="M54 72 Q56 28 100 28 Q144 28 146 72 Q156 96 146 116 Q158 136 144 162 L56 162 Q42 136 54 116 Q44 96 54 72 Z" fill="' + c + '"/>';
      case 'ponytail': return '<path d="M134 50 Q168 56 160 112 Q156 132 146 140 Q150 104 132 68 Z" fill="' + c + '"/>';
      case 'veil': return '<path d="M48 80 Q50 26 100 24 Q150 26 152 80 L164 170 L36 170 Z" fill="' + c + '"/><path d="M48 80 Q50 26 100 24 Q150 26 152 80 L164 170 L150 170 L140 82 Q136 40 100 38 Q64 40 60 82 L50 170 L36 170 Z" fill="' + shade(c, -18) + '"/>';
      default: return '';
    }
  }

  function hairFront(a) {
    const c = a.hairColor, hi = shade(c, 38), lo = shade(c, -30);
    switch (a.hair) {
      case 'bun':
        return '<circle cx="100" cy="34" r="15" fill="' + c + '"/><path d="M60 80 Q58 40 100 38 Q142 40 140 80 Q126 58 100 56 Q74 58 60 80 Z" fill="' + c + '"/><path d="M92 26 L108 42" stroke="' + lo + '" stroke-width="2.5"/><path d="M72 58 Q86 46 104 46" stroke="' + hi + '" stroke-width="2.5" fill="none"/>';
      case 'short':
        return '<path d="M58 82 Q54 36 100 34 Q146 36 142 82 L134 64 L124 70 L116 58 L104 66 L94 56 L84 66 L74 58 L66 70 Z" fill="' + c + '"/><path d="M76 46 Q96 38 118 44" stroke="' + hi + '" stroke-width="2.5" fill="none"/>';
      case 'ponytail':
        return '<path d="M58 82 Q56 38 100 36 Q144 38 142 82 Q130 56 104 58 Q78 56 58 82 Z" fill="' + c + '"/><rect x="134" y="54" width="10" height="8" fill="#C2456B" transform="rotate(20 139 58)"/>';
      case 'long':
        return '<path d="M58 84 Q56 36 100 34 Q144 36 142 84 Q128 52 104 54 L100 44 L96 54 Q72 52 58 84 Z" fill="' + c + '"/><path d="M110 42 Q128 46 134 62" stroke="' + hi + '" stroke-width="2.5" fill="none"/>';
      case 'bob':
        return '<path d="M56 84 Q54 34 100 34 Q146 34 144 84 L144 70 L56 70 Z" fill="' + c + '"/><path d="M60 70 L140 70 L140 62 Q100 54 60 62 Z" fill="' + shade(c, -20) + '"/><path d="M70 48 Q100 38 130 48" stroke="' + hi + '" stroke-width="2.5" fill="none"/>';
      case 'slick':
        return '<path d="M58 80 Q56 36 102 34 Q146 38 142 80 Q140 54 112 52 Q80 50 58 80 Z" fill="' + c + '"/><path d="M80 44 Q104 36 128 48" stroke="' + shade(c, 50) + '" stroke-width="3" fill="none"/>';
      case 'cap':
        return '<path d="M58 72 Q58 30 100 30 Q142 30 142 72 Z" fill="#2F3A4F"/><path d="M100 30 L100 72" stroke="#232C3D" stroke-width="2"/><path d="M56 72 L150 72 L168 80 L56 80 Z" fill="#232C3D"/><path d="M92 42 L108 42 L106 56 L100 60 L94 56 Z" fill="#C99A3B"/>';
      case 'bald':
        return '<path d="M60 92 Q58 76 64 70 L66 96 Z M140 92 Q142 76 136 70 L134 96 Z" fill="' + c + '"/><path d="M76 50 Q88 42 102 44" stroke="#FFF8E8" stroke-width="3.5" fill="none" opacity=".45"/>';
      case 'waves':
        return '<path d="M56 86 Q52 32 100 32 Q148 32 144 86 Q138 56 118 54 Q90 50 72 66 Q62 74 56 86 Z" fill="' + c + '"/><path d="M84 46 Q104 38 126 48" stroke="' + hi + '" stroke-width="2.5" fill="none"/>';
      case 'bowwaves':
        return '<path d="M56 86 Q52 32 100 32 Q148 32 144 86 Q138 56 118 54 Q90 50 72 66 Q62 74 56 86 Z" fill="' + c + '"/>' +
          '<g transform="rotate(-14 66 44)"><path d="M54 38 L66 44 L54 50 Z M78 38 L66 44 L78 50 Z" fill="#E67E9F"/><circle cx="66" cy="44" r="3.5" fill="#F4ECD8"/></g>';
      case 'pompadour':
        return '<path d="M58 82 Q52 36 86 24 Q122 14 146 38 Q152 58 142 82 Q132 56 104 52 Q72 52 58 82 Z" fill="' + c + '"/>' +
          '<path d="M74 36 Q104 24 132 38" stroke="' + hi + '" stroke-width="3.2" fill="none"/>';
      case 'sidepart':
        return '<path d="M56 84 Q54 34 100 32 Q146 34 144 84 L138 66 Q116 54 88 58 L82 42 L74 60 Q62 68 56 84 Z" fill="' + c + '"/>' +
          '<path d="M88 46 Q114 40 134 54" stroke="' + hi + '" stroke-width="2.5" fill="none"/>';
      case 'sunhat':
        return '<path d="M64 46 Q68 18 100 16 Q132 18 136 46 Z" fill="' + c + '"/>' +
          '<rect x="64" y="38" width="72" height="8" fill="#8B2626"/>' +
          '<circle cx="128" cy="42" r="5" fill="#F4ECD8"/><circle cx="128" cy="42" r="2.2" fill="#C99A3B"/>' +
          '<path d="M58 76 Q74 58 100 58 Q126 58 142 76 Q128 66 100 66 Q72 66 58 76 Z" fill="#4A2E22"/>';
      case 'catheadphones':
        return '<path d="M58 84 Q56 36 100 34 Q144 36 142 84 L134 62 L120 70 L106 58 L92 70 L78 58 L64 70 Z" fill="' + c + '"/>' +
          '<path d="M54 84 Q54 22 100 22 Q146 22 146 84" stroke="#E05A8D" stroke-width="6" fill="none"/>' +
          '<path d="M62 34 L70 12 L84 26 Z M138 34 L130 12 L116 26 Z" fill="#E05A8D"/>' +
          '<path d="M66 30 L71 18 L79 26 Z M134 30 L129 18 L121 26 Z" fill="#F4ECD8"/>' +
          '<rect x="46" y="72" width="14" height="28" rx="6" fill="#2E263D"/><rect x="140" y="72" width="14" height="28" rx="6" fill="#2E263D"/>' +
          '<rect x="49" y="78" width="6" height="16" rx="3" fill="#E05A8D"/><rect x="145" y="78" width="6" height="16" rx="3" fill="#E05A8D"/>';
      case 'veil':
        return '<path d="M60 70 Q100 48 140 70 L140 78 Q100 58 60 78 Z" fill="' + shade(c, -30) + '"/>';
      case 'helmet':
        return '<path d="M56 78 Q54 28 100 26 Q146 28 144 78 Z" fill="' + c + '"/><path d="M52 72 L148 72 L150 82 L50 82 Z" fill="' + lo + '"/>' +
          '<g transform="rotate(-12 118 50)"><rect x="110" y="40" width="16" height="18" fill="' + CREAM + '"/><path d="M113 45 H123 M113 50 H123 M118 42 V56" stroke="#8B2626" stroke-width="1.6"/></g>' +
          '<rect x="70" y="42" width="12" height="12" fill="#F2D16B" transform="rotate(10 76 48)"/><circle cx="76" cy="48" r="3" fill="#8B2626"/>' +
          '<path d="M74 34 Q100 26 124 32" stroke="' + hi + '" stroke-width="2.5" fill="none"/><path d="M58 82 Q60 110 74 120 M142 82 Q140 110 126 120" stroke="' + INK + '" stroke-width="2" fill="none"/>';
      default: return '';
    }
  }

  function torso(a) {
    const o = a.outfitColor, dk = shade(o, -28), acc = a.accent || '#C99A3B';
    let s = '';
    if (a.outfit === 'robe') {
      s += '<path d="M64 140 L136 140 L156 296 L44 296 Z" fill="' + o + '"/>';
      s += '<path d="M118 140 L136 140 L156 296 L130 296 Z" fill="' + dk + '" opacity=".25"/>';
      s += '<path d="M100 140 L100 296" stroke="' + dk + '" stroke-width="2"/><path d="M60 214 L140 214 L142 224 L58 224 Z" fill="' + dk + '"/>';
    } else if (a.outfit === 'dress') {
      s += '<path d="M66 140 L134 140 L138 214 L62 214 Z" fill="' + o + '"/>';
      s += '<path d="M62 210 L138 210 L158 272 L42 272 Z" fill="' + o + '"/><path d="M120 212 L138 210 L158 272 L134 272 Z" fill="' + dk + '" opacity=".3"/><path d="M62 210 L138 210 L140 218 L60 218 Z" fill="' + dk + '"/>';
      s += '<path d="M88 140 L100 158 L112 140 Z" fill="' + a.skin + '"/>';
    } else {
      s += '<path d="M62 140 L138 140 L146 232 L54 232 Z" fill="' + o + '"/>';
      s += '<path d="M122 140 L138 140 L146 232 L128 232 Z" fill="' + dk + '" opacity=".3"/>';
      if (a.outfit === 'shirt' || a.outfit === 'polo' || a.outfit === 'uniform') {
        s += '<path d="M84 138 L100 156 L116 138 L112 134 L100 146 L88 134 Z" fill="' + shade(o, 40) + '"/>';
        s += '<path d="M100 156 L100 230" stroke="' + dk + '" stroke-width="2"/>';
        if (a.outfit === 'uniform') s += '<rect x="112" y="166" width="16" height="12" fill="' + dk + '"/><path d="M70 160 L84 160 L82 172 L72 172 Z" fill="' + acc + '"/><rect x="58" y="146" width="22" height="5" fill="' + dk + '"/><rect x="120" y="146" width="22" height="5" fill="' + dk + '"/>';
        if (a.outfit === 'polo') s += '<circle cx="100" cy="164" r="2" fill="' + dk + '"/><circle cx="100" cy="174" r="2" fill="' + dk + '"/>';
      } else if (a.outfit === 'vest') {
        s += '<path d="M76 140 L124 140 L118 232 L82 232 Z" fill="#5D7A86"/><path d="M88 140 L100 154 L112 140" stroke="#435E69" stroke-width="3" fill="none"/>';
        s += '<path d="M62 140 L90 140 L94 232 L54 232 Z" fill="' + o + '"/><path d="M110 140 L138 140 L146 232 L106 232 Z" fill="' + o + '"/>';
        s += '<path d="M110 140 L138 140 L146 232 L128 232 Z" fill="' + dk + '" opacity=".3"/>';
        s += '<path d="M56 212 L93 212 L93 219 L55 219 Z M107 212 L145 212 L146 219 L107 219 Z" fill="#F2D16B"/>';
        s += '<rect x="63" y="182" width="26" height="18" fill="' + CREAM + '"/><text x="76" y="196" font-size="13" text-anchor="middle" fill="' + INK + '" font-family="Mitr,sans-serif">19</text>';
      } else if (a.outfit === 'suit') {
        s += '<path d="M88 140 L100 190 L112 140 Z" fill="' + CREAM + '"/><path d="M96 146 L104 146 L106 186 L100 194 L94 186 Z" fill="' + acc + '"/>';
        s += '<path d="M84 140 L100 196 L78 168 L86 160 Z M116 140 L100 196 L122 168 L114 160 Z" fill="' + dk + '"/>';
      } else if (a.outfit === 'hoodie') {
        s += '<path d="M70 140 Q100 166 130 140 L124 136 Q100 154 76 136 Z" fill="' + dk + '"/><path d="M92 150 L90 176 M108 150 L110 176" stroke="' + CREAM + '" stroke-width="2"/><path d="M72 196 L128 196 L124 222 L76 222 Z" fill="' + dk + '"/>';
      } else if (a.outfit === 'cardigan') {
        s += '<path d="M84 140 L116 140 L114 216 L86 216 Z" fill="#FBF7EE"/>';
        s += '<path d="M62 140 L88 140 L86 216 L54 216 Z M112 140 L138 140 L146 216 L114 216 Z" fill="' + o + '"/>';
        s += '<circle cx="84" cy="166" r="2.2" fill="' + CREAM + '"/><circle cx="84" cy="184" r="2.2" fill="' + CREAM + '"/><circle cx="84" cy="202" r="2.2" fill="' + CREAM + '"/>';
        s += '<path d="M56 214 L144 214 L152 252 L48 252 Z" fill="' + (a.accent || '#4A3B4C') + '"/>';
      } else if (a.outfit === 'morhom') {
        s += '<path d="M84 140 L100 156 L116 140" stroke="' + dk + '" stroke-width="3" fill="none"/>';
        s += '<path d="M100 156 L100 226" stroke="' + dk + '" stroke-width="2"/>';
        s += '<rect x="66" y="188" width="22" height="22" fill="' + dk + '"/><rect x="112" y="188" width="22" height="22" fill="' + dk + '"/>';
        // pha khao ma over the shoulder
        s += '<path d="M118 138 L138 142 L144 226 L124 226 Z" fill="#B8443A"/>';
        s += '<path d="M122 140 L128 226 M132 141 L138 226" stroke="#F4ECD8" stroke-width="2.5"/>';
        s += '<path d="M119 156 H140 M120 174 H141 M121 192 H142 M122 210 H143" stroke="#2F4858" stroke-width="2.5"/>';
      } else if (a.outfit === 'blazer') {
        s += '<path d="M84 140 L100 198 L116 140 Z" fill="#231A14"/>';
        s += '<path d="M80 140 L100 198 L72 172 L82 162 Z M120 140 L100 198 L128 172 L118 162 Z" fill="' + shade(o, 22) + '"/>';
        s += '<rect x="112" y="166" width="16" height="5" fill="' + CREAM + '"/>';
      } else if (a.outfit === 'blouse') {
        s += '<path d="M86 140 Q100 158 114 140" fill="' + a.skin + '"/><circle cx="76" cy="180" r="4" fill="' + acc + '"/><circle cx="124" cy="196" r="4" fill="' + acc + '"/><circle cx="96" cy="210" r="4" fill="' + acc + '"/><circle cx="118" cy="164" r="3" fill="' + acc + '"/>';
      } else {
        s += '<path d="M88 140 Q100 150 112 140" stroke="' + dk + '" stroke-width="4" fill="none"/>';
      }
    }
    return s;
  }

  function arms(a) {
    const o = shade(a.outfitColor, -12), sk = a.skin;
    return '<path d="M64 142 L44 198 L58 206 L76 158 Z" fill="' + o + '"/>' +
      '<path d="M136 142 L156 198 L142 206 L124 158 Z" fill="' + o + '"/>' +
      '<path d="' + blob(HAND_L[0], HAND_L[1], 10, 9, 9, 3, 0.18) + '" fill="' + sk + '"/>' +
      '<path d="' + blob(HAND_R[0], HAND_R[1], 10, 9, 9, 5, 0.18) + '" fill="' + sk + '"/>';
  }

  function legs(a) {
    if (a.outfit === 'robe') return a.ghost ? '' : '<path d="M78 292 L98 292 L98 300 L72 300 Z M102 292 L122 292 L128 300 L102 300 Z" fill="#5A4A3C"/>';
    const pants = a.outfit === 'dress' ? a.skin : (a.pants || '#3A3632');
    return '<rect x="78" y="226" width="19" height="62" fill="' + pants + '"/><rect x="103" y="226" width="19" height="62" fill="' + shade(pants, -10) + '"/>' +
      '<path d="M74 286 L98 286 L98 298 L66 298 Z M102 286 L126 286 L134 298 L102 298 Z" fill="' + (a.shoes || INK) + '"/>';
  }

  function accessories(a) {
    let s = '';
    a.acc.forEach((k) => {
      if (k === 'glasses') s += '<circle cx="84" cy="86" r="10" fill="none" stroke="' + INK + '" stroke-width="2.5"/><circle cx="116" cy="86" r="10" fill="none" stroke="' + INK + '" stroke-width="2.5"/><path d="M94 86 L106 86" stroke="' + INK + '" stroke-width="2.5"/>';
      if (k === 'sunglasses') s += '<path d="M70 78 L96 78 L94 94 L74 94 Z M104 78 L130 78 L126 94 L106 94 Z" fill="' + INK + '"/><path d="M96 82 L104 82" stroke="' + INK + '" stroke-width="3"/><path d="M76 82 L84 82 M110 82 L118 82" stroke="#5A4A3C" stroke-width="2"/>';
      if (k === 'amulets') s += '<path d="M80 140 L100 168 L120 140" stroke="#5A4A3C" stroke-width="1.5" fill="none"/><rect x="95" y="166" width="10" height="13" fill="#C99A3B"/><rect x="84" y="154" width="8" height="10" fill="#C99A3B" transform="rotate(-20 88 159)"/><rect x="108" y="154" width="8" height="10" fill="#C99A3B" transform="rotate(20 112 159)"/>';
      if (k === 'goldchain') s += '<path d="M76 140 Q100 170 124 140" stroke="#E0BE6A" stroke-width="6" fill="none" stroke-dasharray="5 2"/>';
      if (k === 'mic') s += '<path d="M80 160 Q74 190 70 224" stroke="' + INK + '" stroke-width="1" fill="none"/><rect x="76" y="154" width="8" height="10" fill="' + INK + '"/><circle cx="80" cy="157" r="1.4" fill="#C0504D"/>';
      if (k === 'rings') s += '<circle cx="46" cy="204" r="3.5" fill="none" stroke="#E0BE6A" stroke-width="2.5"/><circle cx="54" cy="212" r="3.5" fill="none" stroke="#E0BE6A" stroke-width="2.5"/><circle cx="58" cy="202" r="3.5" fill="none" stroke="#E0BE6A" stroke-width="2.5"/>';
      if (k === 'watch') s += '<rect x="42" y="190" width="20" height="8" fill="#C99A3B" transform="rotate(20 52 194)"/><circle cx="52" cy="194" r="4" fill="' + CREAM + '"/>';
      if (k === 'bracelet') s += '<g fill="#B85C7A"><circle cx="44" cy="194" r="3"/><circle cx="50" cy="196" r="3"/><circle cx="56" cy="198" r="3"/></g><g fill="#4A6B5D"><circle cx="46" cy="188" r="2.6"/><circle cx="52" cy="190" r="2.6"/><circle cx="58" cy="192" r="2.6"/></g>';
      if (k === 'beads') s += '<path d="M78 142 Q100 188 122 142" stroke="#8A6E4B" stroke-width="5" fill="none" stroke-dasharray="1 5" stroke-linecap="round"/><rect x="94" y="164" width="14" height="8" fill="' + CREAM + '" stroke="#8B2626" stroke-width="1.2"/>';
      if (k === 'lanyard') s += '<path d="M84 140 L100 178 L116 140" stroke="#2F5D8A" stroke-width="3" fill="none"/><rect x="90" y="176" width="20" height="26" fill="' + CREAM + '"/><rect x="94" y="180" width="12" height="10" fill="#9DB8B5"/>';
      if (k === 'radio') s += '<rect x="119" y="151" width="3" height="11" fill="#2B2B2B"/><rect x="116" y="160" width="14" height="24" fill="#2B2B2B"/><rect x="118" y="164" width="10" height="7" fill="#7C8FA6"/><circle cx="123" cy="177" r="2" fill="#C0504D"/>';
      if (k === 'nosetape') s += '<rect x="93" y="90" width="14" height="11" fill="#FBF7EE" stroke="#C9B88F" stroke-width="1.2"/><path d="M95 95.5 H105" stroke="#C9B88F" stroke-width="1"/>';
      if (k === 'headset') s += '<path d="M138 88 Q144 106 116 110" stroke="#231A14" stroke-width="2.5" fill="none"/><ellipse cx="114" cy="110" rx="4.5" ry="3.2" fill="#231A14"/><circle cx="139" cy="88" r="4" fill="#5A4A3C"/>';
      if (k === 'pearls') s += '<g fill="#FBF7EE" stroke="#C9B88F" stroke-width=".8"><circle cx="80" cy="144" r="3.5"/><circle cx="86" cy="150" r="3.5"/><circle cx="93" cy="154" r="3.5"/><circle cx="100" cy="155" r="3.5"/><circle cx="107" cy="154" r="3.5"/><circle cx="114" cy="150" r="3.5"/><circle cx="120" cy="144" r="3.5"/></g>';
      if (k === 'squareglasses') s += '<rect x="72" y="78" width="22" height="16" rx="2" fill="none" stroke="' + INK + '" stroke-width="2.6"/><rect x="106" y="78" width="22" height="16" rx="2" fill="none" stroke="' + INK + '" stroke-width="2.6"/><path d="M94 85 H106" stroke="' + INK + '" stroke-width="2.6"/>';
      if (k === 'taxbadge') s += '<path d="M86 140 L94 172 L106 140" stroke="#8B2626" stroke-width="2.6" fill="none"/><rect x="84" y="170" width="20" height="24" fill="#F4ECD8" stroke="#8B2626" stroke-width="1.4"/><rect x="88" y="174" width="12" height="7" fill="#C99A3B"/><path d="M88 186 H100" stroke="#231A14" stroke-width="2"/>';
      if (k === 'bag') s += '<path d="M128 146 L158 236" stroke="#5A4A3C" stroke-width="3"/><path d="M140 236 L170 236 L174 276 L136 276 Z" fill="' + (a.bagColor || '#8A6E4B') + '"/><path d="M146 246 L164 246" stroke="' + INK + '" stroke-width="1.5" stroke-dasharray="3 2"/>';
    });
    return s;
  }

  function prop(a) {
    switch (a.prop) {
      case 'lottery': return '<g transform="rotate(-14 52 200)"><rect x="34" y="186" width="36" height="20" fill="#F2D16B"/><path d="M38 192 H64 M38 198 H58" stroke="' + INK + '" stroke-width="1.5"/></g>' + '<path d="' + blob(HAND_L[0], HAND_L[1] + 3, 9, 7, 8, 11, 0.2) + '" fill="' + a.skin + '"/>';
      case 'coffee': return '<path d="M140 180 L160 180 L157 206 L143 206 Z" fill="' + CREAM + '"/><rect x="138" y="176" width="24" height="5" fill="#8A6E4B"/><rect x="141" y="190" width="18" height="7" fill="#4A6B5D"/>';
      case 'wallet': return '<rect x="36" y="200" width="28" height="18" fill="#7A5235" transform="rotate(-8 50 209)"/><path d="M40 206 L60 203" stroke="#523621" stroke-width="1.5"/>';
      case 'phone': return '<rect x="142" y="180" width="16" height="28" fill="' + INK + '"/><rect x="144" y="183" width="12" height="20" fill="#7C8FA6"/>';
      case 'ringlight': return '<path d="M150 204 L162 136" stroke="' + INK + '" stroke-width="4"/><circle cx="164" cy="118" r="20" fill="none" stroke="' + CREAM + '" stroke-width="7"/><circle cx="164" cy="118" r="20" fill="none" stroke="' + INK + '" stroke-width="1.2" stroke-dasharray="2 3"/>';
      case 'laptop': return '<path d="M26 190 L70 182 L74 214 L30 222 Z" fill="#9A9690"/><circle cx="50" cy="202" r="4" fill="#E5DEC9"/>';
      case 'selfie': return '<path d="M148 204 L170 120" stroke="' + INK + '" stroke-width="3"/><rect x="160" y="96" width="20" height="30" fill="' + INK + '" transform="rotate(14 170 111)"/>';
      case 'keys': return '<path d="M48 212 L44 228" stroke="#8A6E4B" stroke-width="2"/><circle cx="46" cy="214" r="5" fill="none" stroke="#9A958D" stroke-width="2.5"/>' +
        '<g transform="rotate(8 44 236)"><rect x="35" y="228" width="18" height="14" fill="' + CREAM + '"/><path d="M38 232 H50 M38 237 H46" stroke="#8B2626" stroke-width="1.4"/></g>';
      case 'mirror': return '<path d="M50 204 L42 188" stroke="#8A6424" stroke-width="5" stroke-linecap="round"/><ellipse cx="38" cy="176" rx="13" ry="16" fill="#C99A3B"/>' +
        '<ellipse cx="38" cy="176" rx="9.5" ry="12.5" fill="#BFD6D9"/><path d="M32 172 L40 163" stroke="#FBF7EE" stroke-width="2"/>' +
        '<path d="' + blob(HAND_L[0], HAND_L[1] - 2, 9, 8, 8, 13, 0.2) + '" fill="' + a.skin + '"/>';
      case 'herbs': return '<g transform="rotate(-12 50 198)"><rect x="38" y="178" width="22" height="32" rx="4" fill="#9FC3C9"/><rect x="38" y="192" width="22" height="18" fill="#5A7A4C"/><rect x="44" y="172" width="10" height="6" fill="#231A14"/><path d="M56 184 Q70 172 64 196 Q58 192 56 184 Z" fill="#4A6B5D"/></g>' + '<path d="' + blob(HAND_L[0], HAND_L[1] + 2, 9, 7, 8, 17, 0.2) + '" fill="' + a.skin + '"/>';
      case 'heartphone': return '<rect x="140" y="178" width="18" height="30" rx="2" fill="#E67E9F"/><rect x="142" y="181" width="14" height="22" fill="#FBF7EE"/><path d="M149 196 L144 191 A3 3 0 0 1 149 188 A3 3 0 0 1 154 191 Z" fill="#D94B6A"/>';
      case 'carkey': return '<g transform="rotate(-14 48 214)"><circle cx="50" cy="204" r="5" fill="none" stroke="#C99A3B" stroke-width="2.5"/><rect x="44" y="209" width="12" height="20" rx="3" fill="#231A14"/><circle cx="50" cy="216" r="2.5" fill="#C99A3B"/><g transform="rotate(14 34 224)"><rect x="20" y="216" width="26" height="14" fill="#F2D16B"/><path d="M24 221 H42 M24 226 H38" stroke="#8B2626" stroke-width="1.8"/></g></g>';
      case 'calculator': return '<g transform="rotate(8 152 198)"><rect x="136" y="174" width="32" height="44" rx="3" fill="#4A525A"/><rect x="140" y="179" width="24" height="10" fill="#BFD6C8"/><g fill="#F4ECD8"><rect x="140" y="193" width="6" height="5"/><rect x="149" y="193" width="6" height="5"/><rect x="158" y="193" width="6" height="5"/><rect x="140" y="201" width="6" height="5"/><rect x="149" y="201" width="6" height="5"/><rect x="158" y="201" width="6" height="5"/><rect x="140" y="209" width="15" height="5"/><rect x="158" y="209" width="6" height="5" fill="#E07B39"/></g></g>' + '<path d="' + blob(HAND_R[0], HAND_R[1] + 2, 9, 7, 8, 25, 0.2) + '" fill="' + a.skin + '"/>';
      case 'orangecat': return '<g transform="translate(0 6)">' +
        '<path d="M58 212 Q56 176 98 176 Q140 176 138 212 Q136 244 98 244 Q60 244 58 212 Z" fill="#E08B3E"/>' +
        '<path d="M74 180 L80 192 M98 177 L98 192 M122 180 L116 192" stroke="#B86220" stroke-width="3.5" stroke-linecap="round"/>' +
        '<path d="M74 176 L68 156 L86 168 Z M122 176 L128 156 L110 168 Z" fill="#E08B3E"/>' +
        '<path d="M74 172 L72 162 L82 169 Z M122 172 L124 162 L114 169 Z" fill="#F2B8A2"/>' +
        '<ellipse cx="98" cy="186" rx="26" ry="21" fill="#E89A4E"/>' +
        '<ellipse cx="98" cy="218" rx="18" ry="14" fill="#F7E4C4"/>' +
        '<path d="M84 182 L94 185 M112 182 L102 185" stroke="' + INK + '" stroke-width="2.6" stroke-linecap="round"/>' +
        '<circle cx="88" cy="187" r="2.6" fill="' + INK + '"/><circle cx="108" cy="187" r="2.6" fill="' + INK + '"/>' +
        '<path d="M95 192 L101 192 L98 195 Z" fill="#C96B6B"/>' +
        '<path d="M92 198 Q98 195 104 198" stroke="' + INK + '" stroke-width="2" fill="none"/>' +
        '<path d="M68 190 L78 192 M67 196 L78 196 M128 190 L118 192 M129 196 L118 196" stroke="' + INK + '" stroke-width="1.4"/>' +
        '<path d="M134 218 Q154 212 150 192" stroke="#E08B3E" stroke-width="7" fill="none" stroke-linecap="round"/>' +
        '<path d="' + blob(62, 214, 11, 8, 8, 27, 0.18) + '" fill="' + a.skin + '"/>' +
        '<path d="' + blob(134, 214, 11, 8, 8, 29, 0.18) + '" fill="' + a.skin + '"/>' +
        '</g>';
      case 'gachaphone': return '<g transform="rotate(10 150 194)"><rect x="138" y="176" width="22" height="34" rx="3" fill="#231A14"/><rect x="141" y="180" width="16" height="26" fill="#7FB8D6"/><path d="M149 185 L151 191 L156 193 L151 195 L149 201 L147 195 L142 193 L147 191 Z" fill="#F2D16B"/></g>';
      case 'flashlight': return '<rect x="138" y="196" width="34" height="11" fill="#3E4A3D" transform="rotate(-20 155 201)"/><path d="M170 186 L196 166 L198 186 L174 198 Z" fill="#F2D16B" opacity=".35"/>';
      case 'incense_powder': return '<g transform="rotate(-10 50 198)">' +
        '<rect x="38" y="182" width="20" height="30" rx="3" fill="' + CREAM + '"/>' +
        '<rect x="38" y="191" width="20" height="11" fill="#4A6B5D"/>' +
        '<rect x="42" y="176" width="12" height="6" rx="1" fill="#C99A3B"/>' +
        '<circle cx="43" cy="171" r="2.2" fill="#FBF7EE"/><circle cx="51" cy="168" r="1.8" fill="#FBF7EE"/>' +
        '<path d="M58 206 L65 178" stroke="#8B2626" stroke-width="2.4" stroke-linecap="round"/>' +
        '<circle cx="65" cy="178" r="2" fill="#E07B39"/>' +
        '</g>' + '<path d="' + blob(HAND_L[0], HAND_L[1] + 2, 9, 7, 8, 37, 0.2) + '" fill="' + a.skin + '"/>';
      case 'lottery_fan': return '<g>' +
        '<rect x="24" y="180" width="34" height="18" fill="#E0BE6A" transform="rotate(-38 50 204)"/>' +
        '<rect x="26" y="182" width="34" height="18" fill="#F0E2B6" transform="rotate(-22 50 204)"/>' +
        '<rect x="28" y="184" width="34" height="18" fill="#F2D16B" transform="rotate(-6 50 204)"/>' +
        '<path d="M32 190 H56 M32 195 H50" stroke="#8B2626" stroke-width="1.5" transform="rotate(-6 50 204)"/>' +
        '<path d="' + blob(HAND_L[0], HAND_L[1] + 2, 9, 7, 8, 39, 0.2) + '" fill="' + a.skin + '"/>' +
        '</g>';
      case 'yantra_laptop': return '<g>' +
        '<path d="M26 190 L70 182 L74 214 L30 222 Z" fill="#9A9690"/>' +
        '<path d="M26 190 L30 222 L34 221 L30 189 Z" fill="#7A7670"/>' +
        '<g transform="rotate(-10 50 202)">' +
        '<rect x="42" y="191" width="16" height="20" fill="#F0E2B6" stroke="#8A6424" stroke-width="1"/>' +
        '<path d="M50 194 L55 201 L50 208 L45 201 Z" fill="none" stroke="#8B2626" stroke-width="1.6"/>' +
        '<circle cx="50" cy="201" r="1.4" fill="#8B2626"/>' +
        '</g></g>';
      case 'office_kit': return '<g>' +
        '<g transform="rotate(-10 48 202)"><rect x="30" y="186" width="34" height="26" rx="2" fill="#C9A66B"/>' +
        '<path d="M30 190 L64 190 L64 196 L30 196 Z" fill="#DFC394"/>' +
        '<circle cx="47" cy="200" r="4" fill="#8B2626"/></g>' +
        '<path d="' + blob(HAND_L[0], HAND_L[1] + 2, 9, 7, 8, 41, 0.2) + '" fill="' + a.skin + '"/>' +
        '<path d="M150 166 L152 178" stroke="#4A6B5D" stroke-width="2.4" stroke-linecap="round"/>' +
        '<path d="M140 180 L160 180 L157 206 L143 206 Z" fill="' + CREAM + '"/>' +
        '<rect x="138" y="176" width="24" height="5" fill="#8A6E4B"/>' +
        '<rect x="141" y="190" width="18" height="7" fill="#4A6B5D"/>' +
        '</g>';
      case 'chat_phone': return '<g>' +
        '<rect x="140" y="178" width="18" height="30" rx="2" fill="' + INK + '"/>' +
        '<rect x="142" y="181" width="14" height="23" fill="#FBF7EE"/>' +
        '<rect x="144" y="184" width="9" height="4" rx="1" fill="#E67E9F"/>' +
        '<rect x="145" y="190" width="9" height="4" rx="1" fill="#9FC3C9"/>' +
        '<rect x="144" y="196" width="8" height="4" rx="1" fill="#E67E9F"/>' +
        '<circle cx="159" cy="179" r="5.5" fill="#C0504D"/>' +
        '<text x="159" y="182" font-size="8" text-anchor="middle" fill="' + CREAM + '" font-family="Mitr,sans-serif">3</text>' +
        '</g>';
      case 'bouquet': return '<g transform="rotate(-14 50 198)">' +
        '<path d="M40 186 L62 186 L54 218 L48 218 Z" fill="#C9A66B"/>' +
        '<path d="M51 186 L62 186 L54 218 L51 218 Z" fill="#A6834D"/>' +
        '<path d="M42 186 Q34 176 46 174 Z M60 186 Q68 176 56 174 Z" fill="#4A6B5D"/>' +
        '<circle cx="44" cy="180" r="6.5" fill="#C2456B"/><circle cx="44" cy="180" r="3" fill="#D9879F"/>' +
        '<circle cx="57" cy="180" r="6.5" fill="#E07B39"/><circle cx="57" cy="180" r="3" fill="#F2D16B"/>' +
        '<circle cx="51" cy="173" r="7" fill="#D9879F"/><circle cx="51" cy="173" r="3.2" fill="#C2456B"/>' +
        '<path d="M45 202 L57 202 L56 206 L46 206 Z" fill="#8B2626"/>' +
        '</g>' + '<path d="' + blob(HAND_L[0], HAND_L[1] + 2, 9, 7, 8, 43, 0.2) + '" fill="' + a.skin + '"/>';
      case 'blessed_flashlight': return '<g>' +
        '<path d="M170 186 L198 164 L200 188 L174 198 Z" fill="#F2D16B" opacity=".42"/>' +
        '<g transform="rotate(-20 155 201)">' +
        '<rect x="138" y="196" width="34" height="11" fill="#3E4A3D"/>' +
        '<rect x="166" y="194" width="6" height="15" fill="#C99A3B"/>' +
        '<path d="M146 196 L150 207 M153 196 L157 207 M160 196 L164 207" stroke="' + CREAM + '" stroke-width="2.2"/>' +
        '</g>' +
        '<g transform="rotate(8 160 212)">' +
        '<rect x="155" y="204" width="9" height="13" fill="#F0E2B6" stroke="#8A6424" stroke-width="1"/>' +
        '<path d="M159.5 207 V214 M157 210.5 H162" stroke="#8B2626" stroke-width="1.4"/>' +
        '</g></g>';
      default: return '';
    }
  }

  function puppetSVG(customer, expr, viewBox, avatarOverride) {
    const a = Object.assign({ acc: [] }, avatarOverride || customer.avatar);
    const seed = hash(customer.id);
    let s = '<svg viewBox="' + (viewBox || '0 0 200 320') + '" aria-hidden="true">';
    if (!a.ghost) s += '<rect x="95" y="292" width="10" height="40" fill="#8A6A48"/><rect x="95" y="292" width="4" height="40" fill="#A6865F"/>';
    s += '<g filter="url(#paper-cutout)">';
    s += hairBack(a);
    s += legs(a);
    s += torso(a);
    s += arms(a);
    s += '<rect x="89" y="112" width="22" height="32" fill="' + shade(a.skin, -14) + '"/>';
    s += '<path d="' + blob(60, 90, 7, 10, 7, seed + 1, 0.2) + '" fill="' + a.skin + '"/><path d="' + blob(140, 90, 7, 10, 7, seed + 2, 0.2) + '" fill="' + a.skin + '"/>';
    s += '<path d="' + blob(100, 84, 41, 45, 18, seed, 0.06) + '" fill="' + a.skin + '"/>';
    // paper shading layer on the head (a second, darker cut piece)
    s += '<path d="M120 50 Q144 70 140 100 Q134 122 112 128 Q132 104 128 80 Q126 62 120 50 Z" fill="' + shade(a.skin, -16) + '" opacity=".55"/>';
    s += '<g class="face-wrap">' + face(expr, a) + '</g>';
    s += hairFront(a);
    s += accessories(a);
    s += prop(a);
    s += '</g></svg>';
    return s;
  }

  // ---------- v5.3 Oracle Mirror puppet (PHASE-1 PLACEHOLDER: same signature as the phase-2 art) ----------
  const ORACLE_DEFAULT = { hat: 'hat_none', outfit: 'outfit_classic', glasses: 'glasses_none', trinket: 'trinket_none' };
  /**
   * Paper-cut Oracle bust behind a desk, viewBox 0 0 200 240. Layers: mirror -> outfit -> head ->
   * glasses/necklace -> hat/hair -> desk + trinket. `standalone` adds xmlns + size and uses no
   * external <use>/filters, so the string can be drawn onto the result-card canvas.
   */
  function oraclePuppetSVG(equipped, viewBox, standalone) {
    const eq = Object.assign({}, ORACLE_DEFAULT, equipped || {});
    const ns = standalone ? ' xmlns="http://www.w3.org/2000/svg" width="200" height="240"' : '';
    const vb = viewBox || '0 0 200 240';

    const bgLayer = '<g class="po-layer-bg">' +
      '<path d="M12 232 L12 68 Q12 12 100 12 Q188 12 188 68 L188 232 Z" fill="#C99A3B"/>' +
      '<path d="M100 12 Q188 12 188 68 L188 232 L100 232 Z" fill="#B0832F" opacity="0.45"/>' +
      '<path d="M22 224 L22 72 Q22 22 100 22 Q178 22 178 72 L178 224 Z" fill="#F4ECD8"/>' +
      '<path d="M36 168 L126 30 L146 36 L52 182 Z" fill="#FFFDF6" opacity="0.55"/>' +
      '<path d="M64 186 L154 48 L162 54 L72 192 Z" fill="#FFFDF6" opacity="0.35"/>' +
      '<path d="M22 72 Q22 24 72 22 L46 66 Q30 78 22 96 Z" fill="#8B2626"/>' +
      '<path d="M178 72 Q178 24 128 22 L154 66 Q170 78 178 96 Z" fill="#6E1D1D"/>' +
      '<path d="M100 4 L106 16 L100 24 L94 16 Z" fill="#E0BE6A"/>' +
      '<path d="M100 22 L88 14 L86 22 L96 25 Z M100 22 L112 14 L114 22 L104 25 Z" fill="#C99A3B"/>' +
      '</g>';

    const OUTFITS = {
      outfit_classic: '<path d="M44 198 L54 146 Q68 134 100 134 Q132 134 146 146 L156 198 Z" fill="#8B2626"/>' +
        '<path d="M100 134 Q132 134 146 146 L156 198 L100 198 Z" fill="#6E1D1D" opacity="0.55"/>' +
        '<path d="M84 134 L100 152 L116 134 L122 140 L100 162 L78 140 Z" fill="#C99A3B"/>' +
        '<path d="M100 160 L124 176 L120 198 L100 198 Z" fill="#5A1515" opacity="0.35"/>' +
        '<rect x="97" y="164" width="12" height="3" rx="1.5" fill="#E0BE6A"/>' +
        '<rect x="97" y="176" width="12" height="3" rx="1.5" fill="#E0BE6A"/>',
      outfit_white: '<path d="M44 198 L54 146 Q68 134 100 134 Q132 134 146 146 L156 198 Z" fill="#F4ECD8"/>' +
        '<path d="M100 134 Q132 134 146 146 L156 198 L100 198 Z" fill="#E5DEC9"/>' +
        '<path d="M62 138 L140 198 L112 198 L48 152 Z" fill="#FFFDF6"/>' +
        '<path d="M62 138 L140 198 L134 198 L58 141 Z" fill="#C99A3B" opacity="0.65"/>' +
        '<path d="M84 134 Q100 148 116 134 L112 139 Q100 151 88 139 Z" fill="#D5CCB6"/>',
      outfit_gold: '<path d="M42 198 L52 144 Q68 134 100 134 Q132 134 148 144 L158 198 Z" fill="#C99A3B"/>' +
        '<path d="M100 134 Q132 134 148 144 L158 198 L100 198 Z" fill="#A67B28" opacity="0.55"/>' +
        '<path d="M84 134 L100 176 L116 134 Z" fill="#F4ECD8"/>' +
        '<path d="M96 142 L104 142 L106 176 L100 184 L94 176 Z" fill="#8B2626"/>' +
        '<path d="M84 134 L72 152 L82 156 L78 166 L100 178 Z" fill="#E0BE6A"/>' +
        '<path d="M116 134 L128 152 L118 156 L122 166 L100 178 Z" fill="#B0832F"/>' +
        '<path d="M122 164 L136 164 L132 156 L126 160 Z" fill="#8B2626"/>',
      outfit_cyber: '<path d="M42 198 L50 144 Q68 134 100 134 Q132 134 150 144 L158 198 Z" fill="#3E5C63"/>' +
        '<path d="M100 134 Q132 134 150 144 L158 198 L100 198 Z" fill="#2A4248" opacity="0.6"/>' +
        '<path d="M74 134 L82 122 L92 142 Z M126 134 L118 122 L108 142 Z" fill="#4A6B5D"/>' +
        '<path d="M100 146 L112 162 L100 178 L88 162 Z" fill="#C99A3B"/>' +
        '<path d="M100 152 L106 162 L100 172 L94 162 Z" fill="#3E5C63"/>' +
        '<rect x="66" y="160" width="16" height="3" fill="#E0BE6A"/>' +
        '<rect x="118" y="160" width="16" height="3" fill="#E0BE6A"/>' +
        '<circle cx="64" cy="161.5" r="3" fill="#E0BE6A"/>' +
        '<circle cx="136" cy="161.5" r="3" fill="#E0BE6A"/>',
      outfit_street: '<path d="M44 198 L54 146 Q68 134 100 134 Q132 134 146 146 L156 198 Z" fill="#2A1E1B"/>' +
        '<path d="M100 134 Q132 134 146 146 L156 198 L100 198 Z" fill="#1C1311" opacity="0.5"/>' +
        '<path d="M82 134 Q100 148 118 134 L115 140 Q100 154 85 140 Z" fill="#E5DEC9"/>' +
        '<rect x="82" y="152" width="36" height="34" fill="#8B2626"/>' +
        '<path d="M100 156 L112 169 L100 182 L88 169 Z" fill="#E0BE6A"/>' +
        '<circle cx="100" cy="169" r="4" fill="#2A1E1B"/>'
    };
    // v5.3.1 extra outfits
    OUTFITS.outfit_chinese = '<path d="M44 198 L54 146 Q68 134 100 134 Q132 134 146 146 L156 198 Z" fill="#3F7A66"/>' +
      '<path d="M100 134 Q132 134 146 146 L156 198 L100 198 Z" fill="#2F5E4E" opacity="0.6"/>' +
      '<path d="M84 134 L86 148 L114 148 L116 134 Q100 142 84 134 Z" fill="#C99A3B"/>' +
      '<path d="M100 148 L100 198" stroke="#E0BE6A" stroke-width="2"/>' +
      '<circle cx="100" cy="158" r="3.6" fill="#E0BE6A"/><circle cx="100" cy="171" r="3.6" fill="#E0BE6A"/><circle cx="100" cy="184" r="3.6" fill="#E0BE6A"/>' +
      '<path d="M48 190 L152 190" stroke="#E0BE6A" stroke-width="2.4" opacity="0.7"/>' +
      '<path d="M70 160 Q78 154 86 160 Q78 166 70 160 Z M114 160 Q122 154 130 160 Q122 166 114 160 Z" fill="#E0BE6A" opacity="0.75"/>';
    OUTFITS.outfit_pajama = '<path d="M44 198 L54 146 Q68 134 100 134 Q132 134 146 146 L156 198 Z" fill="#E7B8C4"/>' +
      '<path d="M100 134 Q132 134 146 146 L156 198 L100 198 Z" fill="#D49AAB" opacity="0.7"/>' +
      '<path d="M84 134 Q100 150 116 134 L112 140 Q100 154 88 140 Z" fill="#F4ECD8"/>' +
      '<path d="M70 160 L73 166 L79 167 L74 171 L76 177 L70 174 L64 177 L66 171 L61 167 L67 166 Z" fill="#F4ECD8"/>' +
      '<path d="M122 150 L124 154 L128 155 L125 158 L126 162 L122 160 L118 162 L119 158 L116 155 L120 154 Z" fill="#F4ECD8"/>' +
      '<path d="M128 176 Q140 174 140 186 Q132 184 128 176 Z" fill="#FFFDF6"/>' +
      '<circle cx="100" cy="166" r="2.4" fill="#F4ECD8"/><circle cx="100" cy="180" r="2.4" fill="#F4ECD8"/>';
    OUTFITS.outfit_thaiformal = '<path d="M44 198 L54 146 Q68 134 100 134 Q132 134 146 146 L156 198 Z" fill="#F0E2B6"/>' +
      '<path d="M100 134 Q132 134 146 146 L156 198 L100 198 Z" fill="#DCC98F" opacity="0.7"/>' +
      '<path d="M84 134 L86 148 L114 148 L116 134 Q100 142 84 134 Z" fill="#C99A3B"/>' +
      '<path d="M100 148 L100 198" stroke="#8A6424" stroke-width="1.6"/>' +
      '<circle cx="100" cy="155" r="2.8" fill="#8B2626"/><circle cx="100" cy="165" r="2.8" fill="#8B2626"/><circle cx="100" cy="175" r="2.8" fill="#8B2626"/><circle cx="100" cy="185" r="2.8" fill="#8B2626"/>' +
      '<rect x="68" y="168" width="14" height="14" fill="none" stroke="#8A6424" stroke-width="1.6"/>';
    OUTFITS.outfit_hoodie = '<path d="M70 140 Q100 116 130 140 L124 152 Q100 140 76 152 Z" fill="#3A3A44"/>' +
      '<path d="M44 198 L54 146 Q68 134 100 134 Q132 134 146 146 L156 198 Z" fill="#4A4A55"/>' +
      '<path d="M100 134 Q132 134 146 146 L156 198 L100 198 Z" fill="#363640" opacity="0.7"/>' +
      '<path d="M88 140 L90 172 M112 140 L110 172" stroke="#F4ECD8" stroke-width="2.2"/>' +
      '<circle cx="90" cy="174" r="2.6" fill="#E0BE6A"/><circle cx="110" cy="174" r="2.6" fill="#E0BE6A"/>' +
      '<path d="M72 184 L128 184 L134 198 L66 198 Z" fill="#363640"/>' +
      '<circle cx="100" cy="164" r="9" fill="#C99A3B"/><circle cx="104" cy="162" r="8" fill="#4A4A55"/>';
    const outfitLayer = '<g class="po-layer-outfit">' + (OUTFITS[eq.outfit] || OUTFITS.outfit_classic) + '</g>';

    const headLayer = '<g class="po-layer-head">' +
      '<rect x="88" y="118" width="24" height="22" rx="6" fill="#E5C7A3"/>' +
      '<path d="M88 124 Q100 134 112 124 L112 132 Q100 139 88 132 Z" fill="#C9A67E"/>' +
      '<ellipse cx="66" cy="94" rx="7" ry="10" fill="#E5C7A3"/>' +
      '<ellipse cx="134" cy="94" rx="7" ry="10" fill="#D4B28C"/>' +
      '<path d="M68 86 Q68 54 100 54 Q132 54 132 86 Q132 126 100 128 Q68 126 68 86 Z" fill="#F0D5B3"/>' +
      '<path d="M100 54 Q132 54 132 86 Q132 126 100 128 Z" fill="#DFBE97" opacity="0.5"/>' +
      '<ellipse cx="79" cy="102" rx="6.5" ry="3.5" fill="#C97A6D" opacity="0.28"/>' +
      '<ellipse cx="121" cy="102" rx="6.5" ry="3.5" fill="#C97A6D" opacity="0.28"/>' +
      '<path d="M77 82 Q85 78 92 81 L91 84 Q85 82 78 85 Z" fill="#2A1E1B"/>' +
      '<path d="M108 81 Q115 78 123 82 L122 85 Q115 82 109 84 Z" fill="#2A1E1B"/>' +
      '<ellipse cx="85" cy="91" rx="3.4" ry="4" fill="#2A1E1B"/>' +
      '<ellipse cx="115" cy="91" rx="3.4" ry="4" fill="#2A1E1B"/>' +
      '<circle cx="86" cy="89.5" r="1.1" fill="#F4ECD8"/>' +
      '<circle cx="116" cy="89.5" r="1.1" fill="#F4ECD8"/>' +
      '<path d="M100 88 L104 101 L97 102 Z" fill="#D4B28C"/>' +
      '<path d="M91 111 Q100 116 109 111 L107 114 Q100 118 93 114 Z" fill="#8B2626"/>' +
      '</g>';

    const GLASSES = {
      glasses_none: '',
      glasses_round: '<circle cx="85" cy="91" r="11" fill="#F4ECD8" opacity="0.24"/>' +
        '<circle cx="115" cy="91" r="11" fill="#F4ECD8" opacity="0.24"/>' +
        '<circle cx="85" cy="91" r="11" fill="none" stroke="#C99A3B" stroke-width="2.6"/>' +
        '<circle cx="115" cy="91" r="11" fill="none" stroke="#C99A3B" stroke-width="2.6"/>' +
        '<path d="M96 91 Q100 88 104 91" fill="none" stroke="#C99A3B" stroke-width="2.4"/>' +
        '<path d="M68 89 L74 90 M126 90 L132 89" stroke="#B0832F" stroke-width="2.2"/>',
      glasses_shades: '<path d="M70 84 L96 84 L94 98 Q83 102 72 97 Z" fill="#2A1E1B"/>' +
        '<path d="M104 84 L130 84 L128 97 Q117 102 106 98 Z" fill="#2A1E1B"/>' +
        '<rect x="94" y="86" width="12" height="3.5" fill="#C99A3B"/>' +
        '<path d="M74 86 L82 86 L76 96 L72 96 Z" fill="#F4ECD8" opacity="0.32"/>' +
        '<path d="M108 86 L116 86 L110 96 L106 96 Z" fill="#F4ECD8" opacity="0.32"/>',
      glasses_monocle: '<circle cx="115" cy="91" r="11.5" fill="#E0BE6A" opacity="0.22"/>' +
        '<circle cx="115" cy="91" r="11.5" fill="none" stroke="#C99A3B" stroke-width="2.8"/>' +
        '<path d="M126 95 Q134 114 126 142" fill="none" stroke="#C99A3B" stroke-width="1.8" stroke-dasharray="3 2"/>',
      glasses_amulet: '<g fill="#C99A3B">' +
        '<circle cx="80" cy="134" r="4.2"/><circle cx="84" cy="143" r="4.4"/><circle cx="91" cy="150" r="4.6"/>' +
        '<circle cx="100" cy="153" r="5.2" fill="#E0BE6A"/>' +
        '<circle cx="109" cy="150" r="4.6"/><circle cx="116" cy="143" r="4.4"/><circle cx="120" cy="134" r="4.2"/>' +
        '</g><path d="M100 157 L106 167 L100 175 L94 167 Z" fill="#8B2626"/><circle cx="100" cy="166" r="2.2" fill="#E0BE6A"/>'
    };
    // v5.3.1 extra glasses
    GLASSES.glasses_heart = '<path d="M85 100 L75 90 Q73 83 80 82 Q85 82 85 87 Q85 82 90 82 Q97 83 95 90 Z" fill="#E67E9F" opacity="0.6"/>' +
      '<path d="M85 100 L75 90 Q73 83 80 82 Q85 82 85 87 Q85 82 90 82 Q97 83 95 90 Z" fill="none" stroke="#8B2626" stroke-width="2.2"/>' +
      '<path d="M115 100 L105 90 Q103 83 110 82 Q115 82 115 87 Q115 82 120 82 Q127 83 125 90 Z" fill="#E67E9F" opacity="0.6"/>' +
      '<path d="M115 100 L105 90 Q103 83 110 82 Q115 82 115 87 Q115 82 120 82 Q127 83 125 90 Z" fill="none" stroke="#8B2626" stroke-width="2.2"/>' +
      '<path d="M95 88 Q100 85 105 88" fill="none" stroke="#8B2626" stroke-width="2"/>' +
      '<path d="M68 88 L74 88 M126 88 L132 88" stroke="#8B2626" stroke-width="2"/>';
    GLASSES.glasses_mask = '<path d="M72 98 Q100 110 128 98 L127 120 Q100 134 73 120 Z" fill="#F4ECD8"/>' +
      '<path d="M100 104 L128 98 L127 120 Q113 128 100 130 Z" fill="#E5DEC9"/>' +
      '<path d="M76 106 Q100 115 124 106 M76 114 Q100 124 124 114" fill="none" stroke="#C9B98E" stroke-width="1.2"/>' +
      '<path d="M72 98 L64 92 M128 98 L136 92 M73 120 L65 126 M127 120 L135 126" stroke="#D5CCB6" stroke-width="2"/>' +
      '<path d="M100 108 L108 117 L100 126 L92 117 Z" fill="none" stroke="#8B2626" stroke-width="2"/>' +
      '<circle cx="100" cy="117" r="2" fill="#8B2626"/>';
    const glassesLayer = '<g class="po-layer-glasses">' + (GLASSES[eq.glasses] || '') + '</g>';

    const HATS = {
      hat_none: '<circle cx="100" cy="44" r="14" fill="#2A1E1B"/>' +
        '<path d="M100 30 A14 14 0 0 1 100 58 Z" fill="#1C1311" opacity="0.5"/>' +
        '<rect x="78" y="42" width="44" height="3.2" rx="1.6" fill="#C99A3B"/>' +
        '<circle cx="122" cy="43.6" r="4" fill="#8B2626"/>' +
        '<path d="M66 86 Q66 50 100 50 Q134 50 134 86 Q128 66 100 66 Q72 66 66 86 Z" fill="#2A1E1B"/>',
      hat_brahmin: '<path d="M66 84 Q68 62 100 62 Q132 62 134 84 L128 74 Q100 68 72 74 Z" fill="#2A1E1B"/>' +
        '<path d="M100 14 L112 46 L88 46 Z" fill="#E0BE6A"/>' +
        '<path d="M100 14 L112 46 L100 46 Z" fill="#C99A3B"/>' +
        '<path d="M74 62 L82 42 L118 42 L126 62 Z" fill="#F4ECD8"/>' +
        '<path d="M100 42 L118 42 L126 62 L100 62 Z" fill="#E5DEC9"/>' +
        '<path d="M68 68 L74 56 L126 56 L132 68 Q100 62 68 68 Z" fill="#8B2626"/>' +
        '<path d="M100 52 L106 62 L100 68 L94 62 Z" fill="#E0BE6A"/>',
      hat_goldcrown: '<path d="M66 84 Q68 60 100 60 Q132 60 134 84 L128 72 Q100 66 72 72 Z" fill="#2A1E1B"/>' +
        '<path d="M68 68 L64 38 L82 52 L100 26 L118 52 L136 38 L132 68 Z" fill="#E0BE6A"/>' +
        '<path d="M100 26 L118 52 L136 38 L132 68 L100 68 Z" fill="#C99A3B" opacity="0.65"/>' +
        '<rect x="68" y="60" width="64" height="9" fill="#8B2626"/>' +
        '<circle cx="100" cy="64.5" r="4" fill="#F4ECD8"/>' +
        '<circle cx="82" cy="64.5" r="2.8" fill="#4A6B5D"/>' +
        '<circle cx="118" cy="64.5" r="2.8" fill="#4A6B5D"/>',
      hat_bucket: '<path d="M68 82 Q70 64 100 64 Q130 64 132 82 Z" fill="#2A1E1B"/>' +
        '<path d="M72 64 L78 40 L122 40 L128 64 Z" fill="#4A6B5D"/>' +
        '<path d="M100 40 L122 40 L128 64 L100 64 Z" fill="#365246" opacity="0.6"/>' +
        '<rect x="74" y="55" width="52" height="6" fill="#C99A3B"/>' +
        '<path d="M56 72 Q100 60 144 72 L138 78 Q100 68 62 78 Z" fill="#4A6B5D"/>' +
        '<path d="M100 63 Q122 65 144 72 L138 78 Q119 71 100 70 Z" fill="#365246" opacity="0.5"/>',
      hat_tinfoil: '<path d="M68 84 Q70 64 100 64 Q130 64 132 84 Z" fill="#2A1E1B"/>' +
        '<path d="M100 18 L134 68 L66 68 Z" fill="#D7DDD9"/>' +
        '<path d="M100 18 L134 68 L100 68 Z" fill="#AEB8B4"/>' +
        '<path d="M100 18 L86 68 L108 68 Z" fill="#EDF2EF" opacity="0.75"/>' +
        '<path d="M62 66 L76 62 L92 67 L110 62 L126 67 L138 65 L134 74 L66 74 Z" fill="#9AA5A1"/>' +
        '<circle cx="100" cy="17" r="4" fill="#C99A3B"/>'
    };
    // v5.3.1 extra hats (keep the topknot base from hat_none)
    HATS.hat_lotus = HATS.hat_none +
      '<path d="M100 22 Q109 34 100 48 Q91 34 100 22 Z" fill="#E67E9F"/>' +
      '<path d="M100 22 Q109 34 100 48 Z" fill="#C2456B" opacity="0.5"/>' +
      '<path d="M70 40 Q86 38 90 52 Q76 56 70 40 Z" fill="#F2B8C8"/>' +
      '<path d="M130 40 Q114 38 110 52 Q124 56 130 40 Z" fill="#E67E9F"/>' +
      '<path d="M82 60 Q92 52 100 60 Q108 52 118 60 Q100 70 82 60 Z" fill="#4A6B5D"/>' +
      '<circle cx="100" cy="56" r="4" fill="#E0BE6A"/>';
    HATS.hat_headband = HATS.hat_none +
      '<path d="M67 72 Q100 60 133 72 L133 80 Q100 68 67 80 Z" fill="#8B2626"/>' +
      '<path d="M100 63 Q133 72 133 80 L100 70 Z" fill="#6E1D1D" opacity="0.55"/>' +
      '<circle cx="100" cy="70" r="4.6" fill="#F4ECD8"/>' +
      '<circle cx="100" cy="70" r="2" fill="#8B2626"/>' +
      '<path d="M133 74 L146 66 L144 80 Z M133 78 L148 86 L142 90 Z" fill="#8B2626"/>';
    const hatLayer = '<g class="po-layer-hat">' + (HATS[eq.hat] || HATS.hat_none) + '</g>';

    const TRINKETS = {
      trinket_none: '',
      trinket_cat: '<g transform="translate(132, 166)">' +
        '<path d="M10 38 Q6 18 14 12 L16 4 L22 10 L30 10 L36 4 L38 12 Q46 18 42 38 Z" fill="#F4ECD8"/>' +
        '<path d="M26 10 L36 4 L38 12 Q46 18 42 38 L26 38 Z" fill="#E5DEC9"/>' +
        '<path d="M6 22 Q2 12 10 10 Q15 12 14 24 Z" fill="#F4ECD8"/>' +
        '<rect x="13" y="21" width="26" height="4" fill="#8B2626"/>' +
        '<circle cx="26" cy="25" r="3" fill="#C99A3B"/>' +
        '<circle cx="20" cy="16" r="1.6" fill="#2A1E1B"/>' +
        '<circle cx="32" cy="16" r="1.6" fill="#2A1E1B"/>' +
        '<path d="M24 18 L28 18 L26 20 Z" fill="#8B2626"/></g>',
      trinket_incense: '<g transform="translate(22, 162)">' +
        '<path d="M18 18 Q12 10 18 4 Q24 -2 18 -8" fill="none" stroke="#E5DEC9" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M26 16 Q32 8 26 2" fill="none" stroke="#E5DEC9" stroke-width="2.4" stroke-linecap="round" opacity="0.8"/>' +
        '<rect x="15" y="14" width="2.2" height="16" fill="#C99A3B"/>' +
        '<rect x="21" y="12" width="2.2" height="18" fill="#C99A3B"/>' +
        '<rect x="27" y="15" width="2.2" height="15" fill="#C99A3B"/>' +
        '<circle cx="16.1" cy="14" r="1.6" fill="#8B2626"/>' +
        '<circle cx="22.1" cy="12" r="1.6" fill="#8B2626"/>' +
        '<circle cx="28.1" cy="15" r="1.6" fill="#8B2626"/>' +
        '<path d="M8 28 L36 28 L33 42 L11 42 Z" fill="#C99A3B"/>' +
        '<path d="M22 28 L36 28 L33 42 L22 42 Z" fill="#A67B28" opacity="0.55"/>' +
        '<rect x="6" y="25" width="32" height="4" fill="#E0BE6A"/></g>',
      trinket_phone: '<g transform="translate(136, 152)">' +
        '<circle cx="22" cy="16" r="14" fill="none" stroke="#F4ECD8" stroke-width="4"/>' +
        '<circle cx="22" cy="16" r="14" fill="none" stroke="#C99A3B" stroke-width="1.2" opacity="0.6"/>' +
        '<rect x="15" y="7" width="14" height="22" rx="2" fill="#2A1E1B"/>' +
        '<rect x="17" y="10" width="10" height="16" fill="#3E5C63"/>' +
        '<circle cx="22" cy="14" r="2.2" fill="#8B2626"/>' +
        '<rect x="20.5" y="30" width="3" height="20" fill="#2A1E1B"/>' +
        '<path d="M22 44 L10 54 L14 54 L22 48 L30 54 L34 54 Z" fill="#2A1E1B"/></g>',
      trinket_catgold: '<g transform="translate(132, 166)">' +
        '<path d="M10 38 Q6 18 14 12 L16 4 L22 10 L30 10 L36 4 L38 12 Q46 18 42 38 Z" fill="#E0BE6A"/>' +
        '<path d="M26 10 L36 4 L38 12 Q46 18 42 38 L26 38 Z" fill="#C99A3B"/>' +
        '<path d="M6 22 Q2 12 10 10 Q15 12 14 24 Z" fill="#E0BE6A"/>' +
        '<rect x="13" y="21" width="26" height="4" fill="#8B2626"/>' +
        '<rect x="19" y="27" width="14" height="9" rx="2" fill="#F4ECD8"/>' +
        '<path d="M26 28.5 L29 31.5 L26 34.5 L23 31.5 Z" fill="#8B2626"/>' +
        '<circle cx="20" cy="16" r="1.6" fill="#2A1E1B"/>' +
        '<circle cx="32" cy="16" r="1.6" fill="#2A1E1B"/>' +
        '<path d="M24 18 L28 18 L26 20 Z" fill="#8B2626"/></g>'
    };

    // v5.3.1 extra desk trinkets
    TRINKETS.trinket_crystal = '<g transform="translate(130, 162)">' +
      '<path d="M8 46 L42 46 L38 36 L12 36 Z" fill="#C99A3B"/>' +
      '<path d="M25 36 L38 36 L42 46 L25 46 Z" fill="#A67B28" opacity="0.6"/>' +
      '<circle cx="25" cy="22" r="17" fill="#B7D6DB"/>' +
      '<path d="M25 5 A17 17 0 0 1 25 39 Z" fill="#8FB8BF" opacity="0.65"/>' +
      '<path d="M14 14 Q18 8 25 8" fill="none" stroke="#FFFDF6" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M26 18 L28 23 L33 24 L28 26 L26 31 L24 26 L19 24 L24 23 Z" fill="#F4ECD8"/></g>';
    TRINKETS.trinket_lantern = '<g transform="translate(18, 138)">' +
      '<path d="M22 0 L22 10" stroke="#2A1E1B" stroke-width="2"/>' +
      '<rect x="12" y="10" width="20" height="6" fill="#C99A3B"/>' +
      '<ellipse cx="22" cy="34" rx="20" ry="20" fill="#C0392B"/>' +
      '<path d="M22 14 A20 20 0 0 1 22 54 Z" fill="#8B2626" opacity="0.6"/>' +
      '<path d="M22 14 Q12 34 22 54 M22 14 Q32 34 22 54" fill="none" stroke="#E0BE6A" stroke-width="1.4" opacity="0.8"/>' +
      '<rect x="12" y="52" width="20" height="6" fill="#C99A3B"/>' +
      '<path d="M22 58 L22 68 M18 58 L16 70 M26 58 L28 70" stroke="#E0BE6A" stroke-width="2" stroke-linecap="round"/>' +
      '<circle cx="22" cy="34" r="6" fill="#F2D16B" opacity="0.7"/></g>';
    const deskLayer = '<g class="po-layer-desk">' +
      '<rect x="8" y="196" width="184" height="38" fill="#8B2626"/>' +
      '<rect x="100" y="196" width="92" height="38" fill="#6E1D1D" opacity="0.45"/>' +
      '<rect x="8" y="196" width="184" height="5" fill="#C99A3B"/>' +
      '<rect x="8" y="201" width="184" height="3" fill="#2A1E1B" opacity="0.22"/>' +
      '<path d="M20 234 L32 222 L44 234 M156 234 L168 222 L180 234" fill="#C99A3B" opacity="0.5"/>' +
      (TRINKETS[eq.trinket] || '') + '</g>';

    return '<svg' + ns + ' viewBox="' + vb + '" class="oracle-puppet-svg" aria-hidden="true">' +
      bgLayer + outfitLayer + headLayer + glassesLayer + hatLayer + deskLayer + '</svg>';
  }

  // ---------- backdrops (viewBox 0 0 360 300) ----------
  const CUT = 'filter="url(#paper-cutout-sm)"';
  const BACKDROPS = {
    1: () => '<svg viewBox="0 0 360 300" preserveAspectRatio="xMidYMid slice">' +
      '<rect width="360" height="300" fill="#3E4A5C"/>' +
      '<path d="' + blob(150, 84, 13, 13, 12, 7, 0.08) + '" fill="#E9DEC2"/><circle cx="156" cy="80" r="11" fill="#3E4A5C"/>' +
      '<path d="M0 170 L0 110 L30 110 L30 90 L64 90 L64 120 L96 120 L96 70 L130 70 L130 130 L230 130 L230 84 L262 84 L262 110 L300 110 L300 76 L332 76 L332 120 L360 120 L360 170 Z" fill="#33404F"/>' +
      '<g fill="#F2D16B" opacity=".55"><rect x="104" y="82" width="6" height="6"/><rect x="116" y="96" width="6" height="6"/><rect x="240" y="96" width="6" height="6"/><rect x="310" y="88" width="6" height="6"/><rect x="40" y="100" width="6" height="6"/><rect x="276" y="118" width="6" height="6"/></g>' +
      '<g ' + CUT + '>' +
      '<rect x="0" y="0" width="360" height="40" fill="#9A958D"/><rect x="0" y="36" width="360" height="10" fill="#7E7972"/>' +
      '<path d="M0 0 L360 0 L360 6 L0 6 Z" fill="#B5B0A6"/>' +
      '<rect x="14" y="46" width="44" height="210" fill="#A9A49B"/><rect x="46" y="46" width="12" height="210" fill="#8E8981"/>' +
      '<rect x="302" y="46" width="44" height="210" fill="#A9A49B"/><rect x="302" y="46" width="12" height="210" fill="#8E8981"/>' +
      '<g transform="rotate(-4 36 150)"><rect x="18" y="128" width="34" height="44" fill="#F4ECD8"/><rect x="18" y="128" width="34" height="11" fill="#8B2626"/><text x="35" y="136.5" font-size="7" text-anchor="middle" fill="#F4ECD8" font-family="Mitr,sans-serif">ดูดวง</text><text x="35" y="156" font-size="11" text-anchor="middle" fill="#231A14" font-family="Mitr,sans-serif">99.-</text></g>' +
      '<rect x="306" y="160" width="36" height="26" fill="#F4ECD8" transform="rotate(4 324 173)"/><path d="M312 168 H336 M312 176 H330" stroke="#8B2626" stroke-width="2"/>' +
      '<g transform="translate(72 222)"><path d="M0 0 L30 0 L27 6 L3 6 Z" fill="#C0504D"/><path d="M5 6 L1 30 L6 30 L9 6 Z M25 6 L29 30 L24 30 L21 6 Z" fill="#A33F3C"/></g>' +
      '</g>' +
      '<g fill="#7E7972"><rect x="20" y="8" width="4" height="22"/><rect x="70" y="8" width="4" height="22"/><rect x="120" y="8" width="4" height="22"/><rect x="236" y="8" width="4" height="22"/><rect x="286" y="8" width="4" height="22"/><rect x="336" y="8" width="4" height="22"/></g>' +
      '<path d="M20 120 L40 118 M24 190 L50 192 M310 100 L336 104" stroke="#6E6A63" stroke-width="2"/>' +
      '<path d="M0 60 Q90 100 180 64 Q270 30 360 70" stroke="#231A14" stroke-width="2" fill="none"/><path d="M0 74 Q120 120 250 60" stroke="#231A14" stroke-width="1.5" fill="none"/>' +
      '<g class="bulb-swing"><path d="M250 46 L250 98" stroke="#231A14" stroke-width="2"/><g class="flicker"><path d="M214 254 L250 104 L286 254 Z" fill="#F2D16B" opacity=".14"/><circle cx="250" cy="110" r="9" fill="#F2D16B"/></g><rect x="244" y="96" width="12" height="8" fill="#5A4A3C"/></g>' +
      '<rect x="0" y="246" width="360" height="54" fill="#5E5A54"/><path d="M0 246 L360 246 L360 252 L0 252 Z" fill="#6E6A63"/><path d="M60 270 L90 262 L104 276 M250 280 L270 268" stroke="#4A4641" stroke-width="2" fill="none"/>' +
      '<g ' + CUT + '><path d="M318 248 Q314 226 322 218 L320 208 L326 214 L332 214 L338 208 L336 218 Q344 228 340 248 Z" fill="#2E2B30"/><circle cx="325" cy="221" r="1.6" fill="#F2D16B"/><circle cx="333" cy="221" r="1.6" fill="#F2D16B"/></g>' +
      '<path class="tail" d="M340 244 Q356 240 352 224" stroke="#2E2B30" stroke-width="4" fill="none" stroke-linecap="round"/>' +
      '</svg>',
    2: () => '<svg viewBox="0 0 360 300" preserveAspectRatio="xMidYMid slice">' +
      '<rect width="360" height="300" fill="#9DB8B5"/>' +
      '<rect y="0" width="360" height="22" fill="#E9DEC2"/><rect y="20" width="360" height="5" fill="#C9B88F"/>' +
      '<rect y="168" width="360" height="90" fill="#E9DEC2"/><rect y="164" width="360" height="6" fill="#C9B88F"/>' +
      '<path d="M40 120 L44 100 L60 110 M300 160 L310 150 L306 140" stroke="#86A19E" stroke-width="2" fill="none"/>' +
      '<g ' + CUT + '>' +
      '<g transform="rotate(-3 54 80)"><rect x="24" y="44" width="62" height="78" fill="#F4ECD8"/><rect x="24" y="44" width="62" height="18" fill="#8B2626"/>' +
      '<g fill="#C9B88F"><rect x="30" y="68" width="8" height="7"/><rect x="42" y="68" width="8" height="7"/><rect x="54" y="68" width="8" height="7"/><rect x="66" y="68" width="8" height="7"/><rect x="30" y="80" width="8" height="7"/><rect x="42" y="80" width="8" height="7"/><rect x="66" y="80" width="8" height="7"/><rect x="30" y="92" width="8" height="7"/><rect x="42" y="92" width="8" height="7"/><rect x="54" y="92" width="8" height="7"/><rect x="66" y="92" width="8" height="7"/><rect x="30" y="104" width="8" height="7"/><rect x="42" y="104" width="8" height="7"/></g><rect x="54" y="80" width="8" height="7" fill="#8B2626"/>' +
      '<path d="M86 122 L80 128 L86 128 Z" fill="#E9DEC2"/></g>' +
      '<rect x="262" y="48" width="78" height="96" fill="#5D7A86"/><rect x="266" y="52" width="34" height="88" fill="#BFD6D9"/><rect x="302" y="52" width="34" height="88" fill="#BFD6D9"/>' +
      '<path d="M266 110 L300 100 L300 140 L266 140 Z M302 104 L336 112 L336 140 L302 140 Z" fill="#8FA9AE"/>' +
      '<rect x="252" y="144" width="98" height="8" fill="#8A6A48"/>' +
      '<g transform="translate(112 52)"><rect x="0" y="22" width="56" height="5" fill="#8A6A48"/><path d="M6 22 L10 10 L18 10 L22 22 Z M34 22 L38 12 L46 12 L50 22 Z" fill="#F4ECD8"/><path d="M8 4 Q28 30 48 4" stroke="#C2456B" stroke-width="5" fill="none" stroke-dasharray="3 3"/></g>' +
      '<rect x="190" y="112" width="14" height="20" fill="#E9DEC2"/><circle cx="197" cy="122" r="3" fill="#8A6A48"/>' +
      '</g>' +
      '<g stroke="#5D7A86" stroke-width="3"><path d="M266 64 H300 M266 78 H300 M266 92 H300 M302 64 H336 M302 78 H336 M302 92 H336"/></g>' +
      '<rect x="176" y="22" width="8" height="22" fill="#5A4A3C"/>' +
      '<g class="fan-blades"><path d="M180 26 L246 16 L248 30 Z" fill="#E9DEC2"/><path d="M180 26 L136 74 L126 64 Z" fill="#E9DEC2"/><path d="M180 26 L148 -14 L160 -20 Z" fill="#E9DEC2"/><circle cx="180" cy="26" r="8" fill="#5A4A3C"/></g>' +
      '<rect x="0" y="250" width="360" height="50" fill="#8A6A48"/><g fill="#7A5C3D"><rect x="0" y="250" width="30" height="17"/><rect x="60" y="250" width="30" height="17"/><rect x="120" y="250" width="30" height="17"/><rect x="180" y="250" width="30" height="17"/><rect x="240" y="250" width="30" height="17"/><rect x="300" y="250" width="30" height="17"/><rect x="30" y="267" width="30" height="17"/><rect x="90" y="267" width="30" height="17"/><rect x="150" y="267" width="30" height="17"/><rect x="210" y="267" width="30" height="17"/><rect x="270" y="267" width="30" height="17"/><rect x="330" y="267" width="30" height="17"/></g>' +
      '</svg>',
    3: () => {
      let flames = '';
      for (let i = 0; i < 6; i++) {
        const x = 18 + i * 56;
        flames += '<path d="M' + x + ' 150 Q' + (x + 6) + ' 118 ' + (x + 20) + ' 100 Q' + (x + 16) + ' 120 ' + (x + 28) + ' 126 Q' + (x + 36) + ' 104 ' + (x + 34) + ' 84 Q' + (x + 50) + ' 116 ' + (x + 40) + ' 150 Z" fill="#8E4A2C"/>';
        flames += '<path d="M' + (x + 12) + ' 150 Q' + (x + 16) + ' 128 ' + (x + 24) + ' 118 Q' + (x + 26) + ' 132 ' + (x + 32) + ' 134 Q' + (x + 36) + ' 120 ' + (x + 34) + ' 110 Q' + (x + 42) + ' 134 ' + (x + 34) + ' 150 Z" fill="#A8663A"/>';
        flames += '<path d="M' + (x + 18) + ' 150 Q' + (x + 22) + ' 138 ' + (x + 28) + ' 136 Q' + (x + 31) + ' 144 ' + (x + 28) + ' 150 Z" fill="#5E1A1A"/>';
      }
      let canopy = '';
      for (let i = 0; i < 12; i++) canopy += '<path d="M' + (i * 30) + ' 18 Q' + (i * 30 + 15) + ' 34 ' + (i * 30 + 30) + ' 18 Z" fill="#C99A3B"/>';
      const lantern = (x, d) => '<g class="lantern" style="animation-delay:' + d + 's;transform-origin:' + x + 'px 18px"><path d="M' + x + ' 18 V40" stroke="#231A14" stroke-width="1.5"/><path d="' + blob(x, 54, 11, 15, 12, x, 0.06) + '" fill="#C0504D"/><rect x="' + (x - 6) + '" y="38" width="12" height="4" fill="#C99A3B"/><rect x="' + (x - 6) + '" y="67" width="12" height="4" fill="#C99A3B"/><path d="M' + x + ' 71 V82" stroke="#C99A3B" stroke-width="2"/></g>';
      return '<svg viewBox="0 0 360 300" preserveAspectRatio="xMidYMid slice">' +
        '<rect width="360" height="300" fill="#7A2424"/>' +
        '<rect x="8" y="30" width="344" height="190" fill="#561616"/>' +
        '<g opacity=".5"><g>' + flames + '</g>' +
        '<g transform="translate(0 92) scale(1 -1) translate(0 -232)" opacity=".7">' + flames + '</g></g>' +
        '<g ' + CUT + '><path d="M8 30 L352 30 L352 38 L8 38 Z M8 212 L352 212 L352 220 L8 220 Z" fill="#C99A3B"/>' +
        '<path d="M120 30 V220 M240 30 V220" stroke="#C99A3B" stroke-width="6"/></g>' +
        '<rect x="0" y="0" width="360" height="20" fill="#561616"/><g ' + CUT + '>' + canopy + '</g>' +
        lantern(70, 0) + lantern(290, 0.8) +
        '<g ' + CUT + '><path d="M24 196 L62 196 L56 230 L30 230 Z" fill="#8A6424"/><rect x="20" y="190" width="46" height="8" fill="#C99A3B"/>' +
        '<g transform="translate(296 150)"><rect x="16" y="0" width="8" height="70" fill="#8A6424"/><path d="M4 0 L36 0 L28 -22 L12 -22 Z" fill="#F2D16B"/></g></g>' +
        '<path d="M38 190 V150 M44 190 V146 M50 190 V152" stroke="#8B5E3C" stroke-width="2"/><circle class="ember" cx="38" cy="150" r="2" fill="#E07B39"/><circle class="ember" cx="44" cy="146" r="2" fill="#E07B39"/><circle class="ember" cx="50" cy="152" r="2" fill="#E07B39"/>' +
        '<path class="smoke-rise" d="M44 142 Q36 126 46 112 Q56 98 44 84" stroke="#E5DEC9" stroke-width="4" fill="none" stroke-linecap="round"/>' +
        '<path class="smoke-rise s2" d="M38 144 Q30 130 38 118 Q46 106 36 94" stroke="#E5DEC9" stroke-width="3" fill="none" stroke-linecap="round"/>' +
        '<path class="smoke-rise s3" d="M50 146 Q58 132 50 120 Q42 108 52 96" stroke="#E5DEC9" stroke-width="3" fill="none" stroke-linecap="round"/>' +
        '<rect x="0" y="238" width="360" height="62" fill="#6E4A2E"/><path d="M0 238 L360 238 L360 246 L0 246 Z" fill="#8A6424"/>' +
        '<path d="M70 262 L290 262 L310 300 L50 300 Z" fill="#8B2626"/><path d="M80 268 L280 268 L296 300 L64 300 Z" fill="none" stroke="#C99A3B" stroke-width="2" stroke-dasharray="6 4"/>' +
        '</svg>';
    },
    4: () => {
      const spire = (x, y, h, c) => '<path d="M' + (x - 9) + ' ' + y + ' L' + x + ' ' + (y - h) + ' L' + (x + 9) + ' ' + y + ' Z" fill="' + c + '"/>';
      let stars = '';
      [[150, 110, 0], [214, 96, 0.7], [176, 150, 1.4], [132, 176, 2.1], [228, 170, 0.4]].forEach(([x, y, d]) => {
        stars += '<path class="twinkle" style="animation-delay:' + d + 's" d="M' + x + ' ' + (y - 5) + ' L' + (x + 1.5) + ' ' + (y - 1.5) + ' L' + (x + 5) + ' ' + y + ' L' + (x + 1.5) + ' ' + (y + 1.5) + ' L' + x + ' ' + (y + 5) + ' L' + (x - 1.5) + ' ' + (y + 1.5) + ' L' + (x - 5) + ' ' + y + ' L' + (x - 1.5) + ' ' + (y - 1.5) + ' Z" fill="#F2D16B"/>';
      });
      return '<svg viewBox="0 0 360 300" preserveAspectRatio="xMidYMid slice">' +
        '<rect width="360" height="300" fill="#5E1A26"/>' +
        '<g ' + CUT + '>' +
        '<path d="M40 300 L40 120 Q40 34 180 22 Q320 34 320 120 L320 300 Z" fill="#C99A3B"/>' +
        spire(180, 24, 22, '#C99A3B') + spire(110, 40, 14, '#C99A3B') + spire(250, 40, 14, '#C99A3B') +
        '<path d="M62 300 L62 128 Q62 52 180 42 Q298 52 298 128 L298 300 Z" fill="#E9DEC2"/>' +
        '<path d="M84 300 L84 136 Q84 72 180 62 Q276 72 276 136 L276 300 Z" fill="#B0832F"/>' +
        '<path d="M104 300 L104 144 Q104 90 180 80 Q256 90 256 144 L256 300 Z" fill="#7A2424"/>' +
        '</g>' +
        '<path d="M120 300 L180 70 L240 300 Z" fill="#F4ECD8" opacity=".16"/>' + stars +
        '<g ' + CUT + '>' +
        '<path d="M0 0 L70 0 Q60 80 74 150 Q60 230 80 300 L0 300 Z" fill="#8B2626"/>' +
        '<path d="M360 0 L290 0 Q300 80 286 150 Q300 230 280 300 L360 300 Z" fill="#8B2626"/>' +
        '<path d="M0 0 L360 0 L360 26 Q300 40 240 26 Q180 44 120 26 Q60 40 0 26 Z" fill="#6E1D1D"/>' +
        '<rect x="62" y="140" width="16" height="10" fill="#C99A3B"/><path d="M66 150 L62 172 L78 172 L74 150 Z" fill="#C99A3B"/>' +
        '<rect x="282" y="140" width="16" height="10" fill="#C99A3B"/><path d="M286 150 L282 172 L298 172 L294 150 Z" fill="#C99A3B"/>' +
        '</g>' +
        '<path d="M20 0 Q14 150 30 300 M46 0 Q40 150 56 300 M340 0 Q346 150 330 300 M314 0 Q320 150 304 300" stroke="#6E1D1D" stroke-width="5" fill="none"/>' +
        '<path d="M0 26 Q60 40 120 26 Q180 44 240 26 Q300 40 360 26" stroke="#C99A3B" stroke-width="3" fill="none"/>' +
        '<rect x="0" y="252" width="360" height="48" fill="#4A2A1C"/><path d="M0 252 H360" stroke="#C99A3B" stroke-width="3"/>' +
        '<ellipse cx="180" cy="276" rx="70" ry="10" fill="#F4ECD8" opacity=".12"/>' +
        '</svg>';
    }
  };

  // ---------- incense drama gauge ----------
  /**
   * A paper incense stick burning down: the stick is what's left before the
   * exposé. Red cut-paper ember on the tip, two cut-paper smoke curls rising.
   */
  function incense(drama) {
    const left = Math.max(0, 100 - drama);
    const hot = (drama >= 70 ? ' hot' : '') + (drama >= 80 ? ' danger' : '');
    const curl = (cls, d) => '<svg class="curl ' + cls + '" viewBox="0 0 20 30" aria-hidden="true"><path d="' + d + '"/></svg>';
    return '<div class="stick-gauge' + hot + '" role="img" aria-label="' + drama + '%">' +
      '<span class="holder"></span>' +
      '<span class="ash-tray" style="left:' + left + '%"></span>' +
      '<span class="stick" style="width:' + left + '%"><span class="tip"' + (left > 0 ? '' : ' hidden') + '></span></span>' +
      '<span class="smoke" style="left:' + left + '%"' + (left > 0 ? '' : ' hidden') + '>' +
        curl('c1', 'M9 30 C3 24 15 20 9 14 C4 9 12 5 10 0 L13 1 C14 6 7 9 12 14 C18 20 6 24 12 30 Z') +
        curl('c2', 'M10 30 C16 25 5 21 11 15 C15 11 8 7 11 2 L14 3 C11 8 18 11 14 16 C8 21 19 25 13 30 Z') + '</span>' +
      '</div>';
  }

  // ---------- intro comic panels (viewBox 0 0 160 100) ----------
  const u = (id, x, y, w, h, extra) => '<use href="#' + id + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + (extra || '') + '/>';
  const COMIC = [
    // 1: laid off — white envelope, office box, ฿300
    () => '<rect width="160" height="100" fill="#9DB8B5"/><rect y="70" width="160" height="30" fill="#8A6A48"/>' +
      '<g filter="url(#paper-cutout-sm)">' +
      '<path d="M18 46 L70 46 L74 82 L14 82 Z" fill="#C9B88F"/><path d="M14 46 L30 36 L58 36 L74 46 Z" fill="#E9DEC2"/><path d="M24 58 H62" stroke="#8A6E4B" stroke-width="2"/>' +
      '<g transform="rotate(-8 100 40)"><rect x="80" y="24" width="44" height="30" fill="#FBF7EE"/><path d="M80 24 L102 42 L124 24" stroke="#C9B88F" stroke-width="1.6" fill="none"/><rect x="108" y="44" width="12" height="7" fill="#8B2626"/></g>' +
      '<g transform="rotate(6 128 76)"><rect x="110" y="66" width="38" height="20" fill="#9CC5A6"/><text x="129" y="80" font-size="10" text-anchor="middle" fill="#231A14" font-family="Mitr,sans-serif">฿300</text></g>' +
      '</g>' + u('ico-coin', 86, 70, 14, 14) + u('ico-coin', 96, 76, 12, 12) +
      '<path d="M30 20 L36 8 M40 22 L50 12" stroke="#231A14" stroke-width="2" stroke-linecap="round"/>',
    // 2: red cloth under the overpass, RO water, cards
    () => '<rect width="160" height="100" fill="#3E4A5C"/><rect width="160" height="18" fill="#9A958D"/><rect y="16" width="160" height="5" fill="#7E7972"/>' +
      '<rect x="8" y="21" width="16" height="60" fill="#A9A49B"/><rect x="136" y="21" width="16" height="60" fill="#A9A49B"/><rect y="80" width="160" height="20" fill="#5E5A54"/>' +
      '<g filter="url(#paper-cutout-sm)"><path d="M34 58 L126 58 L134 86 L26 86 Z" fill="#8B2626"/><path d="M34 58 L126 58 L127 62 L33 62 Z" fill="#6E1D1D"/>' +
      '<path d="M40 86 L36 96 M120 86 L124 96" stroke="#5A4A3C" stroke-width="3"/></g>' +
      u('ico-ro_water', 38, 36, 20, 24) + u('card-back', 66, 40, 12, 18, ' transform="rotate(-8 72 49)"') + u('card-good', 80, 40, 12, 18) + u('card-bad', 94, 40, 12, 18, ' transform="rotate(8 100 49)"') +
      '<g transform="rotate(-4 120 36)"><rect x="110" y="28" width="22" height="16" fill="#F4ECD8"/><rect x="110" y="28" width="22" height="5" fill="#8B2626"/></g>',
    // 3: money / merit / the exposure incense burning
    () => '<rect width="160" height="100" fill="#E9DEC2"/>' +
      '<g filter="url(#paper-cutout-sm)"><circle cx="34" cy="34" r="20" fill="#F4ECD8"/><circle cx="126" cy="34" r="20" fill="#F4ECD8"/></g>' +
      u('ico-coin', 20, 20, 28, 28) + u('ico-lotus', 112, 20, 28, 28) +
      '<text x="80" y="40" font-size="13" text-anchor="middle" fill="#8A6424" font-family="Mitr,sans-serif">vs</text>' +
      '<rect x="18" y="74" width="10" height="8" fill="#8B2626"/><rect x="28" y="76.5" width="74" height="3.5" fill="#8B5E3C"/>' +
      '<path d="M100 74 L106 73 L110 78 L106 83 L100 82 Z" fill="#B3261E"/><path d="M103 76 L107 77 L106 80 L103 80 Z" fill="#E8862E"/>' +
      '<path d="M104 72 C98 64 110 58 104 50 C100 44 108 40 106 34 L109 35 C110 41 103 44 107 50 C113 58 101 64 107 72 Z" fill="#E5DEC9" stroke="#7E7666" stroke-width=".8" class="comic-smoke"/>' +
      '<g fill="#9A958D"><rect x="114" y="84" width="4" height="2"/><rect x="122" y="85" width="6" height="2"/><rect x="132" y="84" width="3" height="2"/></g>' +
      '<text x="140" y="80" font-size="11" text-anchor="middle" fill="#8B2626" font-family="Mitr,sans-serif">100%</text>',
    // 4: first customer's shadow walks up to the 99.- sign
    () => '<rect width="160" height="100" fill="#3E4A5C"/><path d="' + blob(124, 22, 8, 8, 10, 4, 0.08) + '" fill="#E9DEC2"/><rect y="78" width="160" height="22" fill="#5E5A54"/>' +
      '<path d="M86 100 L118 30 L150 100 Z" fill="#F2D16B" opacity=".14"/>' +
      '<g filter="url(#paper-cutout-sm)"><path d="M14 70 L74 70 L80 92 L8 92 Z" fill="#8B2626"/>' +
      '<g transform="rotate(-5 30 44)"><rect x="18" y="30" width="26" height="30" fill="#F4ECD8"/><rect x="18" y="30" width="26" height="8" fill="#8B2626"/>' +
      '<text x="31" y="36.5" font-size="5.5" text-anchor="middle" fill="#F4ECD8" font-family="Mitr,sans-serif">ดูดวง</text><text x="31" y="52" font-size="9" text-anchor="middle" fill="#231A14" font-family="Mitr,sans-serif">99.-</text></g></g>' +
      '<g class="comic-walker" fill="#231A14" opacity=".88"><circle cx="118" cy="40" r="8"/><path d="M106 50 L130 50 L134 80 L102 80 Z"/><path d="M106 80 L112 80 L110 96 L102 96 Z M124 80 L130 80 L136 96 L128 96 Z"/></g>'
  ];

  // ---------- public renderer ----------
  function createUI(app, eng, data) {
    const $ = (sel) => app.querySelector(sel);
    const tagList = $('#tags'), buffTag = $('#buff-tag'), eventTag = $('#event-tag');
    const hud = $('#hud'), backdrop = $('#backdrop'), pwrap = $('#puppet-wrap'), bubble = $('#bubble'), toast = $('#toast'), table = $('#table'), overlay = $('#overlay');
    const ui = { lang: 'th', muted: false, help: false, backTier: 0, visitKey: null, local: {}, lastFlip: -1 };

    const layer = (id) => { let n = app.querySelector('#' + id); if (!n) { n = document.createElement('div'); n.id = id; n.hidden = true; app.appendChild(n); } return n; };
    const comicEl = layer('comic'), coachEl = layer('coach'), updateEl = layer('update'), cardEl = layer('card-modal'), donateEl = layer('donate-modal'), eventEl = layer('event-modal');
    const codexEl = layer('codex-modal'), mirrorEl = layer('mirror-modal');
    ui.codexOpen = false; ui.codexTab = 'clients';
    ui.mirrorOpen = false; ui.mirrorTab = 'hat'; ui.mirrorLast = null;
    ui.donate = false;
    ui.eventModal = false;
    ui.whatsNew = false;
    ui.comic = 0; // 0 = closed, 1..4 = panels revealed
    // Paper grain: bake one 128px tile once instead of a live full-screen SVG turbulence filter.
    try {
      const grainEl = app.querySelector('.grain') || document.querySelector('.grain');
      if (grainEl && document.createElement('canvas').getContext) {
        const cv = document.createElement('canvas');
        cv.width = cv.height = 128;
        const g = cv.getContext('2d');
        const img = g.createImageData(128, 128);
        for (let i = 0; i < img.data.length; i += 4) {
          img.data[i] = 36 + Math.floor(Math.random() * 14); img.data[i + 1] = 26 + Math.floor(Math.random() * 10); img.data[i + 2] = 20;
          img.data[i + 3] = Math.floor(Math.random() * 46);
        }
        g.putImageData(img, 0, 0);
        grainEl.style.backgroundImage = 'url(' + cv.toDataURL('image/png') + ')';
      }
    } catch (e) { /* no canvas: plain paper */ }
        const t = (k) => (data.ui[ui.lang][k] !== undefined ? data.ui[ui.lang][k] : k);
    const L = (o) => (o ? o[ui.lang] || o.th : '');
    ui.t = t; ui.L = L;

    function renderHUD(s) {
      const tierName = s ? L(eng.tiers[s.tier - 1].name) : '';
      const btns = '<div class="hud-btns"><button class="hud-btn" data-act="lang">' + (ui.lang === 'th' ? 'EN' : 'TH') + '</button>' +
        '<button class="hud-btn" data-act="sound" aria-label="' + t('sound') + '">' + use(ui.muted ? 'ico-sound-off' : 'ico-sound-on') + '</button>' +
        '<button class="hud-btn" data-act="help" aria-label="' + t('help') + '">' + use('ico-help') + '</button></div>';
      const buffs = [];
      if (s && s.buff.repDouble) buffs.push(t('blessed'));
      if (s && s.buff.lookout) buffs.push(t('lookoutBadge'));
      if (s && s.buff.extraCustomer) buffs.push(t('adsBadge'));
      buffTag.hidden = !buffs.length;
      buffTag.textContent = buffs.join(' · ');
      const ev = s ? eng.eventData(s) : null;
      eventTag.hidden = !ev;
      eventTag.innerHTML = ev ? use(ev.icon, 'ev-ico') + '<span class="ev-nm">' + esc(L(ev.name)) + '</span><span class="ev-pill">' + esc(t('eventTapHint')) + '</span>' : '';
      if (ev) eventTag.setAttribute('aria-label', L(ev.name) + ' — ' + t('eventTapHint'));
      const mode = s ? 'game' : 'title';
      if (hud.dataset.mode === mode && hud.dataset.lang === ui.lang && hud.firstChild) { updateHUD(s); return; }
      hud.dataset.mode = mode;
      hud.dataset.lang = ui.lang;
      hud.innerHTML = '<div class="hud-wrap"><span class="pin l"></span><span class="pin r"></span><div class="hud-sign">' +
        (s ? '<div class="hud-day"><small>' + t('day') + '</small><b>' + s.day + '</b><small>' + (s.endless ? t('endlessBadge') : '/ ' + data.config.maxDays) + '</small></div>' +
          '<div class="hud-stats"><span class="money">' + t('money') + ' ' + fmt(s.money) + '</span><span class="rep">' + t('rep') + ' ' + s.rep + '</span></div>' +
          btns +
          '<div class="incense" title="' + esc(tierName) + '"><span>' + t('drama') + '</span>' + incense(s.drama) + '<span class="pct' + (s.drama >= 70 ? ' hot' : '') + '">' + s.drama + '%</span></div>'
          : '<div class="hud-day"><b class="hud-title">' + t('title') + '</b></div><div></div>' + btns) +
        '</div></div>';
    }

    /** Patch the live HUD in place so the incense width/smoke transitions actually play. */
    function updateHUD(s) {
      const snd = hud.querySelector('[data-act=sound] use');
      if (snd) snd.setAttribute('href', '#' + (ui.muted ? 'ico-sound-off' : 'ico-sound-on'));
      if (!s) return;
      const q = (sel) => hud.querySelector(sel);
      const set = (sel, txt) => { const n = q(sel); if (n && n.textContent !== String(txt)) n.textContent = txt; };
      set('.hud-day b', s.day);
      set('.hud-day small:last-child', s.endless ? t('endlessBadge') : '/ ' + data.config.maxDays);
      set('.hud-stats .money', t('money') + ' ' + fmt(s.money));
      set('.hud-stats .rep', t('rep') + ' ' + s.rep);
      const inc = q('.incense');
      if (inc) inc.title = L(eng.tiers[s.tier - 1].name);
      const pct = q('.incense .pct');
      if (pct) { pct.textContent = s.drama + '%'; pct.classList.toggle('hot', s.drama >= 70); }
      const g = q('.stick-gauge');
      if (!g) return;
      const left = Math.max(0, 100 - s.drama);
      g.classList.toggle('hot', s.drama >= 70);
      g.classList.toggle('danger', s.drama >= 80);
      g.setAttribute('aria-label', s.drama + '%');
      const stick = g.querySelector('.stick'), tip = g.querySelector('.tip'), ash = g.querySelector('.ash-tray'), smoke = g.querySelector('.smoke');
      if (stick) stick.style.width = left + '%';
      if (tip) tip.hidden = left <= 0;
      if (ash) ash.style.left = left + '%';
      if (smoke) { smoke.style.left = left + '%'; smoke.hidden = left <= 0; }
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

    // Found-trait tags live in a list under the speech bubble, never on the puppet's face.
    function clueChip(clue, withDesc, pop) {
      const tag = data.tags[clue.tag];
      return '<div class="tagchip' + (pop ? ' pop' : '') + (withDesc ? '' : ' mini') + '"><b>[' + esc(L(tag)) + ']</b><small>' + esc(L(clue.desc)) + '</small></div>';
    }

    /** Draw/refresh the customer puppet. Returns true if a new customer entered. */
    function renderPuppet(s) {
      const showing = s.visit && ['consult', 'pitch', 'upsell', 'outcome', 'bribe'].indexOf(s.phase) !== -1;
      if (!showing) { pwrap.innerHTML = ''; tagList.innerHTML = ''; ui.visitKey = null; return false; }
      const cust = eng.current(s);
      const av = eng.visitStage(s).avatar || cust.avatar;
      const key = s.day + ':' + s.queueIndex + ':' + cust.id + ':' + (s.visit.stage || 1);
      const expr = puppetExpression(s);
      if (ui.visitKey !== key) {
        ui.visitKey = key;
        ui.local = {};
        ui.lastFlip = -1;
        pwrap.innerHTML = '<div class="puppet enter' + (cust.avatar.ghost ? ' ghost' : '') + '" data-expr="' + expr + '">' + puppetSVG(cust, expr, null, av) + '</div>';
        renderClues(s);
        return true;
      }
      const p = pwrap.querySelector('.puppet');
      if (p && p.dataset.expr !== expr) {
        p.dataset.expr = expr;
        p.querySelector('.face-wrap').innerHTML = face(expr, Object.assign({ acc: [] }, av));
        react(expr === 'suspicious' && s.phase === 'outcome' ? 'nope' : 'react');
      }
      renderClues(s);
      return false;
    }

    /** Small one-shot body animation on the puppet. */
    function react(kind) {
      const p = pwrap.querySelector('.puppet');
      if (!p) return;
      p.classList.remove('enter', 'react', 'nope');
      void p.offsetWidth;
      p.classList.add(kind);
    }

    function renderClues(s) {
      const p = pwrap.querySelector('.puppet');
      if (!p) return;
      p.querySelectorAll('.clue, .pinned').forEach((n) => n.remove());
      let html = '', tags = '';
      eng.visitClues(s).forEach((c) => {
        const found = s.visit.cluesFound.indexOf(c.id) !== -1;
        if (found) {
          tags += clueChip(c, ui.local.fresh === c.id, ui.local.fresh === c.id);
        } else {
          html += '<button class="clue" data-act="clue" data-id="' + c.id + '" style="left:' + c.x + '%;top:' + c.y + '%" aria-label="' + t('tapClues') + '"></button>';
        }
      });
      p.insertAdjacentHTML('beforeend', html);
      tagList.innerHTML = tags;
    }

    function say(who, text, extraHtml) {
      if (!text) { bubble.hidden = true; ui.lastSay = null; return; }
      const sig = who + '|' + text + '|' + (extraHtml || '');
      if (ui.lastSay === sig && !bubble.hidden) return;
      ui.lastSay = sig;
      bubble.hidden = false;
      bubble.className = 'bubble';
      void bubble.offsetWidth;
      bubble.className = 'bubble say';
      bubble.innerHTML = '<div class="inner">' + (who ? '<span class="who">' + esc(who) + '</span>' : '') + esc(text) + (extraHtml || '') + '</div><span class="tail"></span>';
    }

    function renderBubble(s) {
      if (!s.visit || ['consult', 'pitch', 'upsell', 'outcome', 'bribe'].indexOf(s.phase) === -1) { say(null, null); return; }
      const cust = eng.current(s);
      const name = L(cust.name);
      if (s.phase === 'consult') {
        return say(name, L(eng.visitIntro(s)));
      }
      // Right after a reading (and while the drawer is still empty) the customer
      // answers in their own words; once a price is on the tray, their mood shows.
      const ph = s.phase === 'bribe' ? s.bribeReturn : s.phase;
      const own = s.visit.reading && eng.visitStage(s).reactLines[s.visit.reading];
      if (own && (ph === 'pitch' || (ph === 'upsell' && !(ui.local.item && ui.local.mult)))) return say(name, L(own));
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

    // ---------- effects ----------
    function confettiAt(el) {
      if (!el) return;
      const r = el.getBoundingClientRect(), a = app.getBoundingClientRect();
      const box = document.createElement('div');
      box.className = 'confetti';
      box.style.left = (r.left + r.width / 2 - a.left) + 'px';
      box.style.top = (r.top + r.height / 2 - a.top) + 'px';
      const colors = ['#F4ECD8', '#C99A3B', '#8B2626', '#4A6B5D'];
      let h = '';
      for (let i = 0; i < 9; i++) {
        const ang = (i / 9) * Math.PI * 2 + Math.random() * 0.5;
        const dist = 26 + Math.random() * 22;
        h += '<i style="--dx:' + (Math.cos(ang) * dist).toFixed(0) + 'px;--dy:' + (Math.sin(ang) * dist).toFixed(0) + 'px;--r:' + Math.round(Math.random() * 360) + 'deg;background:' + colors[i % 4] + '"></i>';
      }
      box.innerHTML = h;
      app.appendChild(box);
      setTimeout(() => box.remove(), 800);
    }

    function bumpHud(kind) {
      const w = hud.querySelector('.hud-wrap');
      if (!w) return;
      w.classList.remove('bump', 'alarm');
      void w.offsetWidth;
      w.classList.add(kind);
    }
    ui.fx = { confettiAt, bumpHud, react };

    // ---------- table ----------
    function fortuneLine(s) {
      const v = s.visit;
      const tool = s.equippedTool;
      if (v.flipped.every(Boolean)) {
        const key = tool && data.ui[ui.lang]['fortuneSays_' + tool] ? 'fortuneSays_' + tool : 'fortuneSays';
        return t(key).replace('{f}', t('fortune_' + v.fortune));
      }
      if (tool === 'siamsee') return t('siamseeHint');
      if (tool === 'palmistry') return t('palmHint');
      if (tool === 'candleBowl') return t('candleHint');
      if (tool === 'zodiacWheel') return t('zodiacHint');
      return t('flipHint');
    }
    function fortuneHint(s) {
      const v = s.visit;
      const all = v.flipped.every(Boolean);
      return '<b>' + esc(fortuneLine(s)) + '</b>' + (all ? '<small class="ftip ' + v.fortune + '">' + esc(t('fortuneTip_' + v.fortune)) + '</small>' : '');
    }
    /** Little paper ribbon on the reading the cards favour (shown once all cards are up). */
    function ribbonFor(s, type) {
      const v = s.visit;
      if (!v.flipped.every(Boolean)) return '';
      const k = v.fortune === 'good' && type === 'truth' ? 'ribbon_good_truth' : v.fortune === 'bad' && type === 'scare' ? 'ribbon_bad_scare' : null;
      return k ? '<span class="ribbon">' + esc(t(k)) + '</span>' : '';
    }

    function zodiacPromptHtml(s) {
      const v = s.visit;
      if (!v.zodiacBuff) {
        return '<button type="button" class="btn gold zodiac-spin-btn" data-act="spinzodiac">' +
          use('ico-zodiac-wheel', 'zodiac-ico') + '<span>' + esc(t('zodiacSpinBtn')) + '</span></button>';
      }
      const zMap = data.zodiacBuffs || {};
      const zb = zMap[v.zodiacBuff] || { icon: 'ico-zodiac-' + v.zodiacBuff, name: { th: v.zodiacBuff, en: v.zodiacBuff }, effectLine: { th: '', en: '' } };
      return '<div class="zodiac-badge ' + esc(v.zodiacBuff) + (ui.local.spun ? ' spinning' : '') + '">' +
        use(zb.icon || ('ico-zodiac-' + v.zodiacBuff), 'zodiac-ico') +
        '<span class="zodiac-txt"><b>' + esc(L(zb.name)) + '</b><small>' + esc(L(zb.effectLine)) + '</small></span></div>';
    }

    function candleHintHtml(s) {
      return fortuneHint(s) + '<span class="candle-pill">' + use('ico-candle-bowl', 'candle-ico') + '<span>' + esc(t('candlePromptBadge')) + '</span></span>';
    }

    function tableConsult(s) {
      const v = s.visit;
      const tool = s.equippedTool || 'cards';
      const all = v.flipped.every(Boolean);
      const rahuLock = v.zodiacBuff === 'rahu';
      const rb = (type, sub) => {
        const locked = rahuLock && type === 'truth';
        return '<button class="btn' + (locked ? ' locked-btn' : '') + '" data-act="read" data-type="' + type + '"' + (locked ? ' disabled' : '') + '>' +
          (locked ? use('ico-lock-mini', 'lock-ico') : '') + t(type) +
          '<small>' + (locked ? esc(t('rahuLockTruth')) : t(sub)) + '</small>' + (locked ? '' : ribbonFor(s, type)) + '</button>';
      };

      if (tool === 'siamsee') {
        const stick = v.siamseeStick;
        const reshakes = v.siamseeReshakes || 0;
        const spilled = !!v.siamseeSpilled;
        const key = 'consult:siamsee:' + ui.visitKey + ':' + (stick ? stick.num + ':' + stick.fortune : '0') + ':' + reshakes + ':' + (spilled ? '1' : '0') + ':' + (ui.local.shook || 0);
        if (table.dataset.key === key) return;
        table.dataset.key = key;
        const hint = fortuneHint(s);
        let mid = '';
        if (!stick) {
          mid = '<div class="cards siamsee-row"><button type="button" class="btn gold ritual-open-btn" data-act="openritual">' +
            use('siamsee-cup', 'siamsee-svg') + '<span>' + esc(t('ritualStartSiamsee')) + '</span></button></div>';
        } else {
          const canReshake = reshakes < 2;
          const oneShot = (reshakes === 0 && !spilled)
            ? '<span class="stick-bonus">' + esc(t('siamseeOneShot')) + '</span>'
            : (spilled && reshakes === 0 ? '<span class="stick-spill-note">' + esc(t('siamseeSpill')) + '</span>' : '');
          mid = '<div class="cards siamsee-row done"><div class="stick-single ' + stick.fortune + (spilled ? ' spilled' : '') + (ui.local.shook ? ' shaking' : '') + '">' +
            use(spilled && reshakes === 0 ? 'art-siamsee-spill' : 'art-siamsee-single', 'stick-single-svg') +
            '<div class="stick-single-info"><b>' + esc(t('siamseeStickNum').replace('{n}', stick.num)) + ' · ' + esc(t('fortune_' + stick.fortune)) + '</b>' + oneShot + '</div></div>' +
            (canReshake ? '<button type="button" class="btn reshake-btn" data-act="openritual">' + esc(t('ritualAgainBtn')) + '</button>' : '') + '</div>';
        }
        table.innerHTML = '<div id="fortune-prompt" class="hint' + (all ? ' ready' : '') + '" data-h="' + esc(hint) + '">' + hint + '</div>' + mid +
          '<div class="readings">' + rb('truth', 'truthSub') + rb('flatter', 'flatterSub') + rb('scare', 'scareSub') + '</div>';
        return;
      }

      if (tool === 'palmistry') {
        const picked = Array.isArray(v.palmPicked) ? v.palmPicked : [];
        const key = 'consult:palmistry:' + ui.visitKey + ':' + picked.join(',') + ':' + (v.palmSpyChecked ? (v.palmSpyDetected ? 'S' : 'C') : '0') + ':' + (v.palmBudgetTier || '') + ':' + (all ? '1' : '0');
        if (table.dataset.key === key) return;
        table.dataset.key = key;
        const prompt = all ? fortuneHint(s) : '<b>' + esc(t('palmPickHint').replace('{n}', picked.length)) + '</b>';
        const badges = [];
        if (picked.indexOf('fate') !== -1) badges.push(t('palmPinFate') + ': ' + t('fortune_' + v.fortune));
        if (picked.indexOf('heart') !== -1) badges.push(v.palmSpyChecked ? (v.palmSpyDetected ? t('palmSpyYes') : t('palmSpyNo')) : t('palmPinHeart'));
        if (picked.indexOf('wealth') !== -1) badges.push(t('palmBudgetBadge').replace('{tier}', v.palmBudgetTier || '2x') + (v.palmWealth ? ' +10%' : ''));
        const summaryHtml = badges.length
          ? '<div class="ritual-summary-pills">' + badges.map((x) => '<span class="ritual-pill">' + esc(x) + '</span>').join('') + '</div>'
          : '';
        const canMore = picked.length < 2;
        const mid = '<div class="cards palm-summary-row">' + summaryHtml +
          (canMore ? '<button type="button" class="btn gold ritual-open-btn" data-act="openritual">' + use('ico-palm-mini', 'siamsee-svg') + '<span>' + esc(picked.length ? t('ritualPalmMore').replace('{n}', picked.length) : t('ritualStartPalm')) + '</span></button>' : '') +
          '</div>';
        table.innerHTML = '<div id="fortune-prompt" class="hint' + (all ? ' ready' : '') + '" data-h="' + esc(prompt) + '">' + prompt + '</div>' + mid +
          '<div class="readings">' + rb('truth', 'truthSub') + rb('flatter', 'flatterSub') + rb('scare', 'scareSub') + '</div>';
        return;
      }

      if (tool === 'candleBowl') {
        const drops = v.candleDrops || 0;
        const ruined = !!v.candleRuined;
        const key = 'consult:candleBowl:' + ui.visitKey + ':' + drops + ':' + (ruined ? '1' : '0') + ':' + (ui.local.dripped || 0);
        if (table.dataset.key === key) return;
        table.dataset.key = key;
        const hint = fortuneHint(s);
        const canDrip = !ruined && drops < 3;
        const tipPct = drops === 1 ? 20 : (drops === 2 ? 40 : (drops >= 3 ? 65 : 0));
        const closePct = drops === 1 ? 5 : (drops === 2 ? 10 : (drops >= 3 ? 16 : 0));
        const statusTxt = ruined
          ? t('candleRuinedStatus')
          : (drops > 0 ? t('candleStatus').replace('{n}', drops).replace('{tip}', tipPct).replace('{close}', closePct) : t('candleReadyStatus'));
        const mid = drops === 0 && !ruined
          ? '<div class="cards candle-row"><button type="button" class="btn gold ritual-open-btn" data-act="openritual">' +
            use('ico-candle-bowl', 'siamsee-svg') + '<span>' + esc(t('ritualStartCandle')) + '</span></button></div>'
          : '<div class="cards candle-row' + (ruined ? ' ruined' : '') + '">' +
            '<div class="candle-bowl-card">' + use(ruined ? 'art-candle-splash' : 'ico-candle-bowl', 'candle-bowl-svg') +
            '<div class="candle-bowl-info"><b>' + esc(drops + '/3') + '</b><small>' + esc(statusTxt) + '</small></div></div>' +
            (canDrip ? '<button type="button" class="btn gold candle-drip-btn" data-act="openritual">' + esc(t('ritualCandleMore')) + '</button>' : '') + '</div>';
        table.innerHTML = '<div id="fortune-prompt" class="hint' + (all ? ' ready' : '') + '" data-h="' + esc(hint) + '">' + hint + '</div>' + mid +
          '<div class="readings">' + rb('truth', 'truthSub') + rb('flatter', 'flatterSub') + rb('scare', 'scareSub') + '</div>';
        return;
      }

      if (tool === 'zodiacWheel') {
        const zbId = v.zodiacBuff || '';
        const respins = v.zodiacRespins || 0;
        const key = 'consult:zodiacWheel:' + ui.visitKey + ':' + zbId + ':' + respins + ':' + (ui.local.spun || 0);
        if (table.dataset.key === key) return;
        table.dataset.key = key;
        const hint = fortuneHint(s);
        let mid = '';
        if (!zbId) {
          mid = '<div class="cards zodiac-row"><button type="button" class="btn gold ritual-open-btn" data-act="openritual">' +
            use('ico-zodiac-wheel', 'siamsee-svg') + '<span>' + esc(t('ritualStartZodiac')) + '</span></button></div>';
        } else {
          const zMap = data.zodiacBuffs || {};
          const zb = zMap[zbId] || { icon: 'ico-zodiac-' + zbId, name: { th: zbId, en: zbId }, effectLine: { th: '', en: '' } };
          const canRespin = respins < 1;
          mid = '<div class="cards zodiac-row done"><div class="zodiac-badge ' + esc(zbId) + (ui.local.spun ? ' spinning' : '') + '">' +
            use(zb.icon || ('ico-zodiac-' + zbId), 'zodiac-ico') +
            '<span class="zodiac-txt"><b>' + esc(L(zb.name)) + '</b><small>' + esc(L(zb.effectLine)) + '</small></span></div>' +
            (canRespin ? '<button type="button" class="btn zodiac-respin-btn" data-act="openritual">' + esc(t('zodiacRespinStartBtn')) + '</button>' : '') + '</div>';
        }
        table.innerHTML = '<div id="fortune-prompt" class="hint' + (all ? ' ready' : '') + '" data-h="' + esc(hint) + '">' + hint + '</div>' + mid +
          '<div class="readings">' + rb('truth', 'truthSub') + rb('flatter', 'flatterSub') + rb('scare', 'scareSub') + '</div>';
        return;
      }

      const key = 'consult:cards:' + ui.visitKey;
      const promptHtml = fortuneHint(s);
      if (table.dataset.key === key) {
        table.querySelectorAll('.card').forEach((c, i) => {
          if (v.flipped[i] && !c.classList.contains('flipped')) c.classList.add('flipped', 'just');
        });
        const hint = table.querySelector('#fortune-prompt');
        if (hint && hint.dataset.h !== promptHtml) {
          hint.dataset.h = promptHtml; hint.innerHTML = promptHtml; hint.classList.toggle('ready', all);
          table.querySelectorAll('[data-act=read]').forEach((b) => {
            if (!b.querySelector('.ribbon')) b.insertAdjacentHTML('beforeend', ribbonFor(s, b.dataset.type));
          });
        }
        return;
      }
      table.dataset.key = key;
      let cards = '';
      v.cards.forEach((f, i) => {
        cards += '<button class="card' + (v.flipped[i] ? ' flipped' : '') + '" data-act="flip" data-i="' + i + '" aria-label="card ' + (i + 1) + '"><span class="lift"><span class="flip">' +
          '<span class="face back">' + use('card-back') + '</span>' +
          '<span class="face front">' + use('card-' + f) + '<span class="cap">' + t('fortune_' + f) + '</span></span></span></span></button>';
      });
      table.innerHTML = '<div id="fortune-prompt" class="hint' + (all ? ' ready' : '') + '" data-h="' + esc(promptHtml) + '">' + promptHtml + '</div><div class="cards">' + cards + '</div>' +
        '<div class="readings">' + rb('truth', 'truthSub') + rb('flatter', 'flatterSub') + rb('scare', 'scareSub') + '</div>';
    }

    /** The oracle's own words for the reading just given, in Thai-style quote marks. */
    function oracleSays(s) {
      const line = eng.visitStage(s).oracleLines[s.visit.reading];
      return line ? '“' + L(line) + '”' : t('pitchAsk');
    }

    function tablePitch(s) {
      const v = s.visit;
      const ketuLock = v.zodiacBuff === 'ketu';
      const key = 'pitch:' + ui.visitKey + (ketuLock ? ':ketu' : '');
      if (table.dataset.key === key) return;
      table.dataset.key = key;
      const canSell = !ketuLock && eng.sellable(s).length > 0;
      table.innerHTML = '<div class="pitch">' +
        '<div class="slip-wrap"><div class="slip mini oracle">' + deltaChips(v.deltas, true) + '<p class="said">' + esc(oracleSays(s)) + '</p></div></div>' +
        '<div class="pitch-row">' +
        '<button class="btn gold' + (ketuLock ? ' locked-btn' : '') + '" data-act="pitch"' + (canSell ? '' : ' disabled') + '>' + use(ketuLock ? 'ico-lock-mini' : 'ico-bell', 'ico') + t('pitchSell') + '<small>' + esc(ketuLock ? t('ketuLockSell') : t(canSell ? 'pitchSellSub' : 'pitchNoStock')) + '</small></button>' +
        '<button class="btn wood" data-act="endvisit">' + t('endQueue') + '<small>' + t('endQueueSub') + '</small></button>' +
        '</div></div>';
    }

    function tableUpsell(s) {
      const items = data.items.filter((it) => it.minTier <= s.tier);
      const inStock = items.filter((it) => (s.stock[it.id] || 0) > 0);
      const loc = ui.local;
      if (loc.item && !(s.stock[loc.item] > 0)) loc.item = null;
      const fresh = table.dataset.key !== 'upsell';
      table.dataset.key = 'upsell';
      let drawer = '';
      inStock.forEach((it) => {
        drawer += '<button class="charm' + (loc.item === it.id ? ' sel' : '') + (it.limited ? ' limited' : '') + '" data-act="pick" data-id="' + it.id + '">' + use('ico-' + it.id) + '<span class="nm">' + esc(L(it.name)) + '</span>' + (it.limited ? '<span class="ltd-tag">' + esc(t('limitedBadge')) + '</span>' : '') + '<span class="qty">' + s.stock[it.id] + '</span></button>';
      });
      let mood = '';
      if (loc.item && loc.mult) {
        const c = eng.chanceFor(s, loc.item, loc.mult);
        const price = eng.items[loc.item].basePrice * loc.mult;
        const risk = eng.saleDramaRisk(s, loc.item, loc.mult);
        const danger = s.drama + risk >= 100;
        mood = '<b>' + t('money') + ' ' + fmt(price) + '</b>' + t(c >= 70 ? 'moodHigh' : c >= 40 ? 'moodMid' : 'moodLow') +
          '<span class="risk' + (danger ? ' danger' : '') + '">' + esc(t(danger ? 'riskDanger' : 'riskLine').replace('{risk}', risk)) + '</span>';
      } else {
        mood = t('pickItem');
      }
      const spyClue = eng.visitClues(s).find((c) => c.tag === 'spy');
      if (spyClue && s.visit.cluesFound.indexOf(spyClue.id) !== -1) mood += '<span class="risk danger spy">' + esc(t('spyWarn')) + '</span>';
      const priceBtn = (m, k) => {
        const p = loc.item ? fmt(eng.items[loc.item].basePrice * m) : '—';
        return '<button class="btn' + (loc.mult === m ? ' sel' : '') + '" data-act="price" data-m="' + m + '"' + (loc.item ? '' : ' disabled') + '>' + t(k) + '<small>' + m + 'x · ' + p + '</small></button>';
      };
      const scroll = !fresh && table.querySelector('.drawer') ? table.querySelector('.drawer').scrollLeft : 0;
      table.innerHTML = '<div class="upsell">' +
        (inStock.length ? '<div class="drawer' + (fresh ? ' opening' : '') + (inStock.length > 6 ? ' scrollable' : '') + '"' + (inStock.length > 6 ? ' aria-label="' + esc(t('drawerSwipe')) + '"' : '') + '>' + drawer + '</div>' : '<div class="empty-drawer">' + t('noStock') + '</div>') +
        '<div class="tray-row"><div class="tray">' + (loc.item ? '<span class="on-tray' + (loc.dropped === loc.item ? ' still' : '') + '">' + use('ico-' + loc.item) + '</span>' : '') + use('phan', 'phan') + '</div><div class="mood' + (mood.indexOf('class="risk') !== -1 ? ' has-risk' : '') + '">' + mood + '</div></div>' +
        '<div class="prices">' + priceBtn(1, 'price1') + priceBtn(2, 'price2') + priceBtn(4, 'price4') + '</div>' +
        '<div class="deal-row"><button class="btn gold bell-btn" data-act="deal"' + (loc.item && loc.mult ? '' : ' disabled') + '>' + use('ico-bell', 'ico') + t('ringBell') + '</button>' +
        '<button class="btn wood" data-act="letgo">' + t('letGo') + '</button></div>' +
        '</div>';
      loc.dropped = loc.item;
      const d = table.querySelector('.drawer');
      if (d) d.scrollLeft = scroll;
    }

    function deltaChips(d, keepEmpty) {
      const chip = (label, val, money, badWhenUp) => {
        if (!val) return keepEmpty && money ? '<span>' + label + ' 0</span>' : '';
        const good = badWhenUp ? val < 0 : val > 0;
        return '<span class="' + (good ? 'up' : 'down') + '">' + label + ' ' + (val > 0 ? '+' : '') + (money ? fmt(val) : val) + '</span>';
      };
      return '<div class="deltas">' + chip(t('money'), d.money, true) + chip(t('rep'), d.rep) + chip(t('drama'), d.drama, false, true) + '</div>';
    }

    function tableOutcome(s) {
      const v = s.visit;
      const key = 'outcome:' + ui.visitKey;
      if (table.dataset.key === key) return;
      table.dataset.key = key;
      let title, cls = '';
      if (v.outcome === 'scam') { title = t('sold'); cls = 'good'; }
      else if (v.outcome === 'fail') { title = t('refused'); cls = 'bad'; }
      else if (v.outcome === 'released') { title = t('released'); }
      else { title = t('paid'); cls = 'good'; }
      const last = s.queueIndex >= s.queue.length - 1;
      let tray = use('phan', 'phan');
      if (v.sale && v.sale.accepted) {
        tray += '<span class="on-tray still">' + use('ico-' + v.sale.itemId) + '</span>';
      }
      if (v.deltas.money > 0) {
        for (let i = 0; i < 5; i++) tray += '<span class="coin-drop" style="left:' + (22 + i * 13) + '%;animation-delay:' + (0.05 + i * 0.09) + 's">' + use('ico-coin') + '</span>';
      }
      table.innerHTML = '<div class="outcome"><div class="slip-wrap"><div class="slip ' + cls + '"><h3>' + title + '</h3>' + deltaChips(v.deltas) + '</div></div>' +
        '<div class="tray small">' + tray + '</div>' +
        '<button class="btn wood" data-act="next">' + t(last ? 'lastOne' : 'next') + '</button></div>';
    }

    function tableIdle() {
      if (table.dataset.key === 'idle') return;
      table.dataset.key = 'idle';
      table.innerHTML = '<div class="tray-row" style="flex:1"><div class="tray">' + use('phan', 'phan') + '</div></div>';
    }

    function renderTable(s) {
      if (!s) return tableIdle();
      const ph = s.phase === 'bribe' ? s.bribeReturn : s.phase;
      if (ph === 'consult') return tableConsult(s);
      if (ph === 'pitch') return tablePitch(s);
      if (ph === 'upsell') return tableUpsell(s);
      if (ph === 'outcome') return tableOutcome(s);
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
      return L(root.KarmaEngine.stageData(cust, n.stage || 1).news[n.key]);
    }

    function newsAvatar(n) {
      const cust = n.customerId ? eng.customers[n.customerId] : null;
      if (n.alert) return '<div class="av alert">' + use('seal-exposed') + '</div>';
      if (n.satire) {
        const ico = { dayRip4x: 'ico-coin', dayBigMoney: 'ico-coin', dayNoSale: 'phan', daySpyDodged: 'pushpin', dayAllScare: 'card-bad', dayRefusedMany: 'card-bad', dayAllTruth: 'card-good', dayFlatter: 'ico-lotus', toolSiamsee: 'ico-siamsee', toolPalmistry: 'ico-palmistry', toolCandleBowl: 'ico-candle-bowl', toolZodiacWheel: 'ico-zodiac-wheel' }[n.key] || 'ico-lotus';
        return '<div class="av plain roast">' + use(ico) + '</div>';
      }
      if (cust) return '<div class="av">' + puppetSVG(cust, n.key === 'fail' ? 'suspicious' : n.key === 'released' ? 'shocked' : 'happy', '46 18 108 108') + '</div>';
      return '<div class="av plain">' + use(n.key === 'bribe' ? 'ico-coin' : (n.key === 'wholesalerLot' ? 'ico-wholesaler' : 'ico-lotus')) + '</div>';
    }

    function overlayDayEnd(s, opts) {
      let posts = '';
      const handles = data.newsHandles;
      const list = s.news.length ? s.news : [{ key: 'quiet', generic: true }];
      list.forEach((n, i) => {
        posts += '<div class="post' + (n.alert ? ' alert' : '') + '">' + newsAvatar(n) + '<div><div class="h">' + esc(handles[(s.day + i) % handles.length]) + '</div><div class="t">' + esc(newsText(n)) + '</div></div></div>';
      });
      const eqLook = opts && opts.meta && opts.meta.oracle && opts.meta.oracle.equipped;
      const sum = eng.daySummary(s, eqLook || null);
      if (sum.banter) {
        // v5.3: one netizen post roasting the Oracle's look (display only, never stored in s.news)
        posts += '<div class="post banter"><div class="av mirror">' + oraclePuppetSVG(eqLook, '50 40 100 100') + '</div><div><div class="h">' +
          esc(t('mirrorBanterHandle')) + '</div><div class="t">' + esc(L(sum.banter.text)) + '</div></div></div>';
      }
      const netCls = sum.netMoney >= 0 ? 'up' : 'down';
      const repCls = sum.repDelta > 0 ? 'up' : (sum.repDelta < 0 ? 'down' : '');
      const dramaCls = sum.dramaDelta < 0 ? 'up' : (sum.dramaDelta > 0 ? 'down' : '');
      const summaryHtml = '<div class="day-summary">' +
        '<div class="sum-head">' + esc(t('daySummaryTitle')) + '</div>' +
        '<div class="sum-row"><span>' + esc(t('dayEarned')) + '</span><span class="up">+' + t('money') + fmt(sum.earned) + '</span></div>' +
        '<div class="sum-row"><span>' + esc(t('rentPaid')) + (sum.rentDiscount > 0 ? ' (' + esc(t('rentDiscountTag')) + ')' : '') + '</span><span class="down">-' + t('money') + fmt(sum.rent) + '</span></div>' +
        '<div class="sum-row net"><span>' + esc(t('dayNet')) + '</span><span class="' + netCls + '">' + (sum.netMoney >= 0 ? '+' : '') + t('money') + fmt(sum.netMoney) + '</span></div>' +
        '<div class="sum-chips">' +
        '<span class="sum-chip ' + repCls + '">' + esc(t('rep')) + ' ' + (sum.repDelta > 0 ? '+' : '') + sum.repDelta + '</span>' +
        '<span class="sum-chip ' + dramaCls + '">' + esc(t('drama')) + ' ' + (sum.dramaDelta > 0 ? '+' : '') + sum.dramaDelta + '%</span>' +
        '</div></div>';
      return sheet('<h2>' + t('newsTitle') + '<small>' + t('day') + ' ' + s.day + '</small></h2><div class="posts-list">' + posts + '</div>' +
        summaryHtml +
        '<button class="btn wood" data-act="dayok">' + t('closeShop') + '</button>', 'newspaper');
    }

    function eventEffectsHtml(ev) {
      let out = '';
      if (ev.shortGain) out += '<div class="ev-fx ev-gain"><b>' + esc(t('eventGainLabel')) + ':</b> ' + esc(L(ev.shortGain)) + '</div>';
      if (ev.shortLoss) out += '<div class="ev-fx ev-loss"><b>' + esc(t('eventLossLabel')) + ':</b> ' + esc(L(ev.shortLoss)) + '</div>';
      return out ? '<div class="ev-effects">' + out + '</div>' : '';
    }

    function eventCard(ev, head) {
      return '<div class="event-card">' + use(ev.icon, 'ev-ico') +
        '<div><small>' + esc(head) + '</small><b>' + esc(L(ev.name)) + '</b><p>' + esc(L(ev.desc)) + '</p>' + eventEffectsHtml(ev) + '</div></div>';
    }

    function renderEventModal(s) {
      const ev = s && (s.phase === 'prep' ? eng.nextEventData(s) : eng.eventData(s));
      if (!ui.eventModal || !ev) {
        if (!eventEl.hidden || eventEl.innerHTML) { eventEl.hidden = true; eventEl.innerHTML = ''; }
        return;
      }
      const head = s.phase === 'prep' ? t('forecastTitle') : t('eventToday');
      eventEl.hidden = false;
      eventEl.innerHTML = '<div class="card-box event-modal-box">' +
        '<div class="ev-modal-head">' + use(ev.icon, 'ev-ico') + '<div><small>' + esc(head) + '</small><h2>' + esc(L(ev.name)) + '</h2></div></div>' +
        '<p class="ev-modal-desc">' + esc(L(ev.desc)) + '</p>' +
        eventEffectsHtml(ev) +
        '<div class="card-btns"><button class="btn wood" data-act="closeevent">' + esc(t('close')) + '</button></div></div>';
    }

    function wholesalerHtml(s) {
      const wo = s.wholesalerOffer;
      if (!wo) return '';
      const isLim = wo.type === 'limited';
      const ok = eng.canBuyWholesaler(s);
      const savePct = !isLim && wo.normalCost > 0 ? Math.round((1 - wo.cost / wo.normalCost) * 100) : 0;
      let chips = '';
      wo.items.forEach((x) => {
        const it = eng.items[x.id];
        if (!it) return;
        chips += '<span class="wo-item">' + use('ico-' + it.id, 'wo-ico') + '<span>' + esc(L(it.name)) + ' ×' + x.qty + '</span></span>';
      });
      let badges = '';
      if (isLim) badges += '<span class="wo-badge lim">' + esc(t('limitedBadge')) + '</span>';
      if (savePct > 0) badges += '<span class="wo-badge save">' + esc(t('wholesalerSave').replace('{pct}', savePct)) + '</span>';
      if (wo.dramaRisk > 0) badges += '<span class="wo-badge risk">' + esc(t('wholesalerRisk').replace('{risk}', wo.dramaRisk)) + '</span>';
      return '<div class="wholesaler-box' + (isLim ? ' is-limited' : '') + (wo.bought ? ' bought' : '') + '">' +
        '<div class="wo-head">' + use('ico-wholesaler', 'wo-main-ico') +
        '<div><div class="wo-title">' + esc(t('wholesalerTitle')) + ' · <b>' + esc(t(isLim ? 'wholesalerLimited' : 'wholesalerClearance')) + '</b></div>' +
        '<small>' + esc(t('wholesalerOnce')) + '</small></div></div>' +
        '<div class="wo-items">' + chips + '</div>' +
        (badges ? '<div class="wo-badges">' + badges + '</div>' : '') +
        '<button class="btn' + (ok ? ' gold' : '') + '" data-act="buywholesaler"' + (ok ? '' : ' disabled') + '>' +
        (wo.bought ? esc(t('wholesalerBought')) : esc(t('wholesalerBuy')) + ' · ' + t('money') + fmt(wo.cost)) + '</button></div>';
    }

    function overlayPrep(s) {
      const st = eng.upgradeStatus(s);
      const nxt = eng.nextEventData(s);
      let up = '<div class="upgrade-box"><div class="tiername">' + t('tierLabel') + ' ' + s.tier + ' · ' + esc(L(eng.tiers[s.tier - 1].name)) + '</div>';
      if (st.reason === 'max') up += '<div>' + t('maxTier') + '</div>';
      else {
        up += '<button class="btn gold" data-act="upgrade"' + (st.ok ? '' : ' disabled') + '>' + t('upgradeTo') + ' ' + esc(L(st.next.name)) + '<small>' + t('money') + ' ' + fmt(st.next.upgradeCost) + ' · ' + t('rep') + ' ' + st.next.minRep + '+</small></button>';
        if (st.reason === 'rep') up += '<div class="need">' + t('needRep') + ' ' + st.next.minRep + '</div>';
      }
      up += '</div>';
      const woBox = wholesalerHtml(s);
      let boosts = '';
      (data.boosts || []).forEach((b) => {
        const used = !!(s.prepUsed && s.prepUsed[b.id]);
        const ok = eng.canBuyBoost(s, b.id);
        boosts += '<div class="prep-row boost-row">' + use(b.icon) +
          '<div class="nm">' + esc(L(b.name)) + '<small>' + esc(L(b.desc)) + ' · ' + fmt(eng.boostCost(s, b.id)) + '</small></div>' +
          '<button class="btn' + (ok ? ' gold' : '') + '" data-act="boost" data-id="' + b.id + '"' + (ok ? '' : ' disabled') + '>' + t(used ? 'boostDone' : 'boostBuy') + '</button></div>';
      });
      if (boosts) boosts = '<div class="section-title">' + t('boostsTitle') + '</div>' + boosts;
      let toolsHtml = '';
      const owned = Array.isArray(s.ownedTools) ? s.ownedTools : [];
      if ((data.tableTools || []).length) {
        if (owned.length) {
          const isBase = !s.equippedTool;
          toolsHtml += '<div class="prep-row tool-row">' + use('card-back') +
            '<div class="nm">' + esc(t('toolBaseCards')) + '<small>' + esc(t('toolBaseCardsDesc')) + '</small></div>' +
            '<button class="btn' + (isBase ? ' equipped' : '') + '" data-act="equiptool" data-id="none"' + (isBase ? ' disabled' : '') + '>' + esc(t(isBase ? 'toolEquipped' : 'toolEquip')) + '</button></div>';
        }
        data.tableTools.forEach((tl) => {
          const locked = tl.minTier > s.tier;
          const has = owned.indexOf(tl.id) !== -1;
          const eq = s.equippedTool === tl.id;
          let actBtn = '';
          if (locked) {
            actBtn = '<span class="lock-stamp">' + t('tierLabel') + ' ' + tl.minTier + '</span>';
          } else if (has) {
            actBtn = '<button class="btn' + (eq ? ' equipped' : ' gold') + '" data-act="equiptool" data-id="' + tl.id + '"' + (eq ? ' disabled' : '') + '>' + esc(t(eq ? 'toolEquipped' : 'toolEquip')) + '</button>';
          } else {
            actBtn = '<button class="btn' + (s.money >= tl.cost ? ' gold' : '') + '" data-act="buytool" data-id="' + tl.id + '"' + (s.money >= tl.cost ? '' : ' disabled') + '>' + esc(t('toolBuy')) + '<small>' + t('money') + fmt(tl.cost) + '</small></button>';
          }
          toolsHtml += '<div class="prep-row tool-row' + (locked ? ' locked' : '') + '">' + use(tl.icon) +
            '<div class="nm">' + esc(L(tl.name)) + '<small>' + esc(L(tl.desc)) + '</small></div>' + actBtn + '</div>';
        });
        toolsHtml = '<div class="section-title">' + esc(t('toolsTitle')) + '</div>' + toolsHtml;
      }
      let rows = '';
      data.items.filter((it) => !it.limited).forEach((it) => {
        const locked = it.minTier > s.tier;
        const cost1 = eng.stockCost(it.id, 1);
        const cost5 = eng.stockCost(it.id, 5);
        rows += '<div class="prep-row' + (locked ? ' locked' : '') + '">' + use('ico-' + it.id) +
          '<div class="nm">' + esc(L(it.name)) + '<small>' + t('cost') + ' ' + fmt(it.cost) + ' · ' + esc(t('prepRisk').replace('{risk}', it.dramaRisk)) + ' · ' + t('owned') + ' ' + (s.stock[it.id] || 0) + '</small></div>' +
          (locked
            ? '<span class="lock-stamp">' + t('tierLabel') + ' ' + it.minTier + '</span>'
            : '<div class="prep-btns"><button class="btn" data-act="buy" data-id="' + it.id + '" data-qty="1"' + (s.money >= cost1 ? '' : ' disabled') + '>+1</button>' +
              '<button class="btn bulk5" data-act="buy" data-id="' + it.id + '" data-qty="5"' + (s.money >= cost5 ? '' : ' disabled') + '>x5<small>' + t('money') + fmt(cost5) + '</small></button></div>') +
          '</div>';
      });
      return sheet('<h2>' + t('prepTitle') + '<small>' + t('money') + ' ' + fmt(s.money) + ' · ' + t('rep') + ' ' + s.rep + '</small></h2>' + metaRow() + (nxt ? eventCard(nxt, t('forecastTitle')) : '') + up + woBox + toolsHtml + boosts +
        '<div class="section-title">' + t('restock') + ' <small>(' + esc(t('bulk5Btn')) + ' ' + esc(t('bulk5Off')) + ')</small></div>' + rows +
        '<button class="btn wood" data-act="openday">' + t('openDay') + '</button>');
    }

    function overlayBribe(s) {
      const cost = eng.bribeCost(s);
      const can = eng.canPayBribe(s);
      return sheet('<div class="stamp">' + use('seal-exposed') + '</div><h2>' + t('bribeTitle') + '</h2><p>' + t('bribeText') + '</p><div class="cost">' + t('bribeCost') + ' ' + t('money') + ' ' + fmt(cost) + '</div>' +
        '<button class="btn gold" data-act="bribe-yes"' + (can ? '' : ' disabled') + '>' + t('bribeYes') + '</button>' +
        (can ? '' : '<div class="need">' + t('bribeNoCash') + '</div>') + '<button class="btn wood" data-act="bribe-no">' + t('bribeNo') + '</button>', 'bribe');
    }

    /** Row of wax seals: earned ones stamped, missing ones as dashed empty rings. */
    function sealRow(meta, fresh) {
      const seals = (meta && meta.seals) || {};
      let row = '';
      ['trueGuru', 'richScammer', 'normal', 'exposed', 'bankrupt'].forEach((k) => {
        const has = !!seals[k];
        const name = esc(L(data.endings[k].title));
        row += '<span class="seal-slot' + (has ? ' got' : '') + (fresh === k ? ' fresh' : '') + '" title="' + (has ? name : esc(t('sealLocked'))) + '">' +
          (has ? use('seal-' + k) : '<span class="empty"></span>') + '</span>';
      });
      const n = Object.keys(seals).filter((k) => seals[k]).length;
      return '<div class="seals"><div class="seals-title">' + t('seals') + ' ' + n + '/5' + (fresh ? ' · <b>' + t('newSeal') + '</b>' : '') + '</div><div class="seal-row">' + row + '</div></div>';
    }

    function bestLine(meta) {
      const b = meta && meta.best;
      if (!b || !b.day) return '';
      return '<div class="best">' + esc(t('bestEndless').replace('{day}', b.day).replace('{money}', fmt(b.money))) + '</div>';
    }

    function overlayEnded(s, opts) {
      const e = data.endings[s.ending];
      const day10 = ['trueGuru', 'richScammer', 'normal'].indexOf(s.ending) !== -1;
      const stats = t('statsLine').replace('{sold}', s.stats.sold).replace('{truth}', s.stats.truth);
      const epi = data.epithets && data.epithets[eng.playstyleEpithet(s)];
      return sheet('<div class="stamp">' + use('seal-' + s.ending) + '</div><h2>' + esc(L(e.title)) + '</h2>' +
        (epi ? '<div class="epithet"><small>' + esc(t('cardEpithetLabel')) + '</small> ' + esc(L(epi)) + '</div>' : '') + '<p>' + esc(L(e.text)) + '</p>' +
        (s.ending === 'exposed' && s.exposeCause && data.ui[ui.lang]['cause_' + s.exposeCause] ? '<p class="cause">' + esc(t('cause_' + s.exposeCause)) + '</p>' : '') +
        '<div class="stats">' + t('day') + ' ' + s.day + ' · ' + t('money') + ' ' + fmt(s.money) + ' · ' + t('rep') + ' ' + s.rep + '<br>' + esc(stats) + '</div>' +
        sealRow(opts && opts.meta, opts && opts.newSeal) +
        '<div class="share-row"><button class="btn share" data-act="savecard">' + use('ico-lotus', 'ico') + '<span>' + t('saveCardBtn') + '</span></button>' +
        '<button class="btn" data-act="share"><span>' + t('copyTextBtn') + '</span></button></div>' + metaRow() +
        (day10 ? '<button class="btn gold" data-act="endless">' + t('endless') + '</button>' : '') +
        '<button class="btn wood" data-act="restart">' + t('restart') + '</button>' + studioNewsBox() + donateBtn(), 'ending ' + e.kind);
    }

    // ---------- v5.3 Client Codex + Oracle Mirror ----------
    /** Icon from index.html when the phase-2 art symbol exists, else nothing (text-only button). */
    const artIcon = (id) => (document.getElementById(id) ? use(id, 'meta-ico') : '');
    /** Two buttons in one row (Title / Prep / Ended only; never on the consult table). */
    function metaRow() {
      return '<div class="meta-row">' +
        '<button class="btn meta-btn" data-act="opencodex">' + artIcon('art-icon-codex') + '<span>' + esc(t('codexBtn')) + '</span></button>' +
        '<button class="btn meta-btn" data-act="openmirror">' + artIcon('art-icon-mirror') + '<span>' + esc(t('mirrorBtn')) + '</span></button></div>';
    }

    const fill = (str, map) => Object.keys(map).reduce((a, k) => a.split('{' + k + '}').join(String(map[k])), String(str));

    /** Re-render a modal layer but keep its list scroll when the same view is re-drawn. */
    function paintModal(el, key, html) {
      const body = el.querySelector('.cx-body');
      const sc = el.dataset.key === key && body ? body.scrollTop : 0;
      el.innerHTML = html;
      el.hidden = false;
      const nb = el.querySelector('.cx-body');
      if (nb && sc) nb.scrollTop = sc;
      if (el.dataset.key === key) { const box = el.querySelector('.cx-box'); if (box) box.classList.add('static'); }
      el.dataset.key = key;
    }
    function closeModal(el) {
      if (!el.hidden || el.innerHTML) { el.hidden = true; el.innerHTML = ''; el.dataset.key = ''; }
    }
    const modalHead = (title, sub, closeAct) => '<div class="cx-head"><div><b>' + esc(title) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' +
      '<button type="button" class="btn cx-close" data-act="' + closeAct + '" aria-label="' + esc(t('close')) + '">✕</button></div>';

    function renderCodexModal(meta) {
      if (!ui.codexOpen || !meta) { closeModal(codexEl); return; }
      const prog = eng.codexProgress(meta);
      const cx = meta.codex || {};
      const met = cx.customersMet || {}, hi = cx.highestStage || {}, eps = cx.epithets || {}, lb = cx.limitedBought || {};
      const seals = meta.seals || {};
      const tab = ['clients', 'titles', 'limited'].indexOf(ui.codexTab) !== -1 ? ui.codexTab : 'clients';
      const tabBtn = (id, label) => '<button type="button" class="btn cx-tab' + (tab === id ? ' sel' : '') + '" data-act="codextab" data-tab="' + id + '" role="tab" aria-selected="' + (tab === id) + '">' + esc(label) + '</button>';
      let body = '';
      if (tab === 'clients') {
        body += '<div class="cx-grid">';
        data.customers.forEach((c) => {
          const known = !!met[c.id];
          const total = 1 + (c.stages ? c.stages.length : 0);
          const st = Math.min(total, Math.max(1, hi[c.id] || 1));
          body += '<div class="cx-card' + (known ? '' : ' unknown') + '" title="' + esc(known ? L(c.name) : t('codexUnknownHint')) + '">' +
            '<div class="av">' + puppetSVG(c, 'happy', '46 18 108 108') + '</div>' +
            '<div class="nm">' + esc(known ? L(c.name) : t('codexUnknown')) + '</div>' +
            '<div class="stg">' + (known ? esc(fill(t('codexStage'), { c: st, t: total })) : '&nbsp;') + '</div></div>';
        });
        body += '</div>';
      } else if (tab === 'titles') {
        const hints = data.epithetHints || {}, sHints = data.sealHints || {};
        body += '<div class="cx-sec">' + esc(fill(t('codexEpithetsHead'), { n: prog.epithets, t: prog.epithetsTotal })) + '</div>';
        Object.keys(data.epithets || {}).forEach((k) => {
          const got = !!eps[k];
          body += '<div class="cx-row' + (got ? '' : ' locked') + '"><div class="ic">' + (got ? use('ico-lotus') : '<span class="empty"></span>') + '</div>' +
            '<div class="nm">' + esc(got ? L(data.epithets[k]) : t('codexUnknown')) + (hints[k] ? '<small>' + esc(L(hints[k])) + '</small>' : '') + '</div>' +
            '<span class="cx-chip' + (got ? '' : ' off') + '">' + esc(t(got ? 'codexUnlocked' : 'codexLocked')) + '</span></div>';
        });
        body += '<div class="cx-sec">' + esc(fill(t('codexSealsHead'), { n: prog.seals, t: prog.sealsTotal })) + '</div>';
        root.KarmaEngine.ENDINGS.forEach((k) => {
          const got = !!seals[k];
          body += '<div class="cx-row' + (got ? '' : ' locked') + '"><div class="ic">' + (got ? use('seal-' + k) : '<span class="empty"></span>') + '</div>' +
            '<div class="nm">' + esc(L(data.endings[k].title)) + (sHints[k] ? '<small>' + esc(L(sHints[k])) + '</small>' : '') + '</div>' +
            '<span class="cx-chip' + (got ? '' : ' off') + '">' + esc(t(got ? 'codexUnlocked' : 'codexLocked')) + '</span></div>';
        });
      } else {
        body += '<div class="cx-sec">' + esc(fill(t('codexLimitedHead'), { n: prog.limited, t: prog.limitedTotal })) + '</div>';
        data.items.filter((it) => it.limited).forEach((it) => {
          const n = lb[it.id] || 0;
          body += '<div class="cx-row' + (n > 0 ? '' : ' locked') + '"><div class="ic">' + use('ico-' + it.id) + '</div>' +
            '<div class="nm">' + esc(n > 0 ? L(it.name) : t('codexUnknown')) + '<small>' + esc(n > 0 ? fill(t('codexBought'), { n }) : t('codexLocked')) + '</small></div>' +
            '<span class="cx-chip' + (n > 0 ? '' : ' off') + '">' + esc(t(n > 0 ? 'codexUnlocked' : 'codexLocked')) + '</span></div>';
        });
      }
      paintModal(codexEl, 'codex:' + tab + ':' + ui.lang, '<div class="cx-box codex-sheet" role="dialog" aria-modal="true" aria-label="' + esc(t('codexTitle')) + '">' +
        modalHead(t('codexTitle'), t('codexSub'), 'closecodex') +
        '<div class="cx-progress"><div class="cx-bar"><span style="width:' + prog.percent + '%"></span></div><span class="cx-pct">' + esc(fill(t('codexProgress'), { p: prog.percent })) + '</span></div>' +
        '<div class="cx-tabs" role="tablist">' + tabBtn('clients', fill(t('codexTabClients'), { n: prog.customersMet, t: prog.customersTotal })) +
        tabBtn('titles', t('codexTabSeals')) + tabBtn('limited', t('codexTabLimited')) + '</div>' +
        '<div class="cx-body">' + body + '</div></div>');
    }

    /** Crop of the 200x240 Oracle that frames one slot (used for the try-on swatches). */
    const SLOT_CROP = { hat: '50 6 100 100', outfit: '30 140 140 100', glasses: '66 80 68 68', trinket: '120 130 80 110' };
    const SLOT_TABS = [['hat', 'mirrorTabHat'], ['outfit', 'mirrorTabOutfit'], ['glasses', 'mirrorTabGlasses'], ['trinket', 'mirrorTabTrinket']];

    function renderMirrorModal(s, meta) {
      if (!ui.mirrorOpen || !meta) { closeModal(mirrorEl); return; }
      const o = eng.ensureOracleMeta(meta);
      const eq = o.equipped;
      const slot = SLOT_TABS.some((x) => x[0] === ui.mirrorTab) ? ui.mirrorTab : 'hat';
      const items = (data.oracleItems || []).filter((it) => it.slot === slot);
      const inPrep = !!(s && s.phase === 'prep');
      const lastIt = ui.mirrorLast && eng.oracleItems[ui.mirrorLast];
      const lineIt = (lastIt && eq[lastIt.slot] === lastIt.id) ? lastIt : eng.oracleItems[eq[slot]];
      let rows = '';
      items.forEach((it) => {
        const on = eq[slot] === it.id;
        const unlocked = eng.isOracleItemUnlocked(it, meta);
        const cost = eng.oracleItemCost(it);
        let act;
        if (on) act = '<button type="button" class="btn equipped" disabled>' + esc(t('mirrorEquipped')) + '</button>';
        else if (unlocked) act = '<button type="button" class="btn gold" data-act="mirrorequip" data-id="' + it.id + '">' + esc(t('mirrorEquip')) + '</button>';
        else if (cost !== null && inPrep && eng.canBuyOracleItem(meta, s, it.id)) act = '<button type="button" class="btn gold" data-act="mirrorbuy" data-id="' + it.id + '">' + esc(fill(t('mirrorBuy'), { cost: fmt(cost) })) + '</button>';
        else if (cost !== null) act = '<button type="button" class="btn" disabled>' + esc(inPrep ? fill(t('mirrorNeedMoney'), { cost: fmt(cost) }) : t('mirrorBuyPrepOnly')) + '</button>';
        else act = '<span class="lock-stamp">' + esc(t('mirrorLocked')) + '</span>';
        const tryOn = Object.assign({}, eq); tryOn[slot] = it.id;
        rows += '<div class="cx-row mr-row' + (on ? ' on' : '') + (unlocked ? '' : ' locked') + '">' +
          '<div class="sw">' + oraclePuppetSVG(tryOn, SLOT_CROP[slot]) + '</div>' +
          '<div class="nm">' + esc(L(it.name)) + '<small>' + esc(L(unlocked || cost !== null ? it.desc : it.unlockHint)) + '</small>' +
          (!unlocked && cost === null ? '' : (!unlocked ? '<small class="hint">' + esc(L(it.unlockHint)) + '</small>' : '')) + '</div>' + act + '</div>';
      });
      const tabs = SLOT_TABS.map((x) => '<button type="button" class="btn cx-tab' + (slot === x[0] ? ' sel' : '') + '" data-act="mirrortab" data-slot="' + x[0] + '" role="tab" aria-selected="' + (slot === x[0]) + '">' + esc(t(x[1])) + '</button>').join('');
      paintModal(mirrorEl, 'mirror:' + slot + ':' + ui.lang, '<div class="cx-box mirror-sheet" role="dialog" aria-modal="true" aria-label="' + esc(t('mirrorTitle')) + '">' +
        modalHead(t('mirrorTitle'), '', 'closemirror') +
        '<div class="mr-top"><div class="mr-preview">' + oraclePuppetSVG(eq) + '</div><div class="mr-side">' +
        (lineIt && lineIt.mirrorLine ? '<p class="mr-line">' + esc(L(lineIt.mirrorLine)) + '</p>' : '') +
        '<small class="mr-note">' + esc(t('mirrorCosmeticNote')) + '</small>' +
        (inPrep ? '<small class="mr-cash">' + t('money') + ' ' + fmt(s.money) + '</small>' : '') + '</div></div>' +
        '<div class="cx-tabs" role="tablist">' + tabs + '</div>' +
        '<div class="cx-body">' + rows + '</div></div>');
    }

    function donateBtn() {
      if (!data.config.donateQr) return '';
      return '<button class="btn donate-btn" data-act="donate">' + esc(t('donateBtn')) + '</button>';
    }

    /** Tip jar: the QR shows only after a tap, so shared screenshots never carry it. */
    function renderDonate() {
      if (!ui.donate || !data.config.donateQr) {
        if (!donateEl.hidden) { donateEl.hidden = true; donateEl.innerHTML = ''; }
        return;
      }
      if (!donateEl.hidden && donateEl.dataset.lang === ui.lang) return;
      donateEl.dataset.lang = ui.lang;
      donateEl.hidden = false;
      donateEl.innerHTML = '<div class="card-box donate-box"><h2>' + esc(t('donateTitle')) + '</h2>' +
        '<img class="donate-qr" src="' + data.config.donateQr + '" alt="PromptPay QR" width="292" height="292">' +
        '<p class="card-hint">' + esc(t('donateHint')) + '</p><p class="card-hint">' + esc(t('donateSub')) + '</p>' +
        '<div class="card-btns"><button class="btn wood" data-act="closedonate">' + esc(t('close')) + '</button></div></div>';
    }

    function studioNewsBox() {
      const media = t('studioNewsMedia');
      return '<div class="studio-news"><div class="sn-title">' + esc(t('studioNewsTitle')) + '</div>' +
        '<p class="sn-line">' + esc(t('studioNewsRoadmap')) + '</p>' +
        (media ? '<p class="sn-line sn-media">' + esc(media) + '</p>' : '') + '</div>';
    }

    /** Result-card preview: a real <img> so long-press "save image" works in in-app browsers. */
    function renderCardModal(s) {
      if (!ui.cardUrl || !s || s.phase !== 'ended') {
        if (!cardEl.hidden || cardEl.innerHTML) { cardEl.hidden = true; cardEl.innerHTML = ''; cardEl.dataset.url = ''; }
        return;
      }
      const key = ui.cardUrl.length + ':' + ui.lang + ':' + (navigator.canShare ? 1 : 0);
      if (cardEl.dataset.url === key && !cardEl.hidden) return;
      cardEl.dataset.url = key;
      cardEl.hidden = false;
      cardEl.innerHTML = '<div class="card-box"><h2>' + esc(t('cardModalTitle')) + '</h2>' +
        '<img class="card-preview" src="' + ui.cardUrl + '" alt="' + esc(t('cardModalTitle')) + '">' +
        '<p class="card-hint">' + esc(t('cardLongPressHint')) + '</p>' +
        '<div class="card-btns">' +
        (navigator.canShare ? '<button class="btn" data-act="sharecard">' + esc(t('cardShareNative')) + '</button>' : '') +
        '<a class="btn gold" href="' + ui.cardUrl + '" download="karma-clinic-day' + s.day + '.png">' + esc(t('cardDownload')) + '</a>' +
        '<button class="btn wood" data-act="closecard">' + esc(t('close')) + '</button></div></div>';
    }

    function overlayTitle(hasSave, meta) {
      return sheet('<div class="title-sign"><div class="title-art">' + use('card-back') + use('card-good') + use('card-bad') + '</div>' +
        '<div class="logo">' + data.ui.th.title + '</div><div class="logo-en">' + data.ui.en.title + '</div><p>' + t('subtitle') + '</p></div>' +
        sealRow(meta) + bestLine(meta) +
        (hasSave ? '<button class="btn gold" data-act="continue">' + t('continue') + '</button>' : '') +
        '<button class="btn wood" data-act="new">' + t('newGame') + '</button>' + metaRow() +
        '<div class="version">' + t('versionLabel') + ' ' + esc(data.config.gameVersion || '') + '</div>' +
        '<div class="lang-row"><button class="btn' + (ui.lang === 'th' ? ' sel' : '') + '" data-act="setlang" data-l="th">ไทย</button><button class="btn' + (ui.lang === 'en' ? ' sel' : '') + '" data-act="setlang" data-l="en">English</button></div>' + studioNewsBox() + donateBtn(), 'title');
    }

    function overlayHelp(s) {
      const ev = s && s.phase !== 'ended' ? eng.eventData(s) : null;
      let li = '';
      for (let i = 1; data.ui[ui.lang]['help' + i]; i++) li += '<li><span class="num">' + i + '</span>' + esc(t('help' + i)) + '</li>';
      return sheet('<h2>' + t('helpTitle') + '</h2>' + (ev ? eventCard(ev, t('eventToday')) : '') + '<ol class="rules">' + li + '</ol>' +
        '<button class="btn" data-act="replayintro">' + t('replayIntro') + '</button>' +
        '<button class="btn wood" data-act="help">' + t('close') + '</button>', 'help');
    }

    function overlayWhatsNew() {
      const w = data.whatsNew;
      let li = '';
      w.items.forEach((it, i) => { li += '<li><span class="num">' + (i + 1) + '</span>' + esc(L(it)) + '</li>'; });
      return sheet('<h2>' + esc(t('whatsNewTitle').replace('{version}', w.version)) + '</h2><ol class="rules">' + li + '</ol>' +
        '<button class="btn gold" data-act="whatsnewok">' + t('whatsNewOk') + '</button>', 'help whatsnew');
    }

    /** Thin paper strip: a newer build is live, tap to load it. */
    function showUpdateBar(on) {
      if (!on) { updateEl.hidden = true; updateEl.innerHTML = ''; return; }
      if (!updateEl.hidden && updateEl.dataset.lang === ui.lang) return;
      updateEl.dataset.lang = ui.lang;
      updateEl.innerHTML = '<button class="btn gold update-btn" data-act="reload">' + esc(t('updateBar')) + '</button>';
      updateEl.hidden = false;
    }
    ui.showUpdateBar = showUpdateBar;

    const ritualModalEl = document.createElement('div');
    ritualModalEl.id = 'ritual-modal';
    ritualModalEl.className = 'ritual-overlay';
    ritualModalEl.hidden = true;
    app.appendChild(ritualModalEl);

    function renderRitualModal(s, opts) {
      const tool = s && s.equippedTool;
      if (!ui.ritualOpen || !s || s.phase !== 'consult' || !s.visit || !tool || tool === 'cards') {
        ui.ritualOpen = false;
        ritualModalEl.hidden = true;
        ritualModalEl.innerHTML = '';
        ritualModalEl.dataset.key = '';
        return;
      }
      const v = s.visit;
      const quickMode = false;
      const tInfo = (data.tableTools || []).find((x) => x.id === tool);
      const titleTxt = tInfo ? L(tInfo.name) : tool;
      const stateKey = tool + ':' + ui.visitKey + ':' + ui.lang + ':' +
        (v.siamseeStick ? v.siamseeStick.num + ':' + v.siamseeReshakes + ':' + (v.siamseeSpilled ? 1 : 0) : '0') + ':' +
        (v.palmPicked || []).join(',') + ':' + (v.candleDrops || 0) + ':' + (v.candleRuined ? 1 : 0) + ':' +
        (v.zodiacBuff || '') + ':' + (v.zodiacRespins || 0);
      if (ritualModalEl.dataset.key === stateKey && !ritualModalEl.hidden) return;
      ritualModalEl.dataset.key = stateKey;

      let body = '';
      if (tool === 'siamsee') {
        const stick = v.siamseeStick;
        const reshakes = v.siamseeReshakes || 0;
        const spilled = !!v.siamseeSpilled;
        if (!stick) {
          body = '<div class="ritual-stage siamsee-stage">' +
            '<div class="ritual-art-box">' + use('art-ritual-siamsee', 'ritual-art-svg') + '</div>' +
            '<p class="ritual-hint">' + esc(t('siamseeHint')) + '</p>' +
            (quickMode ? '' : '<div class="siamsee-meter ritual-meter" aria-hidden="true"><span class="siamsee-zone-gold"></span><span class="siamsee-zone-red"></span><span class="siamsee-fill" style="width:0%"></span></div>') +
            '<button type="button" class="btn gold ritual-main-btn siamsee-hold-btn" data-act="shake">' + esc(quickMode ? t('siamseeTap') : t('siamseeHoldBtn')) + '</button>' +
            '</div>';
        } else {
          const nextCost = reshakes === 0 ? 2 : 5;
          const canReshake = reshakes < 2;
          const reshakeLbl = canReshake ? t('siamseeReshake').replace('{d}', nextCost).replace('{risk}', nextCost) : t('siamseeReshaked');
          const note = (reshakes === 0 && !spilled) ? t('siamseeOneShot') : (spilled && reshakes === 0 ? t('siamseeSpill') : '');
          body = '<div class="ritual-stage siamsee-stage done">' +
            '<div class="ritual-art-box">' + use(spilled && reshakes === 0 ? 'art-siamsee-spill' : 'art-siamsee-single', 'ritual-art-svg') + '</div>' +
            '<div class="ritual-result-box ' + stick.fortune + '"><b>' + esc(t('siamseeStickNum').replace('{n}', stick.num)) + ' · ' + esc(t('fortune_' + stick.fortune)) + '</b>' + (note ? '<small>' + esc(note) + '</small>' : '') + '</div>' +
            '<div class="ritual-btn-row">' +
            (canReshake ? '<button type="button" class="btn ritual-sub-btn" data-act="reshake">' + esc(reshakeLbl) + '</button>' : '') +
            '<button type="button" class="btn gold ritual-done-btn" data-act="closeritual">' + esc(t('ritualDoneBtn')) + '</button></div></div>';
        }
      } else if (tool === 'palmistry') {
        const picked = Array.isArray(v.palmPicked) ? v.palmPicked : [];
        const isDone = (id) => picked.indexOf(id) !== -1;
        const resItems = [];
        if (isDone('fate')) resItems.push('<div class="ritual-res-pill good"><b>' + esc(t('palmPinFate')) + '</b><span>' + esc(t('fortune_' + v.fortune)) + '</span></div>');
        if (isDone('heart')) resItems.push('<div class="ritual-res-pill ' + (v.palmSpyChecked && v.palmSpyDetected ? 'bad' : 'good') + '"><b>' + esc(t('palmPinHeart')) + '</b><span>' + esc(v.palmSpyChecked ? (v.palmSpyDetected ? t('palmSpyYes') : t('palmSpyNo')) : t('palmSloppyNote')) + '</span></div>');
        if (isDone('wealth')) {
          const bt = v.palmBudgetTier || '2x';
          const bKey = bt === '4x' ? 'palmBudget4x' : (bt === '1x' ? 'palmBudget1x' : 'palmBudget2x');
          const bLbl = t(bKey) !== bKey ? t(bKey) : t('palmBudgetBadge').replace('{tier}', bt);
          resItems.push('<div class="ritual-res-pill ' + (v.palmWealth ? 'good' : 'bad') + '"><b>' + esc(t('palmPinWealth')) + '</b><span>' + esc(bLbl + (v.palmWealth ? ' · +10%' : '')) + '</span></div>');
        }
        const quickBtns = '';
        body = '<div class="ritual-stage palm-stage">' +
          '<p class="ritual-hint">' + esc(t('palmTraceHint').replace('{n}', picked.length)) + '</p>' +
          '<div class="palm-trace-wrap">' +
          '<svg id="palm-trace-svg" class="palm-trace-svg" viewBox="0 0 260 280" aria-label="palmistry">' +
          use('art-ritual-hand', 'ritual-hand-bg') +
          '<g class="palm-line-g' + (isDone('fate') ? ' done' : '') + '" data-line="fate">' +
          '<path class="line-guide" stroke="#C99A3B" d="M130 218 Q128 174 132 130"/>' +
          '<path class="line-dash" stroke="#A67A22" d="M130 218 Q128 174 132 130"/>' +
          '<path class="line-progress" stroke="#C99A3B" d="M130 218 Q128 174 132 130"/>' +
          '<path class="line-hit" d="M130 218 Q128 174 132 130"/>' +
          '<circle class="start-dot" cx="130" cy="218" r="10" fill="#C99A3B" stroke="#231A14" stroke-width="2"/>' +
          '<text class="line-label" x="132" y="122" text-anchor="middle">' + esc(t('palmPinFate')) + '</text></g>' +
          '<g class="palm-line-g' + (isDone('heart') ? ' done' : '') + '" data-line="heart">' +
          '<path class="line-guide" stroke="#C04848" d="M84 146 Q130 132 178 142"/>' +
          '<path class="line-dash" stroke="#8B2626" d="M84 146 Q130 132 178 142"/>' +
          '<path class="line-progress" stroke="#C04848" d="M84 146 Q130 132 178 142"/>' +
          '<path class="line-hit" d="M84 146 Q130 132 178 142"/>' +
          '<circle class="start-dot" cx="84" cy="146" r="10" fill="#C04848" stroke="#231A14" stroke-width="2"/>' +
          '<text class="line-label" x="180" y="134" text-anchor="end">' + esc(t('palmPinHeart')) + '</text></g>' +
          '<g class="palm-line-g' + (isDone('wealth') ? ' done' : '') + '" data-line="wealth">' +
          '<path class="line-guide" stroke="#3A6B56" d="M88 192 Q132 176 174 184"/>' +
          '<path class="line-dash" stroke="#2B5241" d="M88 192 Q132 176 174 184"/>' +
          '<path class="line-progress" stroke="#3A6B56" d="M88 192 Q132 176 174 184"/>' +
          '<path class="line-hit" d="M88 192 Q132 176 174 184"/>' +
          '<circle class="start-dot" cx="88" cy="192" r="10" fill="#3A6B56" stroke="#231A14" stroke-width="2"/>' +
          '<text class="line-label" x="176" y="198" text-anchor="end">' + esc(t('palmPinWealth')) + '</text></g>' +
          '</svg></div>' +
          quickBtns +
          '<div class="ritual-res-list">' + resItems.join('') + '</div>' +
          '<button type="button" class="btn gold ritual-done-btn" data-act="closeritual">' + esc(t('ritualDoneBtn')) + '</button></div>';
      } else if (tool === 'candleBowl') {
        const drops = v.candleDrops || 0;
        const ruined = !!v.candleRuined;
        const canDrip = !ruined && drops < 3;
        const targetR = drops === 0 ? 58 : (drops === 1 ? 40 : 25);
        const tipPct = drops === 1 ? 20 : (drops === 2 ? 40 : (drops >= 3 ? 65 : 0));
        const closePct = drops === 1 ? 5 : (drops === 2 ? 10 : (drops >= 3 ? 16 : 0));
        const statusTxt = ruined ? t('candleRuinedStatus') : (drops > 0 ? t('candleStatus').replace('{n}', drops).replace('{tip}', tipPct).replace('{close}', closePct) : t('candleReadyStatus'));
        const freshDrip = !quickMode && (Date.now() - (ui.local.dripped || 0) < 700);
        let waxDots = '';
        for (let i = 0; i < drops && !ruined; i++) {
          const cx = 120 + (i - 1) * 14, cy = 120 + (i % 2 ? 10 : -8);
          const isLast = freshDrip && i === drops - 1;
          if (isLast) waxDots += '<circle class="candle-ripple" cx="' + cx + '" cy="' + cy + '" r="22" fill="none" stroke="#F4ECD8" stroke-width="2.5"/>';
          waxDots += '<circle' + (isLast ? ' class="candle-wax-fresh"' : '') + ' cx="' + cx + '" cy="' + cy + '" r="8" fill="#F2D16B" stroke="#8A6424" stroke-width="1.5"/>';
        }
        body = '<div class="ritual-stage candle-stage' + (ruined ? ' ruined' : '') + '">' +
          '<p class="ritual-hint">' + esc(t('candleHint')) + '</p>' +
          '<svg id="candle-stage-svg" class="candle-stage-svg' + (ruined && freshDrip ? ' candle-splash-shake' : '') + '" viewBox="0 0 240 240" aria-label="candle bowl">' +
          use(ruined ? 'art-candle-splash' : 'art-ritual-bowl', 'ritual-bowl-bg') +
          (canDrip ? '<circle class="candle-target-ring" cx="120" cy="120" r="' + targetR + '" fill="rgba(212,168,72,0.22)" stroke="#D4A848" stroke-width="3" stroke-dasharray="6 4"/>' : '') +
          waxDots +
          (canDrip && !quickMode ? '<circle class="candle-orbit-tip" cx="120" cy="120" r="10" fill="#FFF3C4" stroke="#8B2626" stroke-width="2.5"/>' : '') +
          '</svg>' +
          '<div class="ritual-result-box ' + (ruined ? 'bad' : 'good') + '"><b>' + esc(drops + '/3') + '</b><small>' + esc(statusTxt) + '</small></div>' +
          '<div class="ritual-btn-row">' +
          (canDrip ? '<button type="button" class="btn gold ritual-main-btn" data-act="dripcandle">' + esc(t('candleDropBtn')) + '</button>' : '') +
          '<button type="button" class="btn ' + (canDrip ? 'ritual-sub-btn' : 'gold ritual-done-btn') + '" data-act="closeritual">' + esc(t('ritualDoneBtn')) + '</button></div></div>';
      } else if (tool === 'zodiacWheel') {
        const zbId = v.zodiacBuff || '';
        const respins = v.zodiacRespins || 0;
        const ang = ui.local.zodiacAngle || 0;
        const zMap = data.zodiacBuffs || {};
        const zb = zbId ? (zMap[zbId] || { name: { th: zbId, en: zbId }, effectLine: { th: '', en: '' } }) : null;
        const canRespin = zbId && respins < 1;
        body = '<div class="ritual-stage zodiac-stage">' +
          '<p class="ritual-hint">' + esc(t('zodiacHint')) + '</p>' +
          '<div class="ritual-wheel-wrap">' +
          use('ico-zodiac-pointer', 'ritual-wheel-pointer') +
          '<div class="zodiac-disc ritual-wheel-disc" style="transform:rotate(' + ang.toFixed(1) + 'deg)">' +
          use('art-ritual-wheel', 'ritual-wheel-svg') + '</div></div>' +
          (zb ? '<div class="ritual-result-box good"><b>' + esc(L(zb.name)) + '</b><small>' + esc(L(zb.effectLine)) + '</small></div>' : '') +
          '<div class="ritual-btn-row">' +
          (!zbId
            ? '<button type="button" class="btn gold ritual-main-btn" data-act="spinzodiac"><span>' + esc(t('zodiacStartBtn')) + '</span></button>'
            : (canRespin ? '<button type="button" class="btn ritual-sub-btn" data-act="respinzodiac"><span>' + esc(t('zodiacRespinStartBtn')) + '</span></button>' : '')) +
          '<button type="button" class="btn ' + (zbId ? 'gold ' : '') + 'ritual-done-btn" data-act="closeritual">' + esc(t('ritualDoneBtn')) + '</button></div></div>';
      }

      ritualModalEl.innerHTML = '<div class="ritual-sheet">' +
        '<div class="ritual-head"><b>' + esc(titleTxt) + '</b>' +
        '<div class="ritual-head-btns">' +
        '<button type="button" class="btn ritual-close-btn" data-act="closeritual" aria-label="close">✕</button>' +
        '</div></div>' + body + '</div>';
      ritualModalEl.hidden = false;
    }

    function renderOverlay(s, opts) {
      let html = '', key = '';
      if (ui.help) { html = overlayHelp(s); key = 'help'; }
      else if (ui.whatsNew && data.whatsNew) { html = overlayWhatsNew(); key = 'whatsnew'; }
      else if (opts && opts.title) { html = overlayTitle(opts.hasSave, opts.meta); key = 'title'; }
      else if (s && s.phase === 'bribe') { html = overlayBribe(s); key = 'bribe'; }
      else if (s && s.phase === 'dayEnd') { html = overlayDayEnd(s, opts); key = 'dayEnd'; }
      else if (s && s.phase === 'prep') { html = overlayPrep(s); key = 'prep'; }
      else if (s && s.phase === 'ended') { html = overlayEnded(s, opts); key = 'ended'; }
      if (!html) { overlay.hidden = true; overlay.innerHTML = ''; overlay.dataset.key = ''; return; }
      key += ':' + ui.lang;
      const keepScroll = overlay.dataset.key === key;
      const sc = keepScroll && overlay.querySelector('.sheet') ? overlay.querySelector('.sheet').scrollTop : 0;
      overlay.hidden = false;
      overlay.innerHTML = html;
      if (keepScroll) {
        overlay.querySelector('.sheet-wrap').classList.add('static');
        overlay.querySelector('.sheet').scrollTop = sc;
      }
      overlay.dataset.key = key;
    }

    // ---------- intro comic ----------
    function renderComic() {
      if (!ui.comic) { comicEl.hidden = true; comicEl.innerHTML = ''; comicEl.dataset.shown = ''; return; }
      const shown = +comicEl.dataset.shown || 0;
      const lang = ui.lang;
      if (comicEl.dataset.lang !== lang || !comicEl.firstChild) {
        let panels = '';
        COMIC.forEach((art, i) => {
          panels += '<div class="panel" data-n="' + (i + 1) + '"><div class="art"><svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + art() + '</svg><span class="num">' + (i + 1) + '</span></div><p>' + esc(t('comic' + (i + 1))) + '</p></div>';
        });
        comicEl.innerHTML = '<div class="comic-page" data-act="comicnext"><div class="comic-head"><b>' + esc(t('title')) + '</b>' +
          '<button class="btn comic-skip" data-act="comicdone">' + t('comicSkip') + '</button></div>' +
          '<div class="comic-grid">' + panels + '</div>' +
          '<div class="comic-foot"><span class="comic-tap">' + t('comicTap') + '</span><button class="btn gold comic-go" data-act="comicdone" hidden>' + t('comicGo') + '</button></div></div>';
        comicEl.dataset.lang = lang;
        comicEl.dataset.shown = '0';
      }
      comicEl.hidden = false;
      comicEl.querySelectorAll('.panel').forEach((p) => {
        const n = +p.dataset.n;
        if (n <= ui.comic && !p.classList.contains('on')) { p.classList.add('on'); if (n > (+comicEl.dataset.shown || 0)) p.classList.add('drop'); }
      });
      comicEl.dataset.shown = String(Math.max(shown, ui.comic));
      const last = ui.comic >= COMIC.length;
      comicEl.querySelector('.comic-go').hidden = !last;
      comicEl.querySelector('.comic-tap').hidden = last;
    }

    // ---------- first-visit coach marks ----------
    const COACH_TARGETS = {
      1: ['#table .card'],
      2: ['#puppet-wrap .clue'],
      3: ['#table [data-act=read]'],
      4: ['#table [data-act=pitch]', '#hud .incense'],
      5: ['#table .drawer', '#table .prices', '#table [data-act=deal]']
    };
    /** Draw dashed highlight frames around this step's targets and a note that avoids them. */
    function renderCoach(step) {
      if (!step || ui.comic || ui.help || !overlay.hidden) { coachEl.hidden = true; coachEl.innerHTML = ''; ui.coachStep = 0; return; }
      const a = app.getBoundingClientRect();
      const rects = [];
      COACH_TARGETS[step].forEach((sel) => app.querySelectorAll(sel).forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width && r.height) rects.push({ l: r.left - a.left - 4, t: r.top - a.top - 4, w: r.width + 8, h: r.height + 8 });
      }));
      let frames = '';
      rects.forEach((r) => { frames += '<span class="coach-ring" style="left:' + r.l + 'px;top:' + r.t + 'px;width:' + r.w + 'px;height:' + r.h + 'px"></span>'; });
      if (ui.coachStep !== step || coachEl.dataset.lang !== ui.lang || !coachEl.querySelector('.coach-note')) {
        coachEl.innerHTML = '<div class="coach-rings"></div><div class="coach-note"><p>' + esc(t('tut' + step)) + '</p><button class="btn coach-skip" data-act="skiptut">' + t('tutSkip') + '</button></div>';
        coachEl.dataset.lang = ui.lang;
        ui.coachStep = step;
      }
      coachEl.hidden = false;
      coachEl.querySelector('.coach-rings').innerHTML = frames;
      // place the note where it covers none of the targets: above the table, under the HUD, or at the very bottom
      const note = coachEl.querySelector('.coach-note');
      const H = a.height, nh = note.offsetHeight || 80;
      const tableTop = table.getBoundingClientRect().top - a.top;
      const hudBottom = hud.getBoundingClientRect().bottom - a.top;
      const spots = [tableTop - nh - 6, hudBottom + 4, H - nh - 4, (hudBottom + tableTop - nh) / 2];
      const hits = (y) => rects.some((r) => y < r.t + r.h && y + nh > r.t);
      const y = spots.find((sp) => !hits(sp));
      note.style.top = Math.max(0, y === undefined ? spots[1] : y) + 'px';
    }
    ui.renderCoach = renderCoach;

    /** Full render. Returns { entered } so callers can trigger sounds. */
    function render(s, opts) {
      renderHUD(s);
      renderBackdrop(s ? s.tier : 1);
      let entered = false;
      if (!s || ui.comic > 0) {
        // Nothing walks in behind the intro comic: the first customer enters when it closes.
        pwrap.innerHTML = ''; tagList.innerHTML = ''; ui.visitKey = null;
        say(null, null);
      } else {
        entered = renderPuppet(s);
        renderBubble(s);
      }
      if (entered || ui.renderedLang !== ui.lang) delete table.dataset.key;
      ui.renderedLang = ui.lang;
      renderTable(s);
      renderOverlay(s, opts);
      renderEventModal(s);
      renderRitualModal(s, opts);
      renderCardModal(s);
      renderCodexModal(opts && opts.meta);
      renderMirrorModal(s, opts && opts.meta);
      renderDonate();
      renderComic();
      if (!updateEl.hidden) showUpdateBar(true);
      renderCoach(opts && opts.coachStep);
      return { entered };
    }

    function leavePuppet() {
      const p = pwrap.querySelector('.puppet');
      if (!p) return Promise.resolve();
      p.classList.remove('enter', 'react', 'nope');
      p.classList.add('leave');
      say(null, null);
      return new Promise((r) => setTimeout(r, 420));
    }

    // ---------- shareable result card (Canvas 2D, pure vector: no images, no tainting) ----------
    const SEAL_COLOR = { trueGuru: '#4A6B5D', richScammer: '#B0832F', normal: '#7A5235', exposed: '#8B2626', bankrupt: '#8B2626' };
    const KIND_COLOR = { good: '#4A6B5D', rich: '#8A6424', bad: '#8B2626', normal: '#231A14' };

    /** Break text into lines that fit maxWidth; Thai has no spaces, so fall back to per-character breaks. */
    function cardLines(ctx, text, maxWidth) {
      const out = [];
      String(text).split('\n').forEach((para) => {
        const words = para.indexOf(' ') !== -1 ? para.split(/(\s+)/) : Array.from(para);
        let line = '';
        words.forEach((w) => {
          const tryLine = line + w;
          if (line && ctx.measureText(tryLine).width > maxWidth) {
            out.push(line.trim());
            line = w.trim() ? w : '';
            // a single word wider than the line: split it by character
            while (ctx.measureText(line).width > maxWidth) {
              let k = line.length;
              while (k > 1 && ctx.measureText(line.slice(0, k)).width > maxWidth) k--;
              out.push(line.slice(0, k)); line = line.slice(k);
            }
          } else line = tryLine;
        });
        if (line.trim()) out.push(line.trim());
      });
      return out;
    }
    function wrapText(ctx, text, cx, y, maxWidth, lineHeight, maxLines) {
      let lines = cardLines(ctx, text, maxWidth);
      if (maxLines && lines.length > maxLines) {
        lines = lines.slice(0, maxLines);
        let last = lines[maxLines - 1];
        while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
        lines[maxLines - 1] = last + '…';
      }
      lines.forEach((l, i) => ctx.fillText(l, cx, y + i * lineHeight));
      return lines.length;
    }
    /** Fit one line of text by shrinking the font. */
    function fitFont(ctx, text, weight, size, family, maxWidth) {
      let px = size;
      do { ctx.font = weight + ' ' + px + 'px ' + family; px -= 1; } while (px > 12 && ctx.measureText(text).width > maxWidth);
    }
    function tornRect(ctx, x, y, w, h, seed) {
      let r = seed || 7;
      const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
      const j = () => (rnd() - 0.5) * 7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let px = x + 18; px < x + w; px += 18) ctx.lineTo(px, y + j());
      ctx.lineTo(x + w, y);
      for (let py = y + 18; py < y + h; py += 18) ctx.lineTo(x + w + j(), py);
      ctx.lineTo(x + w, y + h);
      for (let px = x + w - 18; px > x; px -= 18) ctx.lineTo(px, y + h + j());
      ctx.lineTo(x, y + h);
      for (let py = y + h - 18; py > y; py -= 18) ctx.lineTo(x + j(), py);
      ctx.closePath();
    }
    function sealShape(ctx, cx, cy, r) {
      ctx.beginPath();
      const n = 22;
      for (let i = 0; i <= n * 2; i++) {
        const a = (i / (n * 2)) * Math.PI * 2;
        const rr = i % 2 ? r : r * 0.92;
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.closePath();
    }
    function sealSymbol(ctx, ending, cx, cy, s) {
      ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
      ctx.fillStyle = '#F4ECD8'; ctx.strokeStyle = '#F4ECD8'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      if (ending === 'trueGuru') { // lotus
        for (const [rot, h] of [[0, 34], [-0.6, 28], [0.6, 28], [-1.15, 20], [1.15, 20]]) {
          ctx.save(); ctx.rotate(rot); ctx.beginPath(); ctx.moveTo(0, 14); ctx.quadraticCurveTo(-12, 14 - h / 2, 0, 14 - h); ctx.quadraticCurveTo(12, 14 - h / 2, 0, 14); ctx.fill(); ctx.restore();
        }
        ctx.fillRect(-22, 16, 44, 5);
      } else if (ending === 'richScammer') { // coin stack + baht
        [[-14, 20], [-14, 10], [-14, 0], [14, 20], [14, 10]].forEach(([x, y]) => { ctx.beginPath(); ctx.ellipse(x, y, 14, 5, 0, 0, Math.PI * 2); ctx.fill(); });
        ctx.font = '600 30px Mitr, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('฿', 0, -6);
      } else if (ending === 'normal') { // incense pot
        ctx.beginPath(); ctx.moveTo(-24, 0); ctx.lineTo(24, 0); ctx.quadraticCurveTo(22, 26, 0, 26); ctx.quadraticCurveTo(-22, 26, -24, 0); ctx.fill();
        [-10, 0, 10].forEach((x) => { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, -26); ctx.stroke(); });
      } else if (ending === 'exposed') { // megaphone
        ctx.beginPath(); ctx.moveTo(-26, -8); ctx.lineTo(-12, -8); ctx.lineTo(18, -24); ctx.lineTo(18, 24); ctx.lineTo(-12, 8); ctx.lineTo(-26, 8); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(26, -12); ctx.lineTo(32, -16); ctx.moveTo(27, 0); ctx.lineTo(34, 0); ctx.moveTo(26, 12); ctx.lineTo(32, 16); ctx.stroke();
      } else { // bankrupt: broken table
        ctx.save(); ctx.rotate(-0.18); ctx.fillRect(-28, -10, 26, 7); ctx.restore();
        ctx.save(); ctx.rotate(0.22); ctx.fillRect(2, -6, 26, 7); ctx.restore();
        ctx.fillRect(-20, -2, 5, 26); ctx.save(); ctx.translate(16, 4); ctx.rotate(0.5); ctx.fillRect(0, 0, 5, 22); ctx.restore();
      }
      ctx.restore();
    }

    /** SVG string -> loaded Image via a data URL (no network, no canvas taint); null on error/timeout. */
    function svgToImage(svg, timeoutMs) {
      return new Promise((resolve) => {
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        try {
          const img = new Image();
          img.onload = () => finish(img.naturalWidth || img.width ? img : null);
          img.onerror = () => finish(null);
          setTimeout(() => finish(null), timeoutMs || 900);
          img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        } catch (e) { finish(null); }
      });
    }
    async function drawOracleOnCard(ctx, meta, x, y, w, h) {
      const o = eng.ensureOracleMeta(meta);
      const eq = (o && o.equipped) || ORACLE_DEFAULT;
      const img = await svgToImage(oraclePuppetSVG(eq, null, true), 900);
      if (img) {
        try { ctx.drawImage(img, x, y, w, h); return true; } catch (e) { /* fall through to the silhouette */ }
      }
      ctx.save();
      ctx.fillStyle = '#C99A3B'; ctx.fillRect(x + 6, y + 10, w - 12, h - 10);
      ctx.fillStyle = '#3E5C63'; ctx.fillRect(x + 14, y + 18, w - 28, h - 18);
      ctx.fillStyle = '#8B2626'; ctx.beginPath(); ctx.moveTo(x + 30, y + h); ctx.quadraticCurveTo(x + w / 2, y + h * 0.55, x + w - 30, y + h); ctx.fill();
      ctx.fillStyle = '#E0B48A'; ctx.beginPath(); ctx.ellipse(x + w / 2, y + h * 0.46, w * 0.15, h * 0.14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return false;
    }

    async function generateResultCard(s, meta) {
      try {
        if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 600))]);
      } catch (e) { /* fonts not ready: draw with fallbacks */ }
      const W = 720, H = 1080;
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      const MITR = "Mitr, 'Noto Sans Thai', sans-serif", ITIM = "Itim, 'Noto Sans Thai', sans-serif";
      const e = data.endings[s.ending] || data.endings.normal;
      const sealCol = SEAL_COLOR[s.ending] || '#7A5235';

      // table wood + red cloth band with gold dashes
      ctx.fillStyle = '#2A1D15'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#8B2626'; ctx.fillRect(0, 0, W, 34);
      ctx.strokeStyle = '#C99A3B'; ctx.lineWidth = 3; ctx.setLineDash([14, 10]);
      ctx.beginPath(); ctx.moveTo(0, 26); ctx.lineTo(W, 26); ctx.stroke(); ctx.setLineDash([]);

      // torn cream paper with a hard paper-cut shadow
      const px = 36, py = 42, pw = 648, ph = 1008;
      ctx.fillStyle = 'rgba(20,12,8,0.45)'; tornRect(ctx, px, py + 10, pw, ph, 11); ctx.fill();
      ctx.fillStyle = '#F4ECD8'; tornRect(ctx, px, py, pw, ph, 11); ctx.fill();
      // light grain
      ctx.save(); tornRect(ctx, px, py, pw, ph, 11); ctx.clip();
      let gr = 99;
      for (let i = 0; i < 2600; i++) {
        gr = (gr * 16807) % 2147483647; const gx = px + (gr % pw);
        gr = (gr * 16807) % 2147483647; const gy = py + (gr % ph);
        ctx.fillStyle = 'rgba(90,74,60,0.12)'; ctx.fillRect(gx, gy, 2, 2);
      }
      ctx.restore();
      // red pins
      [[px + 28, py + 26], [px + pw - 28, py + 26]].forEach(([x, y]) => {
        ctx.fillStyle = '#6E1D1D'; ctx.beginPath(); ctx.arc(x, y + 2, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#B23A3A'; ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
      });

      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      // header
      ctx.fillStyle = '#8B2626'; fitFont(ctx, ui.lang === 'th' ? 'ตำหนักแก้กรรม' : 'KARMA CLINIC', 600, 44, MITR, 560);
      ctx.fillText(ui.lang === 'th' ? 'ตำหนักแก้กรรม' : 'KARMA CLINIC', W / 2, 112);
      const tierLine = t('tierLabel') + ' ' + s.tier + ' · ' + L(eng.tiers[s.tier - 1].name) + (s.endless ? ' · ' + t('endlessBadge') : '');
      ctx.fillStyle = '#8A6424'; fitFont(ctx, tierLine, 400, 24, MITR, 560); ctx.fillText(tierLine, W / 2, 150);
      ctx.fillStyle = '#231A14'; ctx.fillRect(px + 40, 168, pw - 80, 3); ctx.fillRect(px + 40, 175, pw - 80, 1.5);

      // wax seal (left) + Oracle Mirror portrait (right), balanced pair
      ctx.fillStyle = 'rgba(20,12,8,0.35)'; sealShape(ctx, 248, 291, 82); ctx.fill();
      ctx.fillStyle = sealCol; sealShape(ctx, 248, 285, 82); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(248, 285, 58, 0, Math.PI * 2); ctx.stroke();
      sealSymbol(ctx, s.ending, 248, 285, 1.45);
      // v5.3: paper mat + the player's own Oracle look (falls back to a paper silhouette)
      ctx.fillStyle = 'rgba(20,12,8,0.24)'; ctx.fillRect(390, 196, 162, 190);
      ctx.fillStyle = '#E9DEC2'; ctx.fillRect(386, 190, 162, 190);
      ctx.strokeStyle = '#C99A3B'; ctx.lineWidth = 3; ctx.strokeRect(388, 192, 158, 186);
      await drawOracleOnCard(ctx, meta, 392, 195, 150, 180);

      // ending title, epithet ribbon, text, cause
      ctx.textAlign = 'center';
      ctx.fillStyle = KIND_COLOR[e.kind] || '#231A14'; fitFont(ctx, L(e.title), 600, 50, MITR, 580);
      ctx.fillText(L(e.title), W / 2, 432);
      const epi = data.epithets && data.epithets[eng.playstyleEpithet(s)];
      if (epi) {
        const label = t('cardEpithetLabel') + ' · ' + L(epi);
        fitFont(ctx, label, 400, 26, MITR, 540);
        const rw = Math.min(580, ctx.measureText(label).width + 56);
        ctx.fillStyle = 'rgba(20,12,8,0.25)'; ctx.fillRect(W / 2 - rw / 2, 458 + 4, rw, 46);
        ctx.fillStyle = '#F2E6B8'; ctx.fillRect(W / 2 - rw / 2, 458, rw, 46);
        ctx.fillStyle = '#8B2626'; ctx.fillRect(W / 2 - rw / 2, 458, 8, 46);
        ctx.fillStyle = '#231A14'; ctx.fillText(label, W / 2 + 4, 490);
      }
      ctx.fillStyle = '#5A4A3C'; ctx.font = '400 24px ' + ITIM;
      const n = wrapText(ctx, L(e.text), W / 2, 545, 560, 32, 2);
      let y = 545 + n * 32;
      if (s.ending === 'exposed' && s.exposeCause && data.ui[ui.lang]['cause_' + s.exposeCause]) {
        ctx.fillStyle = '#8B2626'; fitFont(ctx, t('cause_' + s.exposeCause), 400, 22, MITR, 580);
        ctx.fillText(t('cause_' + s.exposeCause), W / 2, y + 2); y += 30;
      }

      // stats grid 2 x 3
      const cells = [
        [t('cardStatDay'), String(s.day), null], [t('cardStatMoney'), '฿ ' + fmt(s.money), null], [t('cardStatRep'), String(s.rep), s.rep >= 80 ? '#4A6B5D' : null],
        [t('cardStatDrama'), s.drama + '%', s.drama >= 70 ? '#8B2626' : null], [t('cardStatSold'), String(s.stats.sold), null], [t('cardStatTruth'), String(s.stats.truth), null]
      ];
      const gx0 = px + 36, gy0 = Math.max(615, y + 12), cw = (pw - 72 - 2 * 16) / 3, chh = 80;
      cells.forEach(([label, val, col], i) => {
        const cx = gx0 + (i % 3) * (cw + 16), cy = gy0 + Math.floor(i / 3) * (chh + 14);
        ctx.fillStyle = '#C9B88F'; ctx.fillRect(cx, cy + 4, cw, chh);
        ctx.fillStyle = '#E9DEC2'; ctx.fillRect(cx, cy, cw, chh);
        ctx.fillStyle = '#5A4A3C'; fitFont(ctx, label, 400, 20, ITIM, cw - 16); ctx.fillText(label, cx + cw / 2, cy + 28);
        ctx.fillStyle = col || '#231A14'; fitFont(ctx, val, 600, 32, MITR, cw - 16); ctx.fillText(val, cx + cw / 2, cy + 66);
      });

      // seals collected
      const seals = (meta && meta.seals) || {};
      const order = ['trueGuru', 'richScammer', 'normal', 'exposed', 'bankrupt'];
      const got = order.filter((k) => seals[k]).length;
      const sy = Math.min(892, Math.max(880, gy0 + 2 * chh + 14 + 58));
      ctx.fillStyle = '#231A14'; ctx.font = '400 24px ' + MITR; ctx.textAlign = 'center';
      ctx.fillText(t('cardSealsLabel') + ' ' + got + '/5', W / 2, sy - 22);
      order.forEach((k, i) => {
        const cx = W / 2 + (i - 2) * 66, cy = sy + 18;
        if (seals[k]) { ctx.fillStyle = SEAL_COLOR[k]; sealShape(ctx, cx, cy, 24); ctx.fill(); sealSymbol(ctx, k, cx, cy, 0.42); }
        else { ctx.strokeStyle = '#A89A7C'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.arc(cx, cy, 22, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
      });

      // footer band
      ctx.fillStyle = '#6E1D1D'; ctx.fillRect(px + 40, 958, pw - 80, 58);
      ctx.fillStyle = '#8B2626'; ctx.fillRect(px + 40, 954, pw - 80, 58);
      const foot = t('cardPlayAt') + ': bothklon.github.io/Paper-Oracle';
      ctx.fillStyle = '#F4ECD8'; fitFont(ctx, foot, 400, 22, MITR, pw - 110); ctx.fillText(foot, W / 2, 991);
      return cv.toDataURL('image/png');
    }
    ui.generateResultCard = generateResultCard;
    ui.renderResultCard = generateResultCard;
    ui.cardUrl = null;

    /** Brag text for the ending sheet (copied by the share button). */
    function shareText(s) {
      return t('shareText')
        .replace('{ending}', L(data.endings[s.ending].title))
        .replace('{day}', s.day).replace('{money}', fmt(s.money)).replace('{rep}', s.rep).replace('{drama}', s.drama)
        .replace('{sold}', s.stats.sold).replace('{truth}', s.stats.truth)
        .replace('{url}', data.config.shareUrl);
    }

    ui.shareText = shareText;
    ui.render = render;
    ui.leavePuppet = leavePuppet;
    ui.showToast = showToast;
    ui.newsText = newsText;
    ui.puppetSVG = puppetSVG;
    ui.oraclePuppetSVG = oraclePuppetSVG;
    return ui;
  }

  root.KarmaUI = { createUI, puppetSVG, oraclePuppetSVG, blob };
})(typeof self !== 'undefined' ? self : this);
