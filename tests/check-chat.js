// Chat helper checks. Run from the mockup folder with:  node tests/check-chat.js
const C = require('../js/chat-lib.js');
let failures = 0;
function check(label, ok, detail) {
  if (ok) console.log('PASS', label);
  else { failures++; console.error('FAIL', label, detail || ''); }
}

// Crisis detection: English and Spanish, and ordinary messages are not flagged.
check('suicide wording is flagged', C.detectCrisis('I think about suicide every day'));
check('self-harm wording is flagged', C.detectCrisis('I want to hurt myself'));
check('abuse at home is flagged', C.detectCrisis('my stepdad abuses me'));
check('unsafe at home is flagged', C.detectCrisis('I do not feel safe at home'));
check('trafficking is flagged', C.detectCrisis('someone is forcing me to work'));
check('Spanish crisis is flagged', C.detectCrisis('quiero morir'));
check('ordinary need is not flagged', !C.detectCrisis('I need food and a bus pass'));
check('job request is not flagged', !C.detectCrisis('help me find a job training program'));

// Crisis script has the three numbers and sets the navigator offer.
const en = C.crisisReply('en');
check('crisis reply lists 911, 988 and 211', en.text.indexOf('911') !== -1 && en.text.indexOf('988') !== -1 && en.text.indexOf('211') !== -1);
check('crisis reply offers a navigator and is marked crisis', en.crisis === true && en.offerNavigator === true);
check('Spanish crisis reply is in Spanish', C.crisisReply('es').text.indexOf('llama al 911') !== -1);

// Selection merge: only known values, no duplicates, valid ZIP only.
let sel = C.mergeSelection({ needs: [] }, { needs: ['Food', 'Food', 'Invented', 'Housing'], age_group: '18to24', zip: '91331' });
check('known needs kept, duplicates and unknown dropped', sel.needs.join(',') === 'Food,Housing', sel.needs.join(','));
check('age group and ZIP kept', sel.age_group === '18to24' && sel.zip === '91331');
sel = C.mergeSelection(sel, { needs: ['Workforce'], age_group: 'bogus', zip: '9133' });
check('new need added to existing ones', sel.needs.indexOf('Workforce') !== -1 && sel.needs.length === 3);
check('invalid age group ignored', sel.age_group === '18to24');
check('invalid ZIP ignored', sel.zip === '91331');

// History: last 8 turns, each trimmed to 500 characters, empties dropped.
const many = [];
for (let i = 0; i < 12; i++) many.push({ role: 'user', content: 'msg ' + i });
const trimmed = C.trimHistory(many);
check('keeps the last 8 turns', trimmed.length === 8 && trimmed[0].content === 'msg 4');
const long = C.trimHistory([{ role: 'user', content: 'x'.repeat(900) }]);
check('long message trimmed to 500 characters', long[0].content.length === 500);
check('empty messages dropped', C.trimHistory([{ role: 'user', content: '   ' }]).length === 0);
check('unknown role becomes user', C.trimHistory([{ role: 'system', content: 'hi' }])[0].role === 'user');

// Sanitizer: keep allowed phones and links, remove others.
const text = 'Call (323) 586-0288 or 213-555-0199. See https://allpeoplescc.org/ or https://evil.example/x.';
const clean = C.sanitizeReply(text, ['(323) 586-0288'], ['https://allpeoplescc.org/']);
check('allowed phone kept', clean.text.indexOf('(323) 586-0288') !== -1, clean.text);
check('unlisted phone removed', clean.text.indexOf('213-555-0199') === -1);
check('allowed link kept', clean.text.indexOf('https://allpeoplescc.org/') !== -1);
check('unlisted link removed', clean.text.indexOf('evil.example') === -1);
check('removals are counted', clean.removed === 2, String(clean.removed));

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
