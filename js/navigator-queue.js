/* My caseload: requests assigned to this navigator, in three tabs. Tap to call, then tap the outcome.
 * Youth requests and staff requests share one queue. The platform owner sees all and can reassign. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var O = window.NavOnboarding;
  var TABS = [['to_call', 'To call'], ['in_progress', 'In progress'], ['closed', 'Closed']];
  var AGE = { under_18: 'Under 18', '18_24': '18 to 24', unknown: 'Age not given' };
  var TYPE = { text: 'Text message', phone: 'Phone call', email: 'Email' };
  var OUTCOMES = [['reached', 'Reached'], ['voicemail', 'Left voicemail'], ['no_answer', 'No answer'], ['closed', 'Close request']];
  var state = { isAdmin: false, navigators: [], rows: [], tab: 'to_call' };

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
    if (/Request not found|permission|row-level/i.test(m)) return 'This request is not available to your account.';
    if (/Outcome must be/i.test(m)) return m;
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

  function list() {
    return A.client().from('navigator_requests')
      .select('id, first_name, contact_type, contact, age_range, status, assigned_to, created_at, source, org_name, need, attempts, last_outcome, last_called_at')
      .order('created_at', { ascending: true }).then(function (res) {
        if (res.error) throw res.error;
        return res.data || [];
      });
  }

  function logOutcome(id, outcome) {
    return A.client().rpc('log_navigator_call', { p_request: id, p_outcome: outcome }).then(function (res) {
      if (res.error) throw res.error;
    });
  }

  function reassign(id, navigatorId) {
    return A.client().rpc('assign_navigator_request', { p_request: id, p_navigator: navigatorId || null }).then(function (res) {
      if (res.error) throw res.error;
    });
  }

  function renderTabs(rows) {
    var box = $('[data-tabs]');
    box.innerHTML = '';
    TABS.forEach(function (t) {
      var count = rows.filter(function (r) { return O.tabFor(r.status) === t[0]; }).length;
      var btn = h('button', {
        class: 'btn btn-sm ' + (state.tab === t[0] ? 'btn-primary' : 'btn-ghost'),
        type: 'button',
        'aria-pressed': state.tab === t[0] ? 'true' : 'false',
        text: t[1] + ' (' + count + ')'
      });
      btn.addEventListener('click', function () { state.tab = t[0]; render(); });
      box.appendChild(btn);
    });
  }

  function card(r) {
    var isStaff = r.source === 'staff';
    var who = isStaff ? 'Staff request' : 'Youth request';
    var meta = [];
    if (isStaff) {
      if (r.org_name) meta.push('From ' + r.org_name);
      if (r.need) meta.push('Need: ' + r.need);
    } else {
      meta.push(AGE[r.age_range] || r.age_range);
    }
    meta.push('Reach by ' + (TYPE[r.contact_type] || r.contact_type) + ': ' + r.contact);
    if (r.attempts) meta.push('Calls tried: ' + r.attempts);
    if (r.last_outcome) meta.push('Last call: ' + O.outcomeLabel(r.last_outcome));

    var kids = [
      h('div', { class: 'muted', text: who + ' · requested ' + r.created_at.slice(0, 10) }),
      h('h3', { text: r.first_name }),
      h('p', { style: 'margin:0;font-size:16px', text: meta.join(' · ') })
    ];

    var actions = h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:6px' });
    var digits = String(r.contact || '').replace(/[^\d+]/g, '');
    if (r.contact_type !== 'email' && digits) {
      actions.appendChild(h('a', { class: 'btn btn-primary btn-sm', href: 'tel:' + digits, text: 'Call now' }));
    } else if (r.contact_type === 'email') {
      actions.appendChild(h('a', { class: 'btn btn-primary btn-sm', href: 'mailto:' + r.contact, text: 'Email' }));
    }
    OUTCOMES.forEach(function (o) {
      if (o[0] === 'closed' && r.status === 'closed') return;
      var b = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: o[1] });
      b.addEventListener('click', function () {
        b.disabled = true;
        logOutcome(r.id, o[0]).then(function () {
          say(o[0] === 'closed' ? 'Request closed.' : 'Saved: ' + o[1] + '.', false);
          return refresh();
        }, function (err) { say(friendly(err), true); }).then(function () { b.disabled = false; });
      });
      actions.appendChild(b);
    });
    kids.push(actions);

    if (state.isAdmin) {
      var pick = h('select', { class: 'field', 'aria-label': 'Assign to navigator' });
      pick.appendChild(h('option', { value: '', text: 'Unassigned' }));
      state.navigators.forEach(function (n) {
        var opt = h('option', { value: n.id, text: (n.first_name || 'Navigator') + (n.last_name ? ' ' + n.last_name : '') });
        if (n.id === r.assigned_to) opt.selected = true;
        pick.appendChild(opt);
      });
      var go = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Reassign' });
      go.addEventListener('click', function () {
        go.disabled = true;
        reassign(r.id, pick.value).then(function () { say('Reassigned.', false); return refresh(); },
          function (err) { say(friendly(err), true); }).then(function () { go.disabled = false; });
      });
      kids.push(h('div', { class: 'row', style: 'gap:8px;margin-top:6px' }, [pick, go]));
    }

    return h('div', { class: 'card' }, kids);
  }

  function render() {
    renderTabs(state.rows);
    var box = $('[data-queue]');
    box.innerHTML = '';
    var shown = state.rows.filter(function (r) { return O.tabFor(r.status) === state.tab; });
    if (!shown.length) {
      var empty = { to_call: 'Nobody waiting to be called right now.', in_progress: 'No calls in progress.', closed: 'No closed requests yet.' };
      box.appendChild(h('div', { class: 'card muted', text: empty[state.tab] }));
      return;
    }
    shown.forEach(function (r) { box.appendChild(card(r)); });
  }

  function refresh() {
    return list().then(function (rows) {
      state.rows = rows;
      render();
    });
  }

  /* Navigator's own switch: when paused, round-robin skips this navigator. */
  function loadAvailability(userId) {
    return A.client().from('profiles').select('accepting_requests').eq('id', userId).single().then(function (res) {
      if (res.error) throw res.error;
      var accepting = !!res.data.accepting_requests;
      var panel = $('[data-availability]');
      var btn = $('[data-availability-btn]');
      panel.hidden = false;
      $('[data-availability-text]').textContent = accepting
        ? 'You are accepting new requests. New requests come to you in turn.'
        : 'New requests are paused. You will not be given new requests until you resume.';
      btn.textContent = accepting ? 'Pause new requests' : 'Resume new requests';
      btn.onclick = function () {
        btn.disabled = true;
        A.client().rpc('set_my_availability', { p_accepting: !accepting }).then(function (r) {
          if (r.error) throw r.error;
          say(accepting ? 'New requests paused.' : 'You are accepting new requests.', false);
          return loadAvailability(userId);
        }).catch(function (err) { say(friendly(err), true); }).then(function () { btn.disabled = false; });
      };
    });
  }

  function init() {
    if (!A || !A.configured() || !A.client()) { show('signedout'); return; }
    A.session().then(function (s) {
      if (!s) { show('signedout'); return null; }
      return A.client().from('profiles').select('role').eq('id', s.user.id).single().then(function (p) {
        if (p.error || !p.data) { show('denied'); return null; }
        var role = p.data.role;
        if (role !== 'navigator' && role !== 'admin') { show('denied'); return null; }
        state.isAdmin = role === 'admin';
        show('app');
        var tasks = [refresh()];
        if (role === 'navigator') tasks.push(loadAvailability(s.user.id));
        if (state.isAdmin) {
          tasks.push(A.client().rpc('list_navigators').then(function (n) {
            if (n.error) throw n.error;
            state.navigators = n.data || [];
          }));
        }
        return Promise.all(tasks);
      });
    }).catch(function (err) {
      show('app');
      say(friendly(err), true);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
