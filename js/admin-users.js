/* Platform owner: verify partner organizations, set each person's role and organization,
 * and turn navigator availability on or off. All writes go through owner-only database functions. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var ROLES = [
    ['case_manager', 'Case manager'],
    ['school_social_worker', 'School social worker'],
    ['counselor', 'Counselor'],
    ['org_admin', 'Organization admin'],
    ['partner_staff', 'Partner staff'],
    ['navigator', 'Navigator'],
    ['customer_success', 'Customer success'],
    ['dreamfree_admin', 'Dreamfree admin'],
    ['pending', 'Pending approval'],
    ['admin', 'Platform owner']
  ];
  var state = { orgs: [], isOwner: false };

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
    if (/Only the platform owner/i.test(m)) return 'Only the platform owner can make this change.';
    if (/Only Dreamfree staff|Only the platform owner can change this person/i.test(m)) return 'Dreamfree admins can only approve people as partner staff. Ask the platform owner for other changes.';
    if (/cannot remove your own/i.test(m)) return 'You cannot remove your own owner role here.';
    if (/Partner staff need a verified/i.test(m)) return 'Partner staff must belong to a verified partner organization. Verify the organization first.';
    if (/Unknown role|Person not found|Organization not found|Navigator not found/i.test(m)) return m;
    if (/not signed in/i.test(m)) return 'Your sign-in expired. Sign in again.';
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

  function renderOrgs(orgs) {
    var rows = $('[data-org-rows]');
    rows.innerHTML = '';
    if (!orgs.length) {
      rows.appendChild(h('tr', null, [h('td', { colspan: '4', class: 'muted', text: 'No organizations yet.' })]));
      return;
    }
    orgs.forEach(function (o) {
      var toggle = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: o.is_partner ? 'Remove verification' : 'Verify partner' });
      toggle.addEventListener('click', function () {
        toggle.disabled = true;
        rpc('admin_set_partner', { p_org: o.id, p_is_partner: !o.is_partner }).then(function () {
          say(o.name + (o.is_partner ? ' is no longer a verified partner.' : ' is now a verified partner.'), false);
          return load();
        }, function (err) { say(friendly(err), true); }).then(function () { toggle.disabled = false; });
      });
      rows.appendChild(h('tr', null, [
        h('td', { text: o.name }),
        h('td', { text: o.type.replace('_', ' ') }),
        h('td', { text: o.is_partner ? 'Verified partner' + (o.partner_verified_on ? ' since ' + o.partner_verified_on : '') : 'Not a partner' }),
        h('td', null, [toggle])
      ]));
    });
  }

  function renderPeople(people) {
    var rows = $('[data-people-rows]');
    rows.innerHTML = '';
    if (!people.length) {
      rows.appendChild(h('tr', null, [h('td', { colspan: '5', class: 'muted', text: 'Nobody waiting for approval, and no partner staff yet.' })]));
      return;
    }
    people.forEach(function (p) {
      var roleSel = h('select', { class: 'field', 'aria-label': 'Role' });
      ROLES.forEach(function (r) {
        // Dreamfree admins can only approve people as partner staff. The owner sets any role.
        if (!state.isOwner && r[0] !== 'partner_staff' && r[0] !== p.role) return;
        var o = h('option', { value: r[0], text: r[1] });
        if (r[0] === p.role) o.selected = true;
        roleSel.appendChild(o);
      });
      if (!state.isOwner && p.role === 'pending') roleSel.value = 'pending';

      var orgSel = h('select', { class: 'field', 'aria-label': 'Organization' });
      orgSel.appendChild(h('option', { value: '', text: 'No organization' }));
      state.orgs.forEach(function (o) {
        if (!state.isOwner && !o.is_partner) return; // Dreamfree admins assign only verified partners
        var opt = h('option', { value: o.id, text: o.name + (o.is_partner ? ' (partner)' : '') });
        if (o.id === p.org_id) opt.selected = true;
        orgSel.appendChild(opt);
      });

      var avail = '—';
      var availBtn = null;
      if (p.role === 'navigator' && state.isOwner) {
        avail = p.accepting_requests ? 'Accepting' : 'Paused';
        availBtn = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: p.accepting_requests ? 'Pause requests' : 'Resume requests' });
        availBtn.addEventListener('click', function () {
          availBtn.disabled = true;
          rpc('admin_set_availability', { p_user: p.id, p_accepting: !p.accepting_requests }).then(function () {
            say('Availability updated.', false);
            return load();
          }, function (err) { say(friendly(err), true); }).then(function () { availBtn.disabled = false; });
        });
      }

      var save = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Save' });
      save.addEventListener('click', function () {
        save.disabled = true;
        rpc('admin_set_profile', { p_user: p.id, p_role: roleSel.value, p_org: orgSel.value || null }).then(function () {
          say('Saved for ' + ((p.first_name || '') + ' ' + (p.last_name || '')).trim() + '.', false);
          return load();
        }, function (err) { say(friendly(err), true); }).then(function () { save.disabled = false; });
      });

      var name = ((p.first_name || '') + ' ' + (p.last_name || '')).trim() || '(no name yet)';
      var detail = [];
      if (p.title) detail.push(p.title);
      if (p.requested_org_name) detail.push('Asked for: ' + p.requested_org_name);
      rows.appendChild(h('tr', null, [
        h('td', null, [h('strong', { text: name })].concat(detail.map(function (d) { return h('div', { class: 'muted', text: d }); }))),
        h('td', null, [roleSel]),
        h('td', null, [orgSel]),
        h('td', null, [h('div', { text: avail }), availBtn]),
        h('td', null, [save])
      ]));
    });
  }

  function load() {
    return Promise.all([rpc('admin_list_orgs', {}), rpc('admin_list_profiles', {})]).then(function (r) {
      state.orgs = r[0] || [];
      renderOrgs(state.orgs);
      renderPeople(r[1] || []);
    });
  }

  function init() {
    if (!A || !A.configured() || !A.client()) { show('signedout'); return; }
    A.session().then(function (s) {
      if (!s) { show('signedout'); return null; }
      return A.client().from('profiles').select('role').eq('id', s.user.id).single().then(function (p) {
        if (p.error || !p.data || ['admin', 'dreamfree_admin'].indexOf(p.data.role) === -1) { show('denied'); return null; }
        state.isOwner = p.data.role === 'admin';
        if (!state.isOwner) $all('[data-owner-only]').forEach(function (el) { el.hidden = true; });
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
