/* Staff ask a navigator about a referral. Sends a first name, a need, and a callback number only. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var ROLES = ['case_manager', 'school_social_worker', 'counselor', 'org_admin'];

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
    if (/Enter the young person|Choose a need|callback phone|Too many requests|Only case managers/i.test(m)) return m;
    if (/not signed in/i.test(m)) return 'Your sign-in expired. Sign in again.';
    return 'We could not send your request. Try again in a few minutes, or email support@dreamfreenow.com.';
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

  function statusText(r) {
    if (r.status === 'closed') return 'Closed';
    if (r.last_outcome === 'reached' || r.status === 'contacted') return 'A navigator has spoken with you about this';
    if (r.attempts > 0) return 'A navigator is trying to reach you';
    return 'Waiting for a navigator to call you';
  }

  function renderMine(rows) {
    var box = $('[data-my-requests]');
    box.innerHTML = '';
    if (!rows.length) {
      box.appendChild(h('div', { class: 'card muted', text: 'You have not asked a navigator yet.' }));
      return;
    }
    rows.slice().reverse().forEach(function (r) {
      box.appendChild(h('div', { class: 'card' }, [
        h('strong', { text: r.first_name + ' · ' + r.need }),
        h('p', { class: 'muted', style: 'margin:6px 0 0', text: 'Sent ' + r.created_at.slice(0, 10) + ' · ' + statusText(r) })
      ]));
    });
  }

  function loadMine(userId) {
    return A.client().from('navigator_requests')
      .select('first_name, need, status, last_outcome, attempts, created_at')
      .eq('requested_by', userId).order('created_at', { ascending: true }).then(function (res) {
        if (res.error) throw res.error;
        renderMine(res.data || []);
      });
  }

  function init() {
    if (!A || !A.configured() || !A.client()) { show('signedout'); return; }
    A.session().then(function (s) {
      if (!s) { show('signedout'); return null; }
      return A.client().from('profiles').select('role, phone').eq('id', s.user.id).single().then(function (p) {
        if (p.error || !p.data || ROLES.indexOf(p.data.role) === -1) { show('denied'); return null; }
        show('app');
        if (p.data.phone) $('#ask-phone').value = p.data.phone;

        $('[data-form="ask"]').addEventListener('submit', function (e) {
          e.preventDefault();
          var btn = e.target.querySelector('button[type="submit"]');
          var first = $('#ask-first').value.trim();
          var phone = $('#ask-phone').value.trim();
          if (!first) { say('Enter the young person\'s first name.', true); return; }
          if (phone.replace(/\D/g, '').length < 10) { say('Enter your callback phone number.', true); return; }
          btn.disabled = true;
          A.client().rpc('submit_staff_request', { p_first_name: first, p_need: $('#ask-need').value, p_callback: phone })
            .then(function (res) {
              if (res.error) throw res.error;
              $('#ask-first').value = '';
              say('Thank you. A navigator will call you back at your number.', false);
              return loadMine(s.user.id);
            }).catch(function (err) { say(friendly(err), true); })
            .then(function () { btn.disabled = false; });
        });

        return loadMine(s.user.id);
      });
    }).catch(function (err) {
      show('app');
      say(friendly(err), true);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
