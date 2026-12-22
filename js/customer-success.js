/* Customer success: add organizations, invite staff, and track onboarding.
 * Shows organization names, staff names and emails, and checklist steps only. Never client records. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var O = window.NavOnboarding;
  var CFG = window.NAV_CONFIG || {};
  var KIND_OPTIONS = [['partner', 'Partner organization'], ['cbo', 'Community-based organization (CBO)'], ['school', 'School district']];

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
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function friendly(err) {
    var m = (err && err.message) || '';
    if (/not signed in|Sign in first/i.test(m)) return 'Your sign-in expired. Sign in again.';
    if (/Only customer success|Unknown onboarding|Organization not found|does not fit|Kind must be|automatically/i.test(m)) return m;
    if (/Person not found/i.test(m)) return 'That person is no longer in the system.';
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

  /* ---------- Add an organization ---------- */
  function addOrgForm() {
    var kindSel = h('select', { class: 'field', id: 'co-kind', 'aria-label': 'Kind of organization' },
      KIND_OPTIONS.map(function (k) { return h('option', { value: k[0], text: k[1] }); }));
    var name = h('input', { class: 'field', type: 'text', maxlength: '120', id: 'co-name', 'aria-label': 'Organization name', placeholder: 'Organization name' });
    var btn = h('button', { class: 'btn btn-primary', type: 'button', text: 'Add organization' });
    btn.addEventListener('click', function () {
      if (!name.value.trim()) { say('Enter the organization name.', true); return; }
      btn.disabled = true;
      rpc('create_organization', { p_name: name.value.trim(), p_kind: kindSel.value }).then(function () {
        name.value = '';
        say('Organization added. Next, invite its staff from its card below.', false);
        return load();
      }, function (err) { say(friendly(err), true); }).then(function () { btn.disabled = false; });
    });
    return h('div', { class: 'card', style: 'display:grid;gap:10px;max-width:720px' }, [
      h('h2', { style: 'font-size:22px;margin:0', text: 'Add an organization' }),
      h('p', { class: 'muted', style: 'margin:0', text: 'Choose the kind. Partners are verified by Dreamfree before their staff can be invited as partner staff.' }),
      h('div', { class: 'row', style: 'align-items:center' }, [name, kindSel, btn])
    ]);
  }

  /* ---------- Invite staff (calls the invite-staff function as the signed-in person) ---------- */
  function inviteForm(org, onDone) {
    var kind = O.kindOf({ is_partner: org.is_partner, type: org.type });
    var roleSel = h('select', { class: 'field', 'aria-label': 'Role' },
      O.rolesFor(kind).map(function (r) { return h('option', { value: r[0], text: r[1] }); }));
    var first = h('input', { class: 'field', type: 'text', maxlength: '60', placeholder: 'First name', 'aria-label': 'First name' });
    var last = h('input', { class: 'field', type: 'text', maxlength: '60', placeholder: 'Last name', 'aria-label': 'Last name' });
    var email = h('input', { class: 'field', type: 'email', maxlength: '254', placeholder: 'Work email', 'aria-label': 'Work email' });
    var msg = h('p', { class: 'notice', role: 'status', hidden: true });
    var btn = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Send invitation' });

    var note = null;
    if (kind === 'partner' && !org.is_partner) {
      note = h('p', { class: 'notice', text: 'This partner is not verified yet. Dreamfree verifies partners before partner staff can be invited.' });
      btn.disabled = true;
    }

    btn.addEventListener('click', function () {
      msg.hidden = true;
      if (!first.value.trim() || !last.value.trim() || !email.value.trim()) {
        msg.hidden = false; msg.textContent = 'Enter first name, last name, and work email.'; return;
      }
      btn.disabled = true;
      A.session().then(function (s) {
        if (!s) throw new Error('not signed in');
        return fetch(CFG.supabaseUrl + '/functions/v1/invite-staff', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': CFG.supabaseKey,
            'Authorization': 'Bearer ' + s.access_token
          },
          body: JSON.stringify({
            email: email.value.trim(), first_name: first.value.trim(), last_name: last.value.trim(),
            org_id: org.id, role: roleSel.value
          })
        });
      }).then(function (res) {
        return res.json().then(function (body) {
          if (!res.ok) throw new Error(body.error || 'The invitation could not be sent.');
          return body;
        });
      }).then(function (body) {
        say(body.message || 'Invitation sent.', false);
        first.value = ''; last.value = ''; email.value = '';
        onDone();
      }, function (err) {
        // Messages from the invitation function are written for staff and contain no personal details.
        msg.hidden = false;
        msg.textContent = (err && err.message) || 'The invitation could not be sent.';
      }).then(function () { btn.disabled = !!note; });
    });

    return h('div', { class: 'card', style: 'display:grid;gap:8px;margin-top:10px;background:#fbfbff' }, [
      h('strong', { text: 'Invite a staff member' }),
      note,
      h('div', { class: 'row' }, [first, last]),
      h('div', { class: 'row' }, [email, roleSel, btn]),
      msg
    ]);
  }

  /* ---------- One organization card ---------- */
  function orgCard(o) {
    var kind = O.kindOf({ is_partner: o.is_partner, type: o.type });
    var checklist = h('div', { style: 'display:grid;gap:8px;margin-top:10px', hidden: true });
    var staff = h('div', { style: 'display:grid;gap:8px;margin-top:10px', hidden: true });
    var loadedChecklist = false;
    var loadedStaff = false;

    var checkBtn = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-expanded': 'false', text: 'Show onboarding' });
    var staffBtn = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-expanded': 'false', text: 'Show staff and invite' });

    function renderChecklist(steps) {
      checklist.innerHTML = '';
      checklist.appendChild(h('p', { class: 'muted', style: 'margin:0', text: 'Steps marked "automatic" fill in from the data. The others are ticked by hand.' }));
      steps.forEach(function (s) {
        if (s.automatic) {
          checklist.appendChild(h('div', { style: 'font-size:16px' }, [
            (s.done ? '✓ ' : '○ ') + s.label + ' ',
            h('span', { class: 'muted', text: s.done ? '(done automatically)' : '(automatic, not yet)' })
          ]));
          return;
        }
        var box = h('input', { type: 'checkbox', style: 'width:20px;height:20px' });
        box.checked = !!s.done;
        box.addEventListener('change', function () {
          box.disabled = true;
          rpc('set_onboarding_step', { p_org: o.id, p_step: s.step_key, p_done: box.checked }).then(function () {
            say('Saved.', false);
            return load();
          }, function (err) { box.checked = !box.checked; say(friendly(err), true); }).then(function () { box.disabled = false; });
        });
        checklist.appendChild(h('label', { style: 'display:flex;gap:10px;align-items:center;font-size:16px' }, [box, s.label]));
      });
    }

    function renderStaff(people) {
      staff.innerHTML = '';
      if (!people.length) {
        staff.appendChild(h('p', { class: 'muted', style: 'margin:0', text: 'No staff yet.' }));
      } else {
        people.forEach(function (p) {
          var roleLabel = (O.rolesFor(kind).filter(function (r) { return r[0] === p.role; })[0] || [null, p.role])[1];
          staff.appendChild(h('div', { style: 'font-size:16px' }, [
            h('strong', { text: ((p.first_name || '') + ' ' + (p.last_name || '')).trim() || '(name not set)' }),
            ' · ' + (roleLabel || p.role) + (p.email ? ' · ' + p.email : '')
          ]));
        });
      }
      staff.appendChild(inviteForm(o, function () { loadedStaff = false; loadStaff(); load(); }));
    }

    function loadStaff() {
      return rpc('list_org_staff', { p_org: o.id }).then(renderStaff);
    }

    checkBtn.addEventListener('click', function () {
      var open = checklist.hidden;
      checklist.hidden = !open;
      checkBtn.textContent = open ? 'Hide onboarding' : 'Show onboarding';
      checkBtn.setAttribute('aria-expanded', String(open));
      if (open && !loadedChecklist) {
        rpc('onboarding_for_org', { p_org: o.id }).then(function (steps) { loadedChecklist = true; renderChecklist(steps); },
          function (err) { say(friendly(err), true); });
      }
    });

    staffBtn.addEventListener('click', function () {
      var open = staff.hidden;
      staff.hidden = !open;
      staffBtn.textContent = open ? 'Hide staff and invite' : 'Show staff and invite';
      staffBtn.setAttribute('aria-expanded', String(open));
      if (open && !loadedStaff) {
        loadedStaff = true;
        loadStaff().catch(function (err) { loadedStaff = false; say(friendly(err), true); });
      }
    });

    var done = Number(o.steps_done) || 0;
    var total = Number(o.steps_total) || 0;
    var kindText = (O.KIND_LABELS[kind] || kind);
    return h('div', { class: 'card' }, [
      h('h3', { text: o.name }),
      h('p', { class: 'muted', text: kindText + (kind === 'partner' ? (o.is_partner ? ' · verified' : ' · waiting for Dreamfree verification') : '') + ' · staff: ' + o.staff_count + ' · client records: ' + (o.client_data_enabled ? 'on' : 'off') }),
      h('p', { style: 'margin:0', text: 'Onboarding: ' + done + ' of ' + total + ' steps done' }),
      h('div', { class: 'row', style: 'margin-top:8px' }, [checkBtn, staffBtn]),
      checklist,
      staff
    ]);
  }

  function load() {
    return rpc('customer_success_orgs', {}).then(function (orgs) {
      var box = $('[data-orgs]');
      box.innerHTML = '';
      box.appendChild(addOrgForm());
      if (!orgs || !orgs.length) {
        box.appendChild(h('div', { class: 'card muted', text: 'No organizations yet. Add the first one above.' }));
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
