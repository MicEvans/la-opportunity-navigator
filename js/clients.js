/* My clients page: list, add (with authorization), referrals, status, and admin delete. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var R = window.NavRecords;
  var NL = window.NavListings;
  var state = { role: null, gate: false, clients: [], current: null, programs: [], partners: [] };

  function $(s) { return document.querySelector(s); }
  function $all(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }

  function show(name) {
    $all('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== name; });
  }

  function say(text, isError) {
    var box = $('[data-msg-box]');
    box.hidden = false;
    box.textContent = text;
    box.style.background = isError ? '#ffe3e0' : '#ededff';
  }

  function friendly(err) {
    var m = (err && err.message) || '';
    if (/row-level security|violates|permission denied/i.test(m)) return 'Your account does not have permission for that. Check that your organization is enabled, or ask your organization admin.';
    if (/authorization_confirmed|check constraint/i.test(m)) return 'Confirm that your agency or school district has authorized sharing before saving.';
    if (/not signed in/i.test(m)) return 'Your sign-in expired. Sign in again.';
    return 'Something went wrong. Try again. If it keeps happening, contact your Dreamfree Navigator contact.';
  }

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (attrs[k] === null || attrs[k] === undefined) return;
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  function ageText(dob) {
    var a = R.ageOn(dob);
    return isNaN(a) ? '' : String(a);
  }

  function renderClients(filter) {
    var rows = $('[data-client-rows]');
    rows.innerHTML = '';
    var q = (filter || '').trim().toLowerCase();
    var shown = state.clients.filter(function (c) {
      return !q || (c.first_name + ' ' + c.last_name).toLowerCase().indexOf(q) !== -1;
    });
    if (!shown.length) {
      rows.appendChild(h('tr', null, [h('td', { colspan: '4', class: 'muted', text: q ? 'No clients match that search.' : 'No clients yet. Add one using the form.' })]));
      return;
    }
    shown.forEach(function (c) {
      var minor = R.isMinor(c.date_of_birth);
      var open = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Open' });
      open.addEventListener('click', function () { openClient(c); });
      rows.appendChild(h('tr', null, [
        h('td', null, [h('strong', { text: c.first_name + ' ' + c.last_name }), minor ? h('span', { class: 'pill urgent', style: 'margin-left:8px', text: 'Under 18' }) : null]),
        h('td', { text: ageText(c.date_of_birth) }),
        h('td', { text: sexLabel(c.sex) }),
        h('td', null, [open])
      ]));
    });
  }

  function sexLabel(v) {
    return { female: 'Female', male: 'Male', another: 'Another', prefer_not_to_say: 'Prefer not to say' }[v] || 'Not recorded';
  }

  function statusOptions(current) {
    var values = ['referred', 'contacted', 'enrolled', 'completed', 'declined', 'unreachable'];
    var sel = h('select', { class: 'field', 'aria-label': 'Status' });
    values.forEach(function (v) {
      var o = h('option', { value: v, text: v });
      if (v === current) o.selected = true;
      sel.appendChild(o);
    });
    return sel;
  }

  function renderReferrals(list, receipts) {
    var rows = $('[data-referral-rows]');
    rows.innerHTML = '';
    if (!list.length) {
      rows.appendChild(h('tr', null, [h('td', { colspan: '6', class: 'muted', text: 'No referrals yet.' })]));
      return;
    }
    var byId = {};
    (receipts || []).forEach(function (x) { byId[x.referral_id] = x; });
    list.forEach(function (r) {
      var rec = byId[r.id];
      var partnerText = rec
        ? (rec.to_org_name + ': ' + R.receiptLabel(rec.status) + (rec.partner_note ? ' (' + rec.partner_note + ')' : ''))
        : '—';
      var sel = statusOptions(r.status);
      var outcome = h('input', { class: 'field', type: 'text', maxlength: '200', value: r.outcome || '', 'aria-label': 'Outcome', style: 'min-width:160px' });
      var save = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Save' });
      save.addEventListener('click', function () {
        save.disabled = true;
        R.updateReferral(r.id, { status: sel.value, outcome: outcome.value, note: r.note }).then(function () {
          say('Referral updated.', false);
          loadReferrals();
        }, function (err) { say(friendly(err), true); }).then(function () { save.disabled = false; });
      });
      rows.appendChild(h('tr', null, [
        h('td', { text: r.program_name }),
        h('td', { text: r.referred_on }),
        h('td', null, [sel]),
        h('td', null, [outcome]),
        h('td', { text: partnerText }),
        h('td', null, [save])
      ]));
    });
  }

  function loadReferrals() {
    if (!state.current) return Promise.resolve();
    return Promise.all([R.listReferrals(state.current.id), R.listReceipts()]).then(function (r) {
      renderReferrals(r[0], r[1]);
    });
  }

  function fillPartners() {
    var picker = $('[data-partner-picker]');
    picker.innerHTML = '';
    picker.appendChild(h('option', { value: '', text: 'No partner (program only)' }));
    state.partners.forEach(function (p) {
      picker.appendChild(h('option', { value: p.id, text: p.name }));
    });
  }

  function openClient(c) {
    state.current = c;
    $('[data-detail]').hidden = false;
    $('[data-detail-name]').textContent = c.first_name + ' ' + c.last_name;
    $('[data-detail-meta]').textContent = 'Age ' + ageText(c.date_of_birth) + ' · ' + sexLabel(c.sex) + (R.isMinor(c.date_of_birth) ? ' · Under 18' : '');
    $('[data-delete]').hidden = state.role !== 'org_admin';
    R.logView(c.id).catch(function () { say('Could not record this view. Try again.', true); });
    loadReferrals().catch(function (err) { say(friendly(err), true); });
    $('[data-detail]').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function loadClients() {
    return R.listClients().then(function (rows) {
      state.clients = rows;
      renderClients($('[data-search]').value);
    });
  }

  function fillPrograms() {
    var picker = $('[data-program-picker]');
    picker.innerHTML = '';
    picker.appendChild(h('option', { value: '', text: 'Choose a program' }));
    state.programs.forEach(function (p) {
      picker.appendChild(h('option', { value: p.id, text: p.name + ' · ' + (p.organization || '') }));
    });
  }

  function wireForms() {
    $('[data-form="add"]').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('[data-add-btn]');
      var first = $('#c-first').value.trim();
      var last = $('#c-last').value.trim();
      var dob = $('#c-dob').value;
      var sex = $('#c-sex').value;
      var auth = $('#c-auth').checked;
      if (!first || !last || !dob) { say('Enter first name, last name, and date of birth.', true); return; }
      if (!auth) { say('Confirm that your agency or school district has authorized sharing.', true); return; }
      btn.disabled = true;
      R.addClient({ first_name: first, last_name: last, date_of_birth: dob, sex: sex }).then(function () {
        e.target.reset();
        say('Client saved.', false);
        return loadClients();
      }, function (err) { say(friendly(err), true); }).then(function () { btn.disabled = false; });
    });

    $('#c-dob').addEventListener('input', function () {
      var minor = R.isMinor($('#c-dob').value);
      $('[data-minor]').hidden = !minor;
    });

    $('[data-form="referral"]').addEventListener('submit', function (e) {
      e.preventDefault();
      var id = $('#r-program').value;
      if (!id || !state.current) { say('Choose a program.', true); return; }
      var prog = state.programs.filter(function (p) { return p.id === id; })[0];
      R.addReferral(state.current.id, {
        program_id: id,
        program_name: prog.name,
        note: $('#r-note').value.trim(),
        to_org_id: $('#r-partner').value || null
      })
        .then(function () {
          e.target.reset();
          say('Referral added.', false);
          return loadReferrals();
        }, function (err) { say(friendly(err), true); });
    });

    $('[data-search]').addEventListener('input', function () { renderClients(this.value); });
    $('[data-close]').addEventListener('click', function () { $('[data-detail]').hidden = true; state.current = null; });

    $('[data-delete]').addEventListener('click', function () {
      if (!state.current) return;
      var name = state.current.first_name + ' ' + state.current.last_name;
      // Built-in confirmation: browser confirm dialogs are not available in every viewer.
      var typed = window.prompt('This permanently deletes ' + name + ' and all their referrals. Type DELETE to confirm.');
      if (typed !== 'DELETE') { say('Deletion cancelled.', false); return; }
      R.deleteClient(state.current.id).then(function () {
        $('[data-detail]').hidden = true;
        state.current = null;
        say('Client and referrals deleted. The deletion was recorded.', false);
        return loadClients();
      }, function (err) { say(friendly(err), true); });
    });

    $('[data-export]').addEventListener('click', function () {
      R.logExport().then(function () {
        var rows = state.clients.map(function (c) {
          return { first_name: c.first_name, last_name: c.last_name, date_of_birth: c.date_of_birth, sex: sexLabel(c.sex), added: (c.created_at || '').slice(0, 10) };
        });
        var csv = R.toCsv(rows, [
          { key: 'first_name', label: 'First name' },
          { key: 'last_name', label: 'Last name' },
          { key: 'date_of_birth', label: 'Date of birth' },
          { key: 'sex', label: 'Sex' },
          { key: 'added', label: 'Added' }
        ]);
        var blob = new Blob([csv], { type: 'text/csv' });
        var a = h('a', { href: URL.createObjectURL(blob), download: 'my-clients.csv' });
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, function (err) { say(friendly(err), true); });
    });
  }

  function init() {
    if (!A || !A.configured() || !A.client()) { show('signedout'); return; }
    A.session().then(function (s) {
      if (!s) { show('signedout'); return; }
      return Promise.all([R.me(), R.org(), NL.loadListings(), R.listPartnerOrgs()]).then(function (r) {
        var profile = r[0], org = r[1], listing = r[2];
        state.role = profile.role;
        state.gate = !!org.client_data_enabled;
        state.programs = listing.items;
        state.partners = r[3] || [];
        $('[data-org-line]').textContent = org.name + (state.gate ? '' : ' · records not yet enabled');
        $('[data-gate]').hidden = state.gate;
        $('[data-add-btn]').disabled = !state.gate;
        fillPrograms();
        fillPartners();
        show('app');
        wireForms();
        return loadClients();
      });
    }).catch(function (err) {
      show('app');
      say(friendly(err), true);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
