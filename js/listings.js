/*
 * Dreamfree Navigator: listings loader, filters, and renderers.
 * Plain JavaScript, no dependencies. Listing text is inserted with textContent,
 * never as HTML, so a bad cell in the sheet cannot inject markup.
 *
 * Page setup: set <body data-page="youth|case|school|navigator"> and add the elements
 * named in initPage() below. Nothing about a person is stored. Favorites and the
 * referral/family list hold program ids only, in this browser.
 */
(function (root) {
  'use strict';

  var CFG = root.NAV_CONFIG || {};
  var STR = (root.NAV_STRINGS && root.NAV_STRINGS.en) || {};
  var CACHE_KEY = 'nav-listings-cache-v1';
  var FAV_KEY = 'nav-favorites-v1';
  var REQUIRED = ['id', 'name', 'organization', 'need_category', 'status', 'source_url', 'last_verified'];
  var NEED_COLORS = { Food: 'food', Housing: 'housing', 'Mental health': 'mental', Transportation: 'transport', Workforce: 'workforce' };
  var PILL = { crisis: 'crisis', urgent: 'urgent', planning: 'plan' };
  var COST_RANK = { free: 0, low: 1, paid: 2 };

  function t(key) { return STR[key] || key; }

  /* ---------- CSV parsing (quoted fields, commas and line breaks inside quotes) ---------- */
  function parseCSV(text) {
    var rows = [], row = [], field = '', i = 0, quoted = false;
    text = String(text || '').replace(/^﻿/, '');
    while (i < text.length) {
      var c = text.charAt(i);
      if (quoted) {
        if (c === '"') {
          if (text.charAt(i + 1) === '"') { field += '"'; i++; } else { quoted = false; }
        } else {
          field += c;
        }
      } else if (c === '"') {
        quoted = true;
      } else if (c === ',') {
        row.push(field); field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text.charAt(i + 1) === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else {
        field += c;
      }
      i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    rows = rows.filter(function (r) { return r.some(function (v) { return v.trim() !== ''; }); });
    if (!rows.length) return [];
    var head = rows.shift().map(function (h) { return h.trim(); });
    return rows.map(function (r) {
      var o = {};
      head.forEach(function (k, idx) { o[k] = (r[idx] || '').trim(); });
      return o;
    });
  }

  function splitList(s) {
    return String(s || '').split(/[;,]/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  function toListing(o) {
    return {
      id: o.id,
      name: o.name,
      organization: o.organization,
      description: o.description_plain,
      need: o.need_category,
      subType: o.sub_type,
      urgency: (o.urgency || '').toLowerCase(),
      ageMin: parseInt(o.age_min, 10),
      ageMax: parseInt(o.age_max, 10),
      area: o.service_area,
      zips: splitList(o.zip_codes),
      eligibility: o.eligibility_notes,
      documents: o.documents_needed,
      cost: (o.cost || '').toLowerCase(),
      phone: o.phone,
      website: o.website,
      hours: o.hours,
      walkIn: (o.walk_in || '').toLowerCase() === 'yes',
      sourceUrl: o.source_url,
      lastVerified: o.last_verified,
      status: (o.status || '').toLowerCase()
    };
  }

  /* Returns a list of problems. An empty list means the row can be shown. */
  function validateRow(o) {
    var problems = [];
    REQUIRED.forEach(function (k) { if (!o[k]) problems.push('missing ' + k); });
    if (o.last_verified && isNaN(new Date(o.last_verified).getTime())) problems.push('last_verified is not a date');
    if (o.source_url && !/^https?:\/\//i.test(o.source_url)) problems.push('source_url must start with http or https');
    return problems;
  }

  /* ---------- Loading, caching, and fallbacks ---------- */
  function fetchText(url) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : null;
    return fetch(url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (txt) { if (timer) clearTimeout(timer); return txt; },
            function (err) { if (timer) clearTimeout(timer); throw err; });
  }

  function readCache() {
    try {
      var v = localStorage.getItem(CACHE_KEY);
      return v ? JSON.parse(v) : null;
    } catch (e) { return null; }
  }

  function writeCache(csv) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: new Date().toISOString(), csv: csv })); } catch (e) { /* storage full or blocked */ }
  }

  /* Resolves to { items, source: 'live'|'cache'|'sample'|'none', skipped } */
  function loadListings() {
    var live = CFG.sheetCsvUrl
      ? fetchText(CFG.sheetCsvUrl).then(function (csv) { writeCache(csv); return { csv: csv, source: 'live' }; })
      : Promise.reject(new Error('no sheet configured'));

    return live
      .catch(function () {
        var c = readCache();
        if (c && c.csv) return { csv: c.csv, source: 'cache' };
        if (CFG.sheetCsvUrl) return { csv: '', source: 'none' }; // a sheet is set but unreachable: do not show sample data
        return fetchText(CFG.sampleCsvUrl || 'data/sample-listings.csv')
          .then(function (csv) { return { csv: csv, source: 'sample' }; });
      })
      .catch(function () { return { csv: '', source: 'none' }; })
      .then(function (res) {
        var skipped = [];
        var items = parseCSV(res.csv)
          .filter(function (o) { return (o.status || '').toLowerCase() === 'active'; })
          .filter(function (o) {
            var problems = validateRow(o);
            if (problems.length) { skipped.push({ id: o.id || '(no id)', problems: problems }); return false; }
            return true;
          })
          .map(toListing);
        if (skipped.length && root.console) console.warn('Listings hidden because of missing data:', skipped);
        return { items: items, source: res.source, skipped: skipped };
      });
  }

  /* ---------- Filtering and sorting ---------- */
  function daysSince(dateStr) {
    var d = new Date(dateStr);
    if (isNaN(d.getTime())) return Infinity;
    return (Date.now() - d.getTime()) / 86400000;
  }
  function isStale(it) { return daysSince(it.lastVerified) > (CFG.staleDays || 90); }

  function matches(it, f) {
    if (f.q) {
      var hay = [it.name, it.organization, it.description, it.subType].join(' ').toLowerCase();
      if (hay.indexOf(f.q.toLowerCase()) === -1) return false;
    }
    if (f.need && it.need !== f.need) return false;
    if (f.needs && f.needs.length && f.needs.indexOf(it.need) === -1) return false;
    if (f.todayOnly && it.urgency !== 'crisis' && it.urgency !== 'urgent') return false;
    if (f.age) {
      var a = parseInt(f.age, 10);
      if (!isNaN(it.ageMin) && a < it.ageMin) return false;
      if (!isNaN(it.ageMax) && a > it.ageMax) return false;
    }
    var countywide = /county/i.test(it.area || '');
    if (f.area && !countywide && (it.area || '').toLowerCase().indexOf(f.area.toLowerCase()) === -1) return false;
    if (f.zip && !countywide && it.zips.indexOf(f.zip) === -1) return false;
    if (f.freeOnly && it.cost !== 'free') return false;
    return true;
  }

  /* Free options first, then low cost, then paid. Order within a group is kept. */
  function sortFreeFirst(items) {
    return items.map(function (it, idx) { return { it: it, idx: idx }; })
      .sort(function (a, b) {
        var ra = COST_RANK[a.it.cost] !== undefined ? COST_RANK[a.it.cost] : 3;
        var rb = COST_RANK[b.it.cost] !== undefined ? COST_RANK[b.it.cost] : 3;
        return ra !== rb ? ra - rb : a.idx - b.idx;
      })
      .map(function (x) { return x.it; });
  }

  /* ---------- Small DOM helper (text is always set with textContent) ---------- */
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined) return;
        if (k === 'text') e.textContent = v;
        else if (k === 'class') e.className = v;
        else e.setAttribute(k, v);
      });
    }
    (kids || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return e;
  }

  function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : null; }
  function telHref(p) { var d = String(p || '').replace(/[^\d+]/g, ''); return d ? 'tel:' + d : null; }
  function fmtDate(d) {
    var dt = new Date(d);
    if (isNaN(dt.getTime())) return d || '';
    return dt.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
  }
  function ageText(it) {
    if (isNaN(it.ageMin) && isNaN(it.ageMax)) return 'All ages';
    return (isNaN(it.ageMin) ? '' : it.ageMin) + (isNaN(it.ageMax) ? '+' : '-' + it.ageMax);
  }
  function urgencyLabel(u) {
    if (u === 'crisis') return t('needsToday');
    if (u === 'urgent') return t('urgent');
    return t('planning');
  }

  /* ---------- Favorites (localStorage, wrapped in try/catch) ---------- */
  function getFavs() {
    try { return JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch (e) { return []; }
  }
  function setFavs(list) {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(list)); } catch (e) { /* storage blocked */ }
  }

  /* ---------- Referral / family list kept for this browser tab (session storage, ids only) ---------- */
  function readListIds(key) {
    try { return JSON.parse(sessionStorage.getItem(key) || '[]'); } catch (e) { return []; }
  }
  function writeListIds(key, ids) {
    try { sessionStorage.setItem(key, JSON.stringify(ids)); } catch (e) { /* storage blocked */ }
  }

  function saveBtn(it) {
    var saved = getFavs().indexOf(it.id) !== -1;
    var b = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-pressed': String(saved), text: saved ? t('saved') : t('save') });
    b.addEventListener('click', function () {
      var favs = getFavs();
      var i = favs.indexOf(it.id);
      if (i === -1) favs.push(it.id); else favs.splice(i, 1);
      setFavs(favs);
      var on = favs.indexOf(it.id) !== -1;
      b.textContent = on ? t('saved') : t('save');
      b.setAttribute('aria-pressed', String(on));
    });
    return b;
  }

  function addBtn(it, label, ctx) {
    var added = ctx.has(it);
    var b = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: added ? t('added') : label, disabled: added ? 'disabled' : null });
    b.addEventListener('click', function () { ctx.onAdd(it); });
    return b;
  }

  /* Where a "Talk to a Navigator" link goes on each page */
  function navigatorHref(mode) {
    return mode === 'youth' ? '#navigator' : '#handoff';
  }

  /* ---------- Renderers ---------- */
  function card(it, mode, ctx) {
    var color = 'var(--' + (NEED_COLORS[it.need] || 'brand') + ')';
    var kids = [h('h3', { text: it.name })];
    if (it.description) kids.push(h('p', { class: 'muted', style: 'margin:0', text: it.description }));

    var tags = [it.need, it.cost === 'free' ? t('free') : (it.cost || null), it.walkIn ? t('walkIn') : null].filter(Boolean);
    kids.push(h('div', { class: 'tags' }, tags.map(function (x) { return h('span', { class: 'tag', style: '--c:' + color, text: x }); })));

    if (it.hours) kids.push(h('p', { class: 'muted', style: 'font-size:14px;margin:0', text: t('hours') + ': ' + it.hours }));
    if (it.eligibility) kids.push(h('p', { class: 'muted', style: 'font-size:14px;margin:0', text: it.eligibility }));

    var src = safeUrl(it.sourceUrl);
    var srcNode = src ? h('a', { href: src, target: '_blank', rel: 'noopener noreferrer', text: it.organization }) : h('span', { text: it.organization });
    kids.push(h('p', { class: 'verified' }, [t('source') + ': ', srcNode, ' · ' + t('checked') + ' ' + fmtDate(it.lastVerified)]));

    if (isStale(it)) kids.push(h('p', { class: 'notice', style: 'font-size:13px', text: t('staleWarning') + ' ' + t('checked') + ' ' + fmtDate(it.lastVerified) + '.' }));

    var actions = [];
    var tel = telHref(it.phone);
    if (tel) actions.push(h('a', { class: 'btn btn-primary btn-sm', href: tel, text: t('call') }));
    var web = safeUrl(it.website);
    if (web) actions.push(h('a', { class: 'btn btn-ghost btn-sm', href: web, target: '_blank', rel: 'noopener noreferrer', text: t('website') }));
    if (mode === 'youth') {
      actions.push(h('a', { class: 'btn btn-accent btn-sm', href: navigatorHref(mode), text: t('askNavigator') }));
      actions.push(saveBtn(it));
    }
    if (mode === 'school') actions.push(addBtn(it, t('addFamily'), ctx));
    kids.push(h('div', { class: 'row' }, actions));

    return h('article', { class: 'card res', style: '--c:' + color }, kids);
  }

  /* Shown when a search returns nothing: the next step is always a person */
  function noMatchesNode(mode) {
    return h('div', { class: 'card', style: 'grid-column:1/-1' }, [
      h('p', { text: t('noMatches') }),
      h('a', { class: 'btn btn-accent btn-sm', href: navigatorHref(mode), text: t('askNavigator') })
    ]);
  }

  /* Shown before any need is chosen, when the grid requires one. */
  function renderNeedsPrompt(container, onShowAll) {
    container.innerHTML = '';
    var all = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Show everything' });
    all.addEventListener('click', onShowAll);
    container.appendChild(h('div', { class: 'card', style: 'grid-column:1/-1' }, [
      h('h3', { text: 'Choose a need to see matches' }),
      h('p', { class: 'muted', style: 'margin:0', text: 'Tap one or more needs above. Or show every program.' }),
      h('div', { class: 'row' }, [all])
    ]));
  }

  /* Several needs selected: one heading per need, with its own matches. */
  function renderGrouped(container, needs, f, all, mode, ctx) {
    container.innerHTML = '';
    needs.forEach(function (need) {
      var f2 = Object.assign({}, f, { needs: [need] });
      var items = sortFreeFirst(all.filter(function (it) { return matches(it, f2); }));
      var label = need + ' · ' + items.length + (items.length === 1 ? ' program' : ' programs');
      container.appendChild(h('h3', { style: 'grid-column:1/-1;margin:14px 0 0', text: label }));
      if (!items.length) { container.appendChild(noMatchesNode(mode)); return; }
      items.forEach(function (it) { container.appendChild(card(it, mode, ctx)); });
    });
  }

  function renderCards(container, items, mode, ctx) {
    container.innerHTML = '';
    if (!items.length) { container.appendChild(noMatchesNode(mode)); return; }
    items.forEach(function (it) { container.appendChild(card(it, mode, ctx)); });
  }

  function renderRows(tbody, items, ctx) {
    tbody.innerHTML = '';
    if (!items.length) {
      tbody.appendChild(h('tr', null, [h('td', { colspan: '6' }, [
        h('p', { class: 'muted', text: t('noMatches') }),
        h('a', { class: 'btn btn-accent btn-sm', href: '#handoff', text: t('askNavigator') })
      ])]));
      return;
    }
    items.forEach(function (it) {
      var stale = isStale(it) ? ' (' + t('staleWarning') + ')' : '';
      tbody.appendChild(h('tr', null, [
        h('td', null, [h('strong', { text: it.name }), h('br'), h('span', { class: 'muted', text: it.organization })]),
        h('td', { text: it.need }),
        h('td', { text: ageText(it) + ' · ' + (it.area || '') }),
        h('td', null, [h('span', { class: 'pill ' + (PILL[it.urgency] || 'plan'), text: urgencyLabel(it.urgency) })]),
        h('td', { text: fmtDate(it.lastVerified) + stale }),
        h('td', null, [addBtn(it, t('addReferral'), ctx), accountBtn(it, ctx)])
      ]));
    });
  }

  /* Signed-in case managers get a "Save to my resources" button. ctx.account is null when signed out. */
  function accountBtn(it, ctx) {
    if (!ctx.account) return null;
    var on = Object.prototype.hasOwnProperty.call(ctx.account.saved, it.id);
    var b = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'aria-pressed': String(on),
      text: on ? t('savedToAccount') : t('saveToAccount') });
    b.addEventListener('click', function () { ctx.account.toggle(it, b); });
    return b;
  }

  function renderList(ol, list) {
    if (!ol) return;
    ol.innerHTML = '';
    if (!list.length) { ol.appendChild(h('li', { class: 'muted', text: t('emptyList') })); return; }
    list.forEach(function (it) {
      var parts = [it.organization, it.area,
        it.phone ? t('call') + ': ' + it.phone : null,
        it.documents ? t('documents') + ': ' + it.documents : null,
        it.hours ? t('hours') + ': ' + it.hours : null].filter(Boolean);
      ol.appendChild(h('li', { style: 'margin-bottom:8px' }, [h('b', { text: it.name }), ' · ' + parts.join(' · ')]));
    });
  }

  /* ---------- Page wiring ---------- */
  function $(sel) { return document.querySelector(sel); }
  function $all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function showStatus(node, source) {
    if (!node) return;
    if (source === 'none') { node.textContent = t('unavailable'); node.hidden = false; }
    else if (source === 'sample') { node.textContent = t('exampleNote'); node.hidden = false; }
    else { node.hidden = true; }
  }

  function printList(list) {
    renderList($('[data-print-list]'), list);
    document.body.classList.add('printing');
    root.addEventListener('afterprint', function done() {
      document.body.classList.remove('printing');
      root.removeEventListener('afterprint', done);
    });
    root.print();
  }

  function initPage() {
    var page = document.body && document.body.getAttribute('data-page');
    if (!page) return;
    var LIST_KEY = 'nav-list-' + page;

    var ui = {
      q: $('[data-filter="q"]'),
      need: $('[data-filter="need"]'),
      age: $('[data-filter="age"]'),
      area: $('[data-filter="area"]'),
      zip: $('[data-filter="zip"]'),
      free: $('[data-filter="free"]'),
      grid: $('[data-results]'),
      table: $('[data-results-table]'),
      status: $('[data-status]'),
      list: $('[data-list]'),
      print: $('[data-print]'),
      today: $('[data-today]'),
      consent: $('[data-consent]'),
      send: $('[data-send]'),
      sendNote: $('[data-send-note]')
    };
    var state = { items: [], list: [], today: false, needs: [] };

    function filters() {
      return {
        q: ui.q ? ui.q.value.trim() : '',
        need: ui.need ? ui.need.value : '',
        age: ui.age ? ui.age.value : '',
        area: ui.area ? ui.area.value : '',
        zip: ui.zip ? ui.zip.value.trim() : '',
        freeOnly: !!(ui.free && ui.free.checked),
        todayOnly: state.today,
        needs: state.needs
      };
    }

    var ctx = {
      has: function (it) { return state.list.some(function (x) { return x.id === it.id; }); },
      onAdd: function (it) {
        if (ctx.has(it)) return;
        state.list.push(it);
        writeListIds(LIST_KEY, state.list.map(function (x) { return x.id; }));
        renderList(ui.list, state.list);
        draw();
      }
    };

    /* Saves or removes a program in the signed-in person's account (Supabase). */
    function toggleAccount(it, btn) {
      var account = ctx.account;
      if (!account || !root.NavAccount) return;
      var on = Object.prototype.hasOwnProperty.call(account.saved, it.id);
      btn.disabled = true;
      var job = on ? root.NavAccount.unsave(it.id) : root.NavAccount.save(it.id);
      job.then(function () {
        if (on) delete account.saved[it.id]; else account.saved[it.id] = '';
        draw();
      }, function () {
        btn.disabled = false;
        if (ui.status) { ui.status.hidden = false; ui.status.textContent = t('accountError'); }
      });
    }

    function draw() {
      var f = filters();
      var shown = sortFreeFirst(state.items.filter(function (it) { return matches(it, f); }));
      var needsFirst = ui.grid && root.NavSite && root.NavSite.shouldPromptForNeeds
        && root.NavSite.shouldPromptForNeeds(state.needs, ui.grid.hasAttribute('data-require-needs'));
      if (needsFirst) renderNeedsPrompt(ui.grid, function () { ui.grid.removeAttribute('data-require-needs'); draw(); });
      else if (ui.grid && state.needs.length > 1) renderGrouped(ui.grid, state.needs, f, state.items, page, ctx);
      else if (ui.grid) renderCards(ui.grid, shown, page, ctx);
      if (ui.table) renderRows(ui.table, shown, ctx);
    }

    ['q', 'need', 'age', 'area', 'zip', 'free'].forEach(function (k) {
      if (!ui[k]) return;
      ui[k].addEventListener('input', draw);
      ui[k].addEventListener('change', draw);
    });

    // Need tiles toggle on and off, so several needs can be chosen at once.
    $all('[data-need-pick]').forEach(function (a) {
      a.addEventListener('animationend', function () { a.classList.remove('spin-once'); });
      a.addEventListener('click', function (e) {
        e.preventDefault();
        a.classList.remove('spin-once');
        void a.offsetWidth;
        a.classList.add('spin-once');
        var need = a.getAttribute('data-need-pick');
        var at = state.needs.indexOf(need);
        if (at === -1) state.needs.push(need); else state.needs.splice(at, 1);
        a.setAttribute('aria-pressed', String(at === -1));
        draw();
      });
    });

    // "Need something today?" shows only crisis and urgent programs.
    if (ui.today) {
      ui.today.addEventListener('click', function () {
        state.today = !state.today;
        ui.today.setAttribute('aria-pressed', String(state.today));
        draw();
      });
    }

    if (ui.print) ui.print.addEventListener('click', function () { printList(state.list); });

    // Handoff forms: sending stays off until consent is confirmed. Nothing is sent in the demo.
    if (ui.send) {
      if (ui.consent) {
        ui.send.disabled = !ui.consent.checked;
        ui.consent.addEventListener('change', function () { ui.send.disabled = !ui.consent.checked; });
      }
      ui.send.addEventListener('click', function () {
        if (ui.sendNote) ui.sendNote.textContent = t('demoNotSent');
      });
    }

    renderList(ui.list, state.list);
    if (ui.grid) renderCards(ui.grid, [], page, ctx);

    // If a case manager is signed in, load their saved programs so the table can show them.
    function startAccount() {
      if (!ui.table || !root.NavAccount || !root.NavAccount.configured()) return;
      root.NavAccount.session().then(function (s) {
        if (!s) return;
        ctx.account = { saved: {}, toggle: toggleAccount };
        return root.NavAccount.savedMap().then(function (m) { ctx.account.saved = m; draw(); });
      }).catch(function () { /* signed-out or offline: the table works without accounts */ });
    }

    loadListings().then(function (res) {
      state.items = res.items;
      // Restore this tab's referral or family list (ids only).
      var savedIds = readListIds(LIST_KEY);
      state.list = res.items.filter(function (it) { return savedIds.indexOf(it.id) !== -1; });
      renderList(ui.list, state.list);
      showStatus(ui.status, res.source);
      startAccount();
      draw();
    });
  }

  function applyConfigText() {
    $all('[data-sms]').forEach(function (n) { n.textContent = CFG.smsNumber || ''; });
  }

  function init() {
    applyConfigText();
    initPage();
  }

  var api = {
    parseCSV: parseCSV,
    validateRow: validateRow,
    toListing: toListing,
    matches: matches,
    sortFreeFirst: sortFreeFirst,
    loadListings: loadListings
  };
  root.NavListings = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', init);
})(typeof window !== 'undefined' ? window : globalThis);
