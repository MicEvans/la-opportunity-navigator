// Events helper checks. Run from the mockup folder with:  node tests/check-events.js
const E = require('../js/events-lib.js');
let failures = 0;
function check(label, ok, detail) {
  if (ok) console.log('PASS', label);
  else { failures++; console.error('FAIL', label, detail || ''); }
}

// Links: only https.
check('https link accepted', E.isHttpsUrl('https://example.org/register'));
check('http link rejected', !E.isHttpsUrl('http://example.org'));
check('javascript link rejected', !E.isHttpsUrl('javascript:alert(1)'));
check('link with space rejected', !E.isHttpsUrl('https://exa mple.org'));

// ZIP codes.
check('5-digit ZIP accepted', E.isZip('91331'));
check('ZIP with letters rejected', !E.isZip('9133A'));
check('short ZIP rejected', !E.isZip('913'));

// Time in Los Angeles. 21:00 UTC on July 1 is 2:00 PM Pacific daylight time.
const when = E.formatWhen('2026-07-01T21:00:00Z', '2026-07-01T23:00:00Z');
check('shows Los Angeles time', when.indexOf('2:00 PM') !== -1 && when.indexOf('4:00 PM') !== -1, when);
check('says Los Angeles time', when.indexOf('Los Angeles time') !== -1);

// Calendar file.
const ev = {
  id: '11111111-2222-3333-4444-555555555555',
  title: 'Job fair, South LA; bring ID',
  description: 'Line one\nLine two',
  starts_at: '2026-07-01T21:00:00Z',
  ends_at: '2026-07-01T23:00:00Z',
  venue: 'Community Center',
  address: '1 Main St',
  registration_url: 'https://example.org/register',
  contact_phone: '555-0100',
  is_virtual: false
};
const ics = E.toIcs(ev, '2026-06-01T00:00:00Z');
check('ics starts and ends', ics.indexOf('BEGIN:VCALENDAR') === 0 && ics.indexOf('END:VCALENDAR') !== -1);
check('ics times are UTC', ics.indexOf('DTSTART:20260701T210000Z') !== -1 && ics.indexOf('DTEND:20260701T230000Z') !== -1);
check('ics escapes commas and semicolons', ics.indexOf('SUMMARY:Job fair\\, South LA\\; bring ID') !== -1, ics);
check('ics escapes line breaks', ics.indexOf('Line one\\nLine two') !== -1);
check('ics uses CRLF', ics.indexOf('\r\n') !== -1);

// Share text: program facts only.
const share = E.shareText(ev);
check('share text has title and place', share.indexOf('Job fair') !== -1 && share.indexOf('Community Center') !== -1, share);
check('share text has sign-up link', share.indexOf('https://example.org/register') !== -1);
check('share text has no names or personal details', share.indexOf('@') === -1);

// Filters.
const now = '2026-06-15T00:00:00Z';
const list = [
  { id: 'a', title: 'Food day', need_category: 'Food', starts_at: '2026-07-01T21:00:00Z', ends_at: '2026-07-01T23:00:00Z', zip: '91331', service_area: 'San Fernando Valley', age_min: 16, age_max: 24, cost: 'free', is_virtual: false },
  { id: 'b', title: 'Old event', need_category: 'Food', starts_at: '2026-05-01T21:00:00Z', ends_at: '2026-05-01T23:00:00Z', zip: '91331', cost: 'free', is_virtual: false },
  { id: 'c', title: 'Paid class', need_category: 'Workforce', starts_at: '2026-07-02T21:00:00Z', ends_at: '2026-07-02T23:00:00Z', zip: '90037', service_area: 'South LA', age_min: 18, age_max: 24, cost: 'paid', is_virtual: false },
  { id: 'd', title: 'Online workshop', need_category: 'Workforce', starts_at: '2026-07-03T21:00:00Z', ends_at: '2026-07-03T23:00:00Z', service_area: 'Countywide', cost: 'free', is_virtual: true }
];
const ids = (xs) => xs.map(x => x.id).join(',');
check('past events are hidden', ids(E.filterEvents(list, {}, now)).indexOf('b') === -1, ids(E.filterEvents(list, {}, now)));
check('soonest first', ids(E.filterEvents(list, {}, now))[0] === 'a');
check('need filter', ids(E.filterEvents(list, { need: 'Workforce' }, now)) === 'c,d', ids(E.filterEvents(list, { need: 'Workforce' }, now)));
check('zip filter keeps matching ZIP and online', ids(E.filterEvents(list, { zip: '91331' }, now)) === 'a,d', ids(E.filterEvents(list, { zip: '91331' }, now)));
check('age 17 is inside 16 to 24, so it matches', ids(E.filterEvents(list, { age: '17' }, now)) === 'a,d', ids(E.filterEvents(list, { age: '17' }, now)));
check('age filter excludes ages below the range', ids(E.filterEvents(list, { age: '15' }, now)) === 'd', ids(E.filterEvents(list, { age: '15' }, now)));
check('free only excludes paid', ids(E.filterEvents(list, { freeOnly: true }, now)) === 'a,d', ids(E.filterEvents(list, { freeOnly: true }, now)));
check('online only', ids(E.filterEvents(list, { virtual: true }, now)) === 'd');

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
