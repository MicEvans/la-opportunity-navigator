/*
 * Shared site header and footer. Every page has <div id="site-header"></div> and <div id="site-footer"></div>.
 * The signed-out header shows at once; the signed-in menu replaces it after the session is checked.
 */
(function () {
  'use strict';

  // Staff workspace entry point. Points at the account page until workspace.html exists.
  var WORKSPACE = 'account.html';
  var PUBLIC_LINKS = [
    ['Find help', 'index.html'],
    ['Events', 'events.html'],
    ['About', 'about.html'],
    ['Text us', 'index.html#text']
  ];

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else e.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  function currentPage() {
    return (location.pathname.split('/').pop() || 'index.html');
  }

  function publicNav() {
    var here = currentPage();
    return h('nav', { class: 'site-nav', id: 'site-nav', 'aria-label': 'Main' }, PUBLIC_LINKS.map(function (l) {
      var page = l[1].split('#')[0];
      var current = page === here && l[1].indexOf('#') === -1;
      return h('a', { href: l[1], text: l[0], 'aria-current': current ? 'page' : null });
    }));
  }

  function header(profile) {
    var brand = h('a', { class: 'logo', href: 'index.html', 'aria-label': 'Dreamfree Navigator home' }, [
      h('img', { class: 'brand-img', src: 'img/dreamfree-logo.png', alt: 'Dreamfree Navigator', width: '220', height: '77' })
    ]);

    var menuBtn = h('button', { class: 'menu-btn', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'site-nav', text: 'Menu' });
    var right;

    if (!profile) {
      right = h('div', { class: 'top-right' }, [
        h('a', { class: 'btn btn-primary btn-sm', href: 'account.html', text: 'Sign in' })
      ]);
    } else {
      var initial = (profile.first_name || 'Y').charAt(0).toUpperCase();
      var acctBtn = h('button', { class: 'btn btn-ghost btn-sm account-btn', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'account-menu', 'aria-label': 'Your account menu' }, [
        h('span', { class: 'avatar-dot', 'aria-hidden': 'true', text: initial }),
        ' Account'
      ]);
      var items = [
        ['My clients', 'clients.html'],
        ['Saved programs', 'my-resources.html'],
        ['Reports', 'reports.html'],
        ['My profile', 'profile.html']
      ];
      if (profile.role === 'partner_staff' || profile.role === 'org_admin') items.push(['My events', 'events-manage.html']);
      if (profile.role === 'partner_staff' || profile.role === 'org_admin') items.push(['Incoming referrals', 'referrals-incoming.html']);
      if (profile.role === 'navigator' || profile.role === 'admin') items.push(['My caseload', 'navigator-queue.html']);
      if (['case_manager', 'school_social_worker', 'counselor', 'org_admin'].indexOf(profile.role) !== -1) items.push(['Talk to a navigator', 'refer-to-navigator.html']);
      if (profile.role === 'customer_success' || profile.role === 'admin') items.push(['Partner onboarding', 'customer-success.html']);
      items.push(['Staff help', 'staff-help.html']);
      if (profile.role === 'admin') items.push(['Review events', 'review-events.html']);
      if (profile.role === 'admin') items.push(['People and partners', 'admin-users.html']);
      var menu = h('div', { class: 'account-menu', id: 'account-menu', hidden: true, role: 'menu' },
        items.map(function (i) { return h('a', { href: i[1], role: 'menuitem', text: i[0] }); }).concat([
          h('button', { type: 'button', role: 'menuitem', class: 'signout-btn', 'data-signout': '', text: 'Sign out' })
        ]));
      var wrap = h('div', { class: 'account-wrap' }, [acctBtn, menu]);
      right = h('div', { class: 'top-right' }, [
        h('a', { class: 'btn btn-ghost btn-sm', href: WORKSPACE, text: 'My workspace' }),
        wrap
      ]);
      acctBtn.addEventListener('click', function () {
        var open = menu.hidden;
        menu.hidden = !open;
        acctBtn.setAttribute('aria-expanded', String(open));
      });
      menu.querySelector('[data-signout]').addEventListener('click', function () {
        window.NavAccount.signOut().then(function () { location.href = 'index.html'; });
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; acctBtn.setAttribute('aria-expanded', 'false'); acctBtn.focus(); }
      });
      document.addEventListener('click', function (e) {
        if (!menu.hidden && !wrap.contains(e.target)) { menu.hidden = true; acctBtn.setAttribute('aria-expanded', 'false'); }
      });
    }

    menuBtn.addEventListener('click', function () {
      var nav = document.getElementById('site-nav');
      var open = !nav.classList.contains('open');
      nav.classList.toggle('open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
    });

    var skip = h('a', { class: 'skip-link', href: '#main', text: 'Skip to content' });
    return h('header', { class: 'nav' }, [
      skip,
      h('div', { class: 'wrap' }, [brand, publicNav(), right, menuBtn])
    ]);
  }

  function renderHeader(profile) {
    var box = document.getElementById('site-header');
    if (!box) return;
    box.innerHTML = '';
    box.appendChild(header(profile));
  }

  function renderFooter() {
    var box = document.getElementById('site-footer');
    if (!box) return;
    box.innerHTML = '';
    box.appendChild(h('footer', null, [
      h('div', { class: 'wrap' }, [
        h('span', { text: '© Dreamfree Navigator · A DreamFreeNow partner tool' }),
        h('span', null, [
          h('a', { href: 'index.html', text: 'Find help' }), ' · ',
          h('a', { href: 'privacy-staff.html', text: 'Privacy' }), ' · ',
          h('a', { href: 'events.html', text: 'Events' })
        ])
      ])
    ]));
  }

  function init() {
    renderFooter();
    renderHeader(null);
    var A = window.NavAccount;
    if (!A || !A.configured || !A.configured() || !A.client()) return;
    A.session().then(function (s) {
      if (!s) return;
      return A.client().from('profiles').select('first_name, role').eq('id', s.user.id).single().then(function (r) {
        if (!r.error && r.data) renderHeader(r.data);
      });
    }).catch(function () { /* signed-out view stays */ });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
