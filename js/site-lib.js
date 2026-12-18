/*
 * Site helpers (pure functions, no DOM). Used by the shared header, sign-in, and workspace.
 */
(function (root) {
  'use strict';

  // Pages a signed-in visitor may be returned to after sign-in. Anything else is ignored.
  var RETURN_PAGES = [
    'index.html', 'events.html', 'case-manager.html', 'school-social-worker.html', 'youth.html',
    'workspace.html', 'clients.html', 'my-resources.html', 'reports.html', 'profile.html',
    'events-manage.html', 'review-events.html', 'privacy-staff.html'
  ];
  var DEFAULT_RETURN = 'workspace.html';
  var FOLLOW_UP_DAYS = 7;
  var STATUSES = ['referred', 'contacted', 'enrolled', 'completed', 'declined', 'unreachable'];

  /* Accepts only a bare page name from the allowlist, optionally with a #anchor. */
  function safeReturnPath(raw) {
    var s = String(raw || '').trim();
    var m = /^([a-z0-9-]+\.html)(#[a-z0-9-]{1,60})?$/.exec(s);
    if (!m) return DEFAULT_RETURN;
    if (RETURN_PAGES.indexOf(m[1]) === -1) return DEFAULT_RETURN;
    return m[1] + (m[2] || '');
  }

  /* A referral needs follow-up if it is still open and nobody has updated it for 7 days. */
  function needsFollowUp(referral, nowMs) {
    var open = referral.status === 'referred' || referral.status === 'contacted';
    if (!open) return false;
    var last = new Date(referral.updated_at || referral.referred_on).getTime();
    if (isNaN(last)) return false;
    var now = nowMs === undefined ? Date.now() : nowMs;
    return now - last > FOLLOW_UP_DAYS * 86400000;
  }

  /* Counts per status, with every status present (zero when none). */
  function countByStatus(referrals) {
    var out = {};
    STATUSES.forEach(function (s) { out[s] = 0; });
    referrals.forEach(function (r) { if (out.hasOwnProperty(r.status)) out[r.status] += 1; });
    return out;
  }

  /* Referrals grouped by program name, each with counts by status. Sorted by name. */
  function groupByProgram(referrals) {
    var map = {};
    referrals.forEach(function (r) {
      var key = r.program_name || 'Unnamed program';
      if (!map[key]) map[key] = { program: key, total: 0, byStatus: countByStatus([]) };
      map[key].total += 1;
      if (map[key].byStatus.hasOwnProperty(r.status)) map[key].byStatus[r.status] += 1;
    });
    return Object.keys(map).sort().map(function (k) { return map[k]; });
  }

  /* Referrals grouped under their status column, newest update first within each column. */
  function boardColumns(referrals) {
    return STATUSES.map(function (s) {
      var items = referrals.filter(function (r) { return r.status === s; })
        .sort(function (a, b) { return new Date(b.updated_at || 0) - new Date(a.updated_at || 0); });
      return { status: s, items: items };
    });
  }

  /* "#chat" or "#directory" opens that method. Anything else returns null. */
  function methodFromHash(hash) {
    var h = String(hash || '').replace(/^#/, '').toLowerCase();
    if (h === 'chat') return 'chat';
    if (h === 'directory') return 'directory';
    return null;
  }

  /* The results prompt shows instead of every program when the grid requires a choice of needs. */
  function shouldPromptForNeeds(needs, requireNeeds) {
    return !!requireNeeds && (!Array.isArray(needs) || needs.length === 0);
  }

  root.NavSite = {
    methodFromHash: methodFromHash,
    shouldPromptForNeeds: shouldPromptForNeeds,
    STATUSES: STATUSES,
    FOLLOW_UP_DAYS: FOLLOW_UP_DAYS,
    RETURN_PAGES: RETURN_PAGES,
    safeReturnPath: safeReturnPath,
    needsFollowUp: needsFollowUp,
    countByStatus: countByStatus,
    groupByProgram: groupByProgram,
    boardColumns: boardColumns
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.NavSite;
})(typeof window !== 'undefined' ? window : globalThis);
