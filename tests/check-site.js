// Site helper checks. Run from the mockup folder with:  node tests/check-site.js
const S = require('../js/site-lib.js');
let failures = 0;
function check(label, ok, detail) {
  if (ok) console.log('PASS', label);
  else { failures++; console.error('FAIL', label, detail || ''); }
}

// Return path: only allowlisted pages, optional anchor.
check('allowed page returned', S.safeReturnPath('clients.html') === 'clients.html');
check('allowed page with anchor', S.safeReturnPath('index.html#text') === 'index.html#text');
check('unknown page falls back', S.safeReturnPath('evil.html') === 'workspace.html');
check('full URL rejected', S.safeReturnPath('https://evil.example/x.html') === 'workspace.html');
check('protocol-relative rejected', S.safeReturnPath('//evil.example') === 'workspace.html');
check('path traversal rejected', S.safeReturnPath('../account.html') === 'workspace.html');
check('javascript rejected', S.safeReturnPath('javascript:alert(1)') === 'workspace.html');
check('empty falls back', S.safeReturnPath('') === 'workspace.html');
check('null falls back', S.safeReturnPath(null) === 'workspace.html');

// Follow-up: open referrals not updated in 7 days.
const now = Date.parse('2026-07-20T12:00:00Z');
const eightDaysAgo = '2026-07-12T12:00:00Z';
const oneDayAgo = '2026-07-19T12:00:00Z';
check('open and stale needs follow-up', S.needsFollowUp({ status: 'referred', updated_at: eightDaysAgo }, now) === true);
check('contacted and stale needs follow-up', S.needsFollowUp({ status: 'contacted', updated_at: eightDaysAgo }, now) === true);
check('recent does not need follow-up', S.needsFollowUp({ status: 'referred', updated_at: oneDayAgo }, now) === false);
check('enrolled never needs follow-up', S.needsFollowUp({ status: 'enrolled', updated_at: eightDaysAgo }, now) === false);
check('closed never needs follow-up', S.needsFollowUp({ status: 'completed', updated_at: eightDaysAgo }, now) === false);
check('bad date does not need follow-up', S.needsFollowUp({ status: 'referred', updated_at: 'nope' }, now) === false);

// Counts and grouping.
const refs = [
  { program_name: 'Job fair', status: 'referred', updated_at: oneDayAgo },
  { program_name: 'Job fair', status: 'enrolled', updated_at: oneDayAgo },
  { program_name: 'Food pantry', status: 'referred', updated_at: eightDaysAgo },
  { program_name: null, status: 'contacted', updated_at: oneDayAgo }
];
const counts = S.countByStatus(refs);
check('counts include every status', Object.keys(counts).length === 6);
check('counts are correct', counts.referred === 2 && counts.enrolled === 1 && counts.completed === 0, JSON.stringify(counts));
const groups = S.groupByProgram(refs);
check('programs grouped and sorted', groups.map(g => g.program).join('|') === 'Food pantry|Job fair|Unnamed program', groups.map(g => g.program).join('|'));
const jobFair = groups.filter(g => g.program === 'Job fair')[0];
check('program totals correct', jobFair.total === 2 && jobFair.byStatus.enrolled === 1 && jobFair.byStatus.referred === 1);

// Board: every status column present, newest first.
const cols = S.boardColumns(refs);
check('board has six columns', cols.length === 6);
check('board column holds its items', cols[0].status === 'referred' && cols[0].items.length === 2);
check('newest first within a column', new Date(cols[0].items[0].updated_at) >= new Date(cols[0].items[1].updated_at));

// Method choice from the web address.
check('#chat opens the chat method', S.methodFromHash('#chat') === 'chat');
check('#directory opens the directory method', S.methodFromHash('#directory') === 'directory');
check('method names are case-insensitive', S.methodFromHash('#CHAT') === 'chat');
check('other anchors give no method', S.methodFromHash('#results') === null && S.methodFromHash('') === null);
check('no hash gives no method', S.methodFromHash(undefined) === null);

// Results prompt: only when the grid requires needs and none are chosen.
check('prompt shows when required and no needs chosen', S.shouldPromptForNeeds([], true) === true);
check('prompt hidden once a need is chosen', S.shouldPromptForNeeds(['Food'], true) === false);
check('prompt hidden when not required', S.shouldPromptForNeeds([], false) === false);
check('missing needs counts as none chosen', S.shouldPromptForNeeds(undefined, true) === true);

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
