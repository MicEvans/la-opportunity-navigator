/* Incoming referrals for partner staff: confirm what happened to each referral sent to us. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var R = window.NavRecords;
  var CHOICES = ['received', 'contacted', 'connected', 'unreachable'];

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
    if (/row-level security|permission denied|not found/i.test(m)) return 'This referral is not available to your account.';
    if (/not signed in/i.test(m)) return 'Your sign-in expired. Sign in again.';
    if (/Status must be/i.test(m)) return 'Choose a status.';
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

  function render(list) {
    var box = $('[data-incoming-list]');
    box.innerHTML = '';
    if (!list.length) {
      box.appendChild(h('div', { class: 'card muted', text: 'No referrals have been sent to your organization yet.' }));
      return;
    }
    list.forEach(function (r) {
      var sel = h('select', { class: 'field', 'aria-label': 'Status' });
      CHOICES.forEach(function (v) {
        var o = h('option', { value: v, text: R.receiptLabel(v) });
        if (v === r.status) o.selected = true;
        sel.appendChild(o);
      });
      var note = h('input', { class: 'field', type: 'text', maxlength: '500', value: r.partner_note || '', 'aria-label': 'Note (no personal details)' });
      var save = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Save' });
      save.addEventListener('click', function () {
        save.disabled = true;
        R.confirmReferral(r.referral_id, sel.value, note.value.trim()).then(function () {
          say('Saved.', false);
          return load();
        }, function (err) { say(friendly(err), true); }).then(function () { save.disabled = false; });
      });
      box.appendChild(h('div', { class: 'card' }, [
        h('h3', { text: r.program_name }),
        h('p', { class: 'muted', text: 'From ' + r.from_org_name + ' · received ' + r.referred_on + (r.confirmed_at ? ' · last confirmed ' + r.confirmed_at.slice(0, 10) : ' · not yet confirmed') }),
        h('div', { style: 'display:grid;gap:10px;max-width:640px' }, [
          h('label', { text: 'What happened' }), sel,
          h('label', { text: 'Note (no personal details)' }), note,
          h('div', { class: 'row', style: 'margin-top:4px' }, [save])
        ])
      ]));
    });
  }

  function load() {
    return R.listIncoming().then(render);
  }

  function init() {
    if (!A || !A.configured() || !A.client()) { show('signedout'); return; }
    A.session().then(function (s) {
      if (!s) { show('signedout'); return null; }
      return R.me().then(function (p) {
        if (['partner_staff', 'org_admin'].indexOf(p.role) === -1) { show('notpartner'); return null; }
        return A.client().from('organizations').select('is_partner').eq('id', p.org_id).single().then(function (o) {
          if (o.error || !o.data || !o.data.is_partner) { show('notpartner'); return null; }
          show('app');
          return load();
        });
      });
    }).catch(function (err) {
      show('app');
      say(friendly(err), true);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
