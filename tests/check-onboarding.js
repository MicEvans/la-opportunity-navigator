// Onboarding and caseload helper checks. Run from the mockup folder with:  node tests/check-onboarding.js
const O = require('../js/onboarding-lib.js');

let failed = 0;
function check(label, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (ok ? '' : ' ' + (detail || '')));
  if (!ok) failed += 1;
}

check('verified partner is a partner', O.kindOf({ is_partner: true, type: 'agency' }) === 'partner');
check('school district is a school', O.kindOf({ is_partner: false, type: 'school_district' }) === 'school');
check('other agency is a CBO', O.kindOf({ is_partner: false, type: 'agency' }) === 'cbo');
check('unknown org counts as CBO', O.kindOf(null) === 'cbo');

check('partner can hold partner staff', O.roleAllowed('partner', 'partner_staff'));
check('partner cannot hold case manager', !O.roleAllowed('partner', 'case_manager'));
check('CBO can hold case manager', O.roleAllowed('cbo', 'case_manager'));
check('CBO cannot hold counselor', !O.roleAllowed('cbo', 'counselor'));
check('school can hold counselor', O.roleAllowed('school', 'counselor'));
check('school can hold school social worker', O.roleAllowed('school', 'school_social_worker'));
check('school cannot hold partner staff', !O.roleAllowed('school', 'partner_staff'));
check('every kind allows an organization admin', ['partner', 'cbo', 'school'].every(function (k) { return O.roleAllowed(k, 'org_admin'); }));
check('owner-only roles are never offered', ['partner', 'cbo', 'school'].every(function (k) {
  return !O.roleAllowed(k, 'navigator') && !O.roleAllowed(k, 'customer_success') && !O.roleAllowed(k, 'admin');
}));

check('new request is to call', O.tabFor('new') === 'to_call');
check('assigned request is to call', O.tabFor('assigned') === 'to_call');
check('contacted request is in progress', O.tabFor('contacted') === 'in_progress');
check('closed request is closed', O.tabFor('closed') === 'closed');

check('reached label', O.outcomeLabel('reached') === 'Reached');
check('voicemail label', O.outcomeLabel('voicemail') === 'Left voicemail');
check('unknown outcome is blank', O.outcomeLabel('made_up') === '');

if (failed) { console.log('\n' + failed + ' check(s) failed.'); process.exit(1); }
console.log('\nAll checks passed.');
