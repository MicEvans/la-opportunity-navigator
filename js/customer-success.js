/* Customer success: partner onboarding checklist. Shows organization names, counts, and steps only. */
(function () {
  'use strict';

  var A = window.NavAccount;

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
    if (/not signed in/i.test(m)) return 'Your sign-in expired. Sign in again.';
    if (/Only customer success|Unknown onboarding|Organization not found/i.test(m)) return m;
    return 'Something went wrong. Try again. If it keeps happening, contact support@dreamfreenow.com.';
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

  function rpc(name, args) {
    return A.client().rpc(name, args).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }

  function orgCard(o) {
    var detail = h('div', { style: 'display:grid;gap:8px;margin-top:12px' });
    var loaded = false;
    var toggle = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-expanded': 'false', text: 'Show onboarding steps' });

    function renderSteps(steps) {
      detail.innerHTML = '';
      detail.appendChild(h('p', { class: 'muted', style: 'margin:0', text: 'Checklist only. Ticking "Client records turned on" does not turn records on; the platform owner does that after the agreement is signed.' }));
      steps.forEach(function (s) {
        var box = h('input', { type: 'checkbox', style: 'width:20px;height:20px' });
        box.checked = !!s.done_at;
        box.addEventListener('change', function () {
          box.disabled = true;
          rpc('set_onboarding_step', { p_org: o.id, p_step: s.step_key, p_done: box.checked }).then(function () {
            say('Saved.', false);
            return load();
          }, function (err) {
            box.checked = !box.checked;
            say(friendly(err), true);
          }).then(function () { box.disabled = false; });
        });
        detail.appendChild(h('label', { style: 'display:flex;gap:10px;align-items:center;font-size:16px' }, [box, s.label]));
      });
    }

    toggle.addEventListener('click', function () {
      var open = detail.hidden === false;
      if (open) { detail.hidden = true; toggle.textContent = 'Show onboarding steps'; toggle.setAttribute('aria-expanded', 'false'); return; }
      toggle.setAttribute('aria-expanded', 'true');
      toggle.textContent = 'Hide onboarding steps';
      detail.hidden = false;
      if (loaded) return;
      rpc('onboarding_for_org', { p_org: o.id }).then(function (steps) {
        loaded = true;
        renderSteps(steps);
      }, function (err) { say(friendly(err), true); });
    });
    detail.hidden = true;

    var total = Number(o.steps_total) || 0;
    var done = Number(o.steps_done) || 0;
    return h('div', { class: 'card' }, [
      h('h3', { text: o.name }),
      h('p', { class: 'muted', text: (o.is_partner ? 'Verified partner' : 'Not a verified partner') + ' · ' + o.type.replace('_', ' ') + ' · staff accounts: ' + o.staff_count + ' · client records: ' + (o.client_data_enabled ? 'on' : 'off') + (o.agreement_signed_on ? ' · agreement signed ' + o.agreement_signed_on : '') }),
      h('p', { style: 'margin:0', text: 'Onboarding: ' + done + ' of ' + total + ' steps done' }),
      h('div', { class: 'row', style: 'margin-top:8px' }, [toggle]),
      detail
    ]);
  }

  function load() {
    return rpc('customer_success_orgs', {}).then(function (orgs) {
      var box = $('[data-orgs]');
      box.innerHTML = '';
      if (!orgs || !orgs.length) {
        box.appendChild(h('div', { class: 'card muted', text: 'No organizations yet.' }));
        return;
      }
      orgs.forEach(function (o) { box.appendChild(orgCard(o)); });
    });
  }

  function init() {
    if (!A || !A.configured() || !A.client()) { show('signedout'); return; }
    A.session().then(function (s) {
      if (!s) { show('signedout'); return null; }
      return A.client().from('profiles').select('role').eq('id', s.user.id).single().then(function (p) {
        if (p.error || !p.data || ['customer_success', 'admin'].indexOf(p.data.role) === -1) { show('denied'); return null; }
        show('app');
        return load();
      });
    }).catch(function (err) {
      show('app');
      say(friendly(err), true);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
