/* Navigator queue: youth requests assigned to this navigator. The platform owner sees all and can reassign. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var STATUSES = ['assigned', 'contacted', 'closed'];
  var AGE = { under_18: 'Under 18', '18_24': '18 to 24' };
  var TYPE = { text: 'Text message', phone: 'Phone call', email: 'Email' };
  var state = { isAdmin: false, navigators: [] };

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

  function load() {
    return NAVQ.list().then(render);
  }

  var NAVQ = {
    list: function () {
      return A.client().from('navigator_requests')
        .select('id, first_name, contact_type, contact, age_range, status, assigned_to, created_at')
        .order('created_at', { ascending: true }).then(function (res) {
          if (res.error) throw res.error;
          return res.data;
        });
    },
    setStatus: function (id, status) {
      return A.client().rpc('update_navigator_request', { p_request: id, p_status: status }).then(function (res) {
        if (res.error) throw res.error;
      });
    },
    reassign: function (id, navigatorId) {
      return A.client().rpc('assign_navigator_request', { p_request: id, p_navigator: navigatorId || null }).then(function (res) {
        if (res.error) throw res.error;
      });
    }
  };

  function render(list) {
    var box = $('[data-queue]');
    box.innerHTML = '';
    if (!list.length) {
      box.appendChild(h('div', { class: 'card muted', text: 'No requests assigned to you right now.' }));
      return;
    }
    list.forEach(function (r) {
      var statusSel = h('select', { class: 'field', 'aria-label': 'Status' });
      // 'new' is set by the system only; navigators choose from these.
      STATUSES.forEach(function (v) {
        var o = h('option', { value: v, text: v });
        if (v === r.status) o.selected = true;
        statusSel.appendChild(o);
      });
      var save = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Save status' });
      save.addEventListener('click', function () {
        save.disabled = true;
        NAVQ.setStatus(r.id, statusSel.value).then(function () {
          say('Saved.', false);
          return load();
        }, function (err) { say(friendly(err), true); }).then(function () { save.disabled = false; });
      });

      var kids = [
        h('h3', { text: r.first_name + ' · ' + (AGE[r.age_range] || r.age_range) }),
        h('p', { class: 'muted', text: 'Reach by ' + (TYPE[r.contact_type] || r.contact_type) + ': ' + r.contact + ' · requested ' + r.created_at.slice(0, 10) + ' · status ' + r.status }),
        h('div', { style: 'display:grid;gap:10px;max-width:520px' }, [h('label', { text: 'Status' }), statusSel, h('div', { class: 'row' }, [save])])
      ];

      if (state.isAdmin) {
        var pick = h('select', { class: 'field', 'aria-label': 'Assign to navigator' });
        pick.appendChild(h('option', { value: '', text: 'Unassigned' }));
        state.navigators.forEach(function (n) {
          var o = h('option', { value: n.id, text: (n.first_name || 'Navigator') + (n.last_name ? ' ' + n.last_name : '') });
          if (n.id === r.assigned_to) o.selected = true;
          pick.appendChild(o);
        });
        var reassign = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Reassign' });
        reassign.addEventListener('click', function () {
          reassign.disabled = true;
          NAVQ.reassign(r.id, pick.value).then(function () {
            say('Reassigned.', false);
            return load();
          }, function (err) { say(friendly(err), true); }).then(function () { reassign.disabled = false; });
        });
        kids.push(h('div', { style: 'display:grid;gap:10px;max-width:520px' }, [h('label', { text: 'Assigned to' }), pick, h('div', { class: 'row' }, [reassign])]));
      }

      box.appendChild(h('div', { class: 'card' }, kids));
    });
  }

  /* Navigator's own switch: when paused, round-robin skips this navigator. */
  function loadAvailability(userId) {
    return A.client().from('profiles').select('accepting_requests').eq('id', userId).single().then(function (res) {
      if (res.error) throw res.error;
      var accepting = !!res.data.accepting_requests;
      var card = $('[data-availability]');
      var btn = $('[data-availability-btn]');
      card.hidden = false;
      $('[data-availability-text]').textContent = accepting
        ? 'You are accepting new requests. New youth requests come to you in turn.'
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
        var tasks = [load()];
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
