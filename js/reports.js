/* Referral reports: aggregated counts (small groups hidden) and a logged client-level CSV export. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var R = window.NavRecords;

  function $(s) { return document.querySelector(s); }
  function show(name) {
    document.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== name; });
  }
  function say(text, isError) {
    var box = $('[data-msg-box]');
    box.hidden = false;
    box.textContent = text;
    box.style.background = isError ? '#ffe3e0' : '#ededff';
  }
  function friendly(err) {
    var m = (err && err.message) || '';
    if (/permission|row-level|not signed in/i.test(m)) return 'Your account does not have permission for that. Sign in again or ask your organization admin.';
    return 'Something went wrong. Try again.';
  }

  function isoDaysAgo(n) {
    var d = new Date();
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  }

  function run() {
    var from = $('#from').value;
    var to = $('#to').value;
    if (!from || !to) { say('Choose a start and end date.', true); return; }
    R.report(from, to).then(function (rows) {
      var body = $('[data-report-rows]');
      body.innerHTML = '';
      if (!rows.length) {
        var tr = document.createElement('tr');
        var td = document.createElement('td');
        td.colSpan = 4;
        td.className = 'muted';
        td.textContent = 'No referrals in this date range.';
        tr.appendChild(td);
        body.appendChild(tr);
        return;
      }
      rows.forEach(function (r) {
        var tr = document.createElement('tr');
        [r.program_name, r.status, r.outcome || '—', r.referrals === null ? 'Fewer than 5' : String(r.referrals)].forEach(function (text) {
          var td = document.createElement('td');
          td.textContent = text;
          tr.appendChild(td);
        });
        body.appendChild(tr);
      });
    }, function (err) { say(friendly(err), true); });
  }

  function exportClients() {
    var from = $('#from').value;
    var to = $('#to').value;
    if (!from || !to) { say('Choose a start and end date first.', true); return; }
    var c = R.client();
    R.logExport().then(function () {
      return c.from('referrals')
        .select('referred_on, program_name, status, outcome, clients(first_name, last_name, date_of_birth, sex)')
        .gte('referred_on', from).lte('referred_on', to)
        .order('referred_on', { ascending: true });
    }).then(function (res) {
      if (res.error) throw res.error;
      var rows = res.data.map(function (r) {
        var cl = r.clients || {};
        return {
          first_name: cl.first_name,
          last_name: cl.last_name,
          date_of_birth: cl.date_of_birth,
          sex: cl.sex,
          referred_on: r.referred_on,
          program_name: r.program_name,
          status: r.status,
          outcome: r.outcome
        };
      });
      var csv = R.toCsv(rows, [
        { key: 'first_name', label: 'First name' },
        { key: 'last_name', label: 'Last name' },
        { key: 'date_of_birth', label: 'Date of birth' },
        { key: 'sex', label: 'Sex' },
        { key: 'referred_on', label: 'Referred on' },
        { key: 'program_name', label: 'Program' },
        { key: 'status', label: 'Status' },
        { key: 'outcome', label: 'Outcome' }
      ]);
      var blob = new Blob([csv], { type: 'text/csv' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'referrals-' + from + '-to-' + to + '.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }).catch(function (err) { say(friendly(err), true); });
  }

  function init() {
    if (!A || !A.configured() || !A.client()) { show('signedout'); return; }
    A.session().then(function (s) {
      if (!s) { show('signedout'); return; }
      show('app');
      $('#from').value = isoDaysAgo(90);
      $('#to').value = isoDaysAgo(0);
      $('[data-run]').addEventListener('click', run);
      $('[data-export]').addEventListener('click', exportClients);
      run();
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
