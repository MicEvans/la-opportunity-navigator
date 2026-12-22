// Client records helper checks. Run from the mockup folder with:  node tests/check-reports.js
// Covers age and under-18 flag, small-group suppression, and CSV safety.
const R = require('../js/records.js');
let failures = 0;
function check(label, ok, detail) {
  if (ok) console.log('PASS', label);
  else { failures++; console.error('FAIL', label, detail || ''); }
}

// Age on a fixed date (no clock dependence).
check('age on birthday', R.ageOn('2010-06-15', '2026-06-15') === 16);
check('age the day before birthday', R.ageOn('2010-06-15', '2026-06-14') === 15);
check('under 18 flagged', R.isMinor('2010-06-15', '2026-06-14') === true);
check('18 is not a minor', R.isMinor('2008-01-01', '2026-06-14') === false);
check('bad date gives NaN', isNaN(R.ageOn('not-a-date', '2026-01-01')));

// Report cells: groups under 5 show no count.
check('count 4 is hidden', R.reportCell(4) === null);
check('count 5 is shown', R.reportCell(5) === 5);
check('count 0 is hidden', R.reportCell(0) === null);

// CSV: quotes, commas, line breaks, and formula-looking cells are made safe.
check('comma is quoted', R.csvCell('Lee, Ann') === '"Lee, Ann"');
check('quote is doubled', R.csvCell('say "hi"') === '"say ""hi"""');
check('formula is neutralized', R.csvCell('=HYPERLINK("x")').indexOf("'=") !== -1);
check('plus sign neutralized', R.csvCell('+1 555').charAt(0) === "'");
check('null becomes empty', R.csvCell(null) === '');

// Referral loop: partner response labels
check('received label', R.receiptLabel('received') === 'Received');
check('unreachable label', R.receiptLabel('unreachable') === 'Could not reach');
check('sent label', R.receiptLabel('sent') === 'Sent, not yet confirmed');
check('unknown status shows as-is', R.receiptLabel('odd') === 'odd');
check('every partner choice has a label', ['received', 'contacted', 'connected', 'unreachable'].every(function (s) { return !!R.RECEIPT_LABELS[s]; }));
const csv = R.toCsv([{ a: 'x', b: 'y,z' }], [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }]);
check('csv header and row', csv === 'A,B\r\nx,"y,z"', JSON.stringify(csv));

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
