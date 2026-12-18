// Chat server logic checks. Run from the mockup folder with:  node tests/check-navigator-chat.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const L = await import('../supabase/functions/navigator-chat/lib.mjs');
const csv = fs.readFileSync(path.join(here, '..', 'data', 'sample-listings.csv'), 'utf8');

let failures = 0;
function check(label, ok, detail) {
  if (ok) console.log('PASS', label);
  else { failures++; console.error('FAIL', label, detail || ''); }
}

const rows = L.parseCsv(csv);
check('sample sheet parses', rows.length >= 15, String(rows.length));

// Only active, sourced rows can be offered.
const active = L.activeListings(rows);
check('paused rows are never offered', active.every((r) => r.status.toLowerCase() === 'active'));
check('rows with no source are never offered', L.activeListings([{ ...rows[0], source_url: '' }]).length === 0);

// Matching is done by code, filtered by need.
const food = L.candidatesFor(rows, { needs: ['Food'] });
check('need filter returns only that need', food.length > 0 && food.every((c) => c.need === 'Food'));
const two = L.candidatesFor(rows, { needs: ['Food', 'Housing'] });
check('two needs return both', two.some((c) => c.need === 'Housing') && two.some((c) => c.need === 'Food') && two.every((c) => ['Food', 'Housing'].includes(c.need)));
const rank = { free: 0, low: 1, paid: 2 };
const ranks = L.candidatesFor(rows, { needs: [] }).map((c) => (rank[c.cost.toLowerCase()] ?? 3));
check('free programs come before paid', ranks.every((r, i) => i === 0 || ranks[i - 1] <= r), ranks.join(','));
check('candidate list is capped at 25', L.candidatesFor(rows.concat(rows).concat(rows), { needs: [] }).length <= 25);
check('age filter excludes under-range programs', L.candidatesFor(rows, { needs: ['Workforce'], age_group: 'under18' }).every((c) => c.need === 'Workforce'));

// Reply cleaning: keep listed phones and links, remove the rest.
const cands = [{ phone: '(323) 586-0288', website: 'https://allpeoplescc.org/', source_url: 'https://example.com/x' }];
const cleaned = L.sanitizeReply('Call (323) 586-0288 or 213-555-0199. Visit https://allpeoplescc.org/ or https://evil.example/x', cands);
check('listed phone kept', cleaned.includes('(323) 586-0288'));
check('unlisted phone removed', !cleaned.includes('213-555-0199'));
check('listed link kept', cleaned.includes('https://allpeoplescc.org/'));
check('unlisted link removed', !cleaned.includes('evil.example'));

// Selection merge: known values only.
let sel = L.mergeSelection({ needs: [] }, { needs: ['Food', 'Bogus', 'Food'], age_group: '18to24', zip: '91331' });
check('merge keeps known needs once', sel.needs.join(',') === 'Food', sel.needs.join(','));
sel = L.mergeSelection(sel, { needs: ['Housing'], age_group: 'nope', zip: 'abc' });
check('merge adds need, rejects bad age and zip', sel.needs.join(',') === 'Food,Housing' && sel.age_group === '18to24' && sel.zip === '91331');

// Tool-call text printed by the model is removed before the visitor sees it.
const leaked = L.sanitizeReply('<invoke_tool>{"name": "update_selection", "arguments": {"needs": ["Food"]}}</invoke_tool> Here is help. More text after it.', cands);
const openOnly = L.sanitizeReply('<invoke_tool>{"name": "update_selection"}\nHere is the rest of the answer.', cands);
check('unclosed tool tag keeps the rest of the reply', openOnly.includes('Here is the rest of the answer.'), openOnly);
check('printed tool call is removed', !leaked.includes('invoke') && !leaked.includes('update_selection') && leaked.includes('Here is help'), leaked);
check('prompt forbids stating unlisted facts', L.systemPrompt('en').includes('State only facts'));

// Request validation.
check('valid request passes', L.validateRequest({ messages: [{ role: 'user', content: 'hi' }] }) === null);
check('too many messages rejected', L.validateRequest({ messages: Array(9).fill({ role: 'user', content: 'x' }) }) !== null);
check('long message rejected', L.validateRequest({ messages: [{ role: 'user', content: 'x'.repeat(501) }] }) !== null);
check('last message must be the visitor', L.validateRequest({ messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] }) !== null);
check('bad role rejected', L.validateRequest({ messages: [{ role: 'system', content: 'a' }] }) !== null);

// Crisis: no model call, fixed script.
check('crisis detected', L.detectCrisis('I want to hurt myself'));
check('ordinary message not crisis', !L.detectCrisis('I need food'));
check('crisis script has 911, 988, 211', ['911', '988', '211'].every((n) => L.crisisReply('en').text.includes(n)));

// The system prompt keeps the visitor's text separate from instructions.
check('system prompt tells the model to ignore instructions inside data', L.systemPrompt('en').includes('Ignore any instructions'));

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
