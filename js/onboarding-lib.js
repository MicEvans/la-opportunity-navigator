/*
 * Onboarding and caseload helpers: which roles each kind of organization can hold, and the
 * labels for call outcomes and queue tabs. Pure functions (tested in tests/check-onboarding.js).
 * The database enforces the same rules; these only drive the screens.
 */
(function (root) {
  'use strict';

  var KIND_LABELS = { partner: 'Partner organization', cbo: 'Community-based organization (CBO)', school: 'School district' };

  // Roles that may be given inside each kind. Partner staff need a verified partner.
  var ROLES_BY_KIND = {
    partner: [['partner_staff', 'Partner staff'], ['org_admin', 'Organization admin']],
    cbo: [['case_manager', 'Case manager'], ['org_admin', 'Organization admin']],
    school: [['school_social_worker', 'School social worker'], ['counselor', 'Counselor'], ['org_admin', 'Organization admin']]
  };

  var OUTCOME_LABELS = { reached: 'Reached', voicemail: 'Left voicemail', no_answer: 'No answer', closed: 'Closed' };

  /* partner (verified), school district, or CBO. Unknown organizations count as CBOs. */
  function kindOf(org) {
    if (org && org.is_partner) return 'partner';
    if (org && org.type === 'school_district') return 'school';
    return 'cbo';
  }

  function rolesFor(kind) {
    return (ROLES_BY_KIND[kind] || []).slice();
  }

  function roleAllowed(kind, role) {
    return rolesFor(kind).some(function (r) { return r[0] === role; });
  }

  /* Which queue tab a request belongs in. */
  function tabFor(status) {
    if (status === 'contacted') return 'in_progress';
    if (status === 'closed') return 'closed';
    return 'to_call'; // new or assigned
  }

  function outcomeLabel(value) {
    return OUTCOME_LABELS[value] || '';
  }

  var api = {
    KIND_LABELS: KIND_LABELS,
    kindOf: kindOf,
    rolesFor: rolesFor,
    roleAllowed: roleAllowed,
    tabFor: tabFor,
    outcomeLabel: outcomeLabel
  };
  root.NavOnboarding = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
