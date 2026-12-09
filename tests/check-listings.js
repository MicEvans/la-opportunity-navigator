// Listing checks. Run from the mockup folder with:  node tests/check-listings.js
// Exits with code 1 if any active listing is missing its source or last-verified date,
// or if the filters or paused-row rules break.
const fs = require('fs');
const path = require('path');
const L = require('../js/listings.js');

const csvPath = path.join(__dirname, '..', 'data', 'sample-listings.csv');
const rows = L.parseCSV(fs.readFileSync(csvPath, 'utf8'));
const active = rows.filter(r => (r.status || '').toLowerCase() === 'active');
let failures = 0;

function check(label, ok, detail) {
  if (ok) console.log('PASS', label);
  else { failures++; console.error('FAIL', label, detail || ''); }
}

// 1. Every active listing has a source and a valid last-verified date.
for (const r of active) {
  const problems = L.validateRow(r);
  check(`listing ${r.id} has source and last_verified`, problems.length === 0, problems.join('; '));
}

// 2. Paused rows are excluded from the active set.
check('paused rows are not active', rows.some(r => r.status === 'paused') && active.every(r => r.status === 'active'));

// 3. Need filter returns only matching programs.
const items = active.map(L.toListing);
const food = items.filter(it => L.matches(it, { need: 'Food' }));
check('need filter: Food returns only Food listings', food.length > 0 && food.every(it => it.need === 'Food'), 'got ' + food.length);
check('every category has at least one active listing', ['Food', 'Housing', 'Mental health', 'Transportation', 'Workforce'].every(n => items.some(it => it.need === n)));

// 4. Age filter excludes programs whose age range does not include the youth's age.
const age25 = items.filter(it => L.matches(it, { age: '25' }));
check('age filter: age 25 excludes 16-24 and 18-24 programs', age25.every(it => isNaN(it.ageMax) || it.ageMax >= 25), 'some 24-and-under listings matched');

// 5. Free-only filter.
check('free-only filter returns only free listings', items.filter(it => L.matches(it, { freeOnly: true })).every(it => it.cost === 'free'));

// 5b. Free options sort first, then low cost, then paid.
const sorted = L.sortFreeFirst([{ id: 'a', cost: 'paid' }, { id: 'b', cost: 'free' }, { id: 'c', cost: 'low' }, { id: 'd', cost: 'free' }]);
check('free-first sort: free, then low, then paid, keeping order within a group', sorted.map(x => x.id).join(',') === 'b,d,c,a', sorted.map(x => x.id).join(','));

// 6. Injected HTML in a cell is treated as plain text by the parser (no field splitting).
const quoted = L.parseCSV('id,name,source_url\n1,"Shelter, Inc. <b>x</b>",https://example.com');
check('quoted commas stay in one field', quoted[0].name === 'Shelter, Inc. <b>x</b>', JSON.stringify(quoted[0]));

// 7. Stale rows are flagged when older than 90 days (the sample EX-004 row is dated July 2026).
const old = items.find(it => it.id === 'EX-004');
check('sample stale row is older than 90 days', old && (Date.now() - new Date(old.lastVerified)) / 86400000 > 90);

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
