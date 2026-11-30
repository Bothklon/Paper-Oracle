#!/usr/bin/env node
/* Balance simulator. Usage: node tools/simulate.js [runsPerStrategy=200]
 * Prints ending rates per bot strategy and flags extremes (0% overall, or >90% for one bot). */
'use strict';
const path = require('path');
const fs = require('fs');
const { runAll } = require('./sim-lib.js');

const runs = Math.max(1, parseInt(process.argv[2], 10) || 200);
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'game_data.json'), 'utf8'));
const summary = runAll(data, runs);
const endings = Object.keys(data.endings);

const pad = (s, n) => String(s).padEnd(n);
console.log('\n' + runs + ' runs per strategy\n');
console.log(pad('strategy', 12) + endings.map((e) => pad(e, 12)).join(''));
const flags = [];
Object.keys(summary).forEach((name) => {
  const row = endings.map((e) => {
    const pct = Math.round(((summary[name][e] || 0) / runs) * 100);
    if (pct > 90) flags.push(name + ' → ' + e + ' ' + pct + '%');
    return pad(pct + '%', 12);
  });
  console.log(pad(name, 12) + row.join(''));
});
endings.forEach((e) => {
  if (!Object.values(summary).some((t) => t[e])) flags.push(e + ' never reached by any strategy');
});
console.log('\n' + (flags.length ? 'FLAGS:\n  - ' + flags.join('\n  - ') : 'No extreme rates.') + '\n');
