/*
 * Client records and referrals (Supabase). Used by clients.html, reports.html, profile.html.
 * The database enforces access (row-level security). These helpers only make the calls and
 * do simple checks for display. Nothing here is sent anywhere except the Supabase project.
 */
(function (root) {
  'use strict';

  var MIN_CELL = 5; // reports: groups smaller than this show no count

  /* ---------- Pure helpers (tested in tests/check-reports.js) ---------- */

  /* Whole years between a date of birth (YYYY-MM-DD) and a reference date. */
  function ageOn(dob, onDate) {
    var b = new Date(String(dob) + 'T00:00:00Z');
    var d = onDate ? new Date(onDate) : new Date();
    if (isNaN(b.getTime()) || isNaN(d.getTime())) return NaN;
    var age = d.getUTCFullYear() - b.getUTCFullYear();
    var m = d.getUTCMonth() - b.getUTCMonth();
    if (m < 0 || (m === 0 && d.getUTCDate() < b.getUTCDate())) age -= 1;
    return age;
  }

  function isMinor(dob, onDate) {
    var a = ageOn(dob, onDate);
    return !isNaN(a) && a < 18;
  }

  /* Report cell: the count, or null when the group is too small to show. */
  function reportCell(count) {
    return count >= MIN_CELL ? count : null;
  }

  /* CSV cell: quotes and commas escaped, and formula characters neutralized. */
  function csvCell(value) {
    var s = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCsv(rows, columns) {
    var head = columns.map(function (c) { return csvCell(c.label); }).join(',');
    var body = rows.map(function (r) {
      return columns.map(function (c) { return csvCell(r[c.key]); }).join(',');
    });
    return [head].concat(body).join('\r\n');
  }

  /* ---------- Supabase calls ---------- */
  function client() {
    return root.NavAccount && root.NavAccount.client ? root.NavAccount.client() : null;
  }

  function ok(res) {
    if (res.error) throw res.error;
    return res.data;
  }

  function me() {
    var c = client();
    return root.NavAccount.session().then(function (s) {
      if (!s) throw new Error('not signed in');
      return c.from('profiles').select('id, org_id, role, first_name, last_name, phone, title')
        .eq('id', s.user.id).single().then(ok);
    });
  }

  function org() {
    var c = client();
    return c.from('organizations').select('id, name, type, client_data_enabled').single().then(ok);
  }

  function updateProfile(fields) {
    var c = client();
    return root.NavAccount.session().then(function (s) {
      if (!s) throw new Error('not signed in');
      return c.from('profiles').update({
        first_name: fields.first_name,
        last_name: fields.last_name,
        phone: fields.phone,
        title: fields.title
      }).eq('id', s.user.id).then(ok);
    });
  }

  function listClients() {
    return client().from('clients')
      .select('id, first_name, last_name, date_of_birth, sex, authorized_at, created_at')
      .order('last_name', { ascending: true }).then(ok);
  }

  function addClient(c) {
    var db = client();
    return root.NavAccount.session().then(function (s) {
      if (!s) throw new Error('not signed in');
      return me().then(function (p) {
        return db.from('clients').insert({
          org_id: p.org_id,
          created_by: s.user.id,
          first_name: c.first_name,
          last_name: c.last_name,
          date_of_birth: c.date_of_birth,
          sex: c.sex || null,
          authorization_confirmed: true
        }).select('id').single().then(ok);
      });
    });
  }

  function listReferrals(clientId) {
    return client().from('referrals')
      .select('id, program_id, program_name, referred_on, status, outcome, note')
      .eq('client_id', clientId).order('referred_on', { ascending: false }).then(ok);
  }

  function addReferral(clientId, referral) {
    var db = client();
    return root.NavAccount.session().then(function (s) {
      if (!s) throw new Error('not signed in');
      return me().then(function (p) {
        return db.from('referrals').insert({
          client_id: clientId,
          org_id: p.org_id,
          referred_by: s.user.id,
          program_id: referral.program_id,
          program_name: referral.program_name,
          status: 'referred',
          note: referral.note || null,
          to_org_id: referral.to_org_id || null
        }).then(ok);
      });
    });
  }

  function updateReferral(id, fields) {
    return client().from('referrals').update({
      status: fields.status,
      outcome: fields.outcome || null,
      note: fields.note || null
    }).eq('id', id).then(ok);
  }

  /* Verified partner organizations a sender can choose (names only). */
  function listPartnerOrgs() {
    return client().rpc('list_partner_orgs').then(ok);
  }

  /* Sender side: the partner response for each referral this organization sent to a partner. */
  function listReceipts() {
    return client().from('referral_receipts')
      .select('referral_id, to_org_name, status, partner_note, confirmed_at').then(ok);
  }

  /* Partner side: referrals sent to my organization. Program and dates only, never client details. */
  function listIncoming() {
    return client().from('referral_receipts')
      .select('referral_id, from_org_name, program_name, referred_on, status, partner_note, confirmed_at')
      .order('referred_on', { ascending: false }).then(ok);
  }

  function confirmReferral(referralId, status, note) {
    return client().rpc('confirm_referral', { p_referral: referralId, p_status: status, p_note: note || null }).then(ok);
  }

  var RECEIPT_LABELS = {
    sent: 'Sent, not yet confirmed',
    received: 'Received',
    contacted: 'Contacted the young person',
    connected: 'Connected to services',
    unreachable: 'Could not reach'
  };

  function receiptLabel(status) {
    return RECEIPT_LABELS[status] || status;
  }

  function logView(clientId) {
    return client().rpc('log_client_view', { p_client: clientId }).then(ok);
  }

  function logExport() {
    return client().rpc('log_export').then(ok);
  }

  function deleteClient(clientId) {
    return client().rpc('delete_client', { p_client: clientId }).then(ok);
  }

  function report(from, to) {
    return client().rpc('report_referrals', { p_from: from, p_to: to }).then(ok);
  }

  root.NavRecords = {
    MIN_CELL: MIN_CELL,
    ageOn: ageOn,
    isMinor: isMinor,
    reportCell: reportCell,
    csvCell: csvCell,
    toCsv: toCsv,
    me: me,
    org: org,
    updateProfile: updateProfile,
    listClients: listClients,
    addClient: addClient,
    listReferrals: listReferrals,
    addReferral: addReferral,
    updateReferral: updateReferral,
    listPartnerOrgs: listPartnerOrgs,
    listReceipts: listReceipts,
    listIncoming: listIncoming,
    confirmReferral: confirmReferral,
    receiptLabel: receiptLabel,
    RECEIPT_LABELS: RECEIPT_LABELS,
    logView: logView,
    logExport: logExport,
    deleteClient: deleteClient,
    report: report
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.NavRecords;
})(typeof window !== 'undefined' ? window : globalThis);
