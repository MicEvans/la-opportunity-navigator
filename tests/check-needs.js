// Multi-need filter checks. Run from the mockup folder with:  node tests/check-needs.js
const L = require('../js/listings.js');
let failures = 0;
function check(label, ok, detail) {
  if (ok) console.log('PASS', label);
  else { failures++; console.error('FAIL', label, detail || ''); }
}

const now = Date.parse('2026-07-01T00:00:00Z');
const items = [
  { id: 'a', name: 'Pantry', organization: 'X', description: '', subType: '', need: 'Food', urgency: 'planning', ageMin: NaN, ageMax: NaN, area: 'Countywide', zips: [], cost: 'free', walkIn: true, lastVerified: '2026-06-01', isVirtual: false, ends: null },
  { id: 'b', name: 'Shelter', organization: 'Y', description: '', subType: '', need: 'Housing', urgency: 'crisis', ageMin: NaN, ageMax: NaN, area: 'Countywide', zips: [], cost: 'free', walkIn: false, lastVerified: '2026-06-01', isVirtual: false, ends: null },
  { id: 'c', name: 'Counseling', organization: 'Z', description: '', subType: '', need: 'Mental health', urgency: 'planning', ageMin: NaN, ageMax: NaN, area: 'Countywide', zips: [], cost: 'free', walkIn: true, lastVerified: '2026-06-01', isVirtual: false, ends: null }
];

check('no needs selected shows everything', items.filter(it => L.matches(it, { needs: [] }, now)).length === 3);
check('one need shows only that need', items.filter(it => L.matches(it, { needs: ['Food'] }, now)).map(i => i.id).join() === 'a');
check('two needs show both needs', items.filter(it => L.matches(it, { needs: ['Food', 'Housing'] }, now)).map(i => i.id).join() === 'a,b');
check('a need with no programs shows none', items.filter(it => L.matches(it, { needs: ['Workforce'] }, now)).length === 0);
check('single-need field still works', items.filter(it => L.matches(it, { need: 'Mental health' }, now)).map(i => i.id).join() === 'c');

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
