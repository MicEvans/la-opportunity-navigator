/* Public events: list approved upcoming events, filter them, and offer calendar and share text.
 * Also fills the "Upcoming events" section on the youth page when [data-upcoming] is present.
 * Only approved, not-yet-ended events are requested (the database enforces this too). */
(function () {
  'use strict';

  var EV = window.NavEvents;
  var NA = window.NavAccount;

  function $(s) { return document.querySelector(s); }
  function $all(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }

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

  var NEED_COLORS = { Food: 'food', Housing: 'housing', 'Mental health': 'mental', Transportation: 'transport', Workforce: 'workforce', Other: 'brand' };

  function costLabel(c) { return c === 'free' ? 'Free' : (c === 'low' ? 'Low cost' : 'Paid'); }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function eventCard(ev) {
    var color = 'var(--' + (NEED_COLORS[ev.need_category] || 'brand') + ')';
    var place = ev.is_virtual ? 'Online' : [ev.venue, ev.address].filter(Boolean).join(', ');
    var reg = EV.isHttpsUrl(ev.registration_url) ? h('a', { class: 'btn btn-primary btn-sm', href: ev.registration_url, target: '_blank', rel: 'noopener noreferrer', text: 'Register' }) : null;
    var call = ev.contact_phone ? h('a', { class: 'btn btn-ghost btn-sm', href: 'tel:' + ev.contact_phone.replace(/[^\d+]/g, ''), text: 'Call ' + ev.contact_phone }) : null;
    var cal = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Add to calendar' });
    cal.addEventListener('click', function () {
      download((ev.title || 'event').replace(/[^\w\-]+/g, '-').slice(0, 60) + '.ics', EV.toIcs(ev), 'text/calendar');
    });
    var shareMsg = EV.shareText(ev);
    var area = h('textarea', { class: 'field', readonly: true, rows: '3', 'aria-label': 'Message to share', style: 'padding:10px 14px;min-height:88px;margin-top:8px' });
    area.value = shareMsg;
    var copy = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Copy message to share' });
    copy.addEventListener('click', function () {
      area.select();
      var done = function () { copy.textContent = 'Copied'; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareMsg).then(done, function () { copy.textContent = 'Select the text above and copy it'; });
      } else {
        copy.textContent = 'Select the text above and copy it';
      }
    });
    var share = h('details', { style: 'margin-top:12px' }, [
      h('summary', { style: 'font-weight:800;cursor:pointer', text: 'Message to share with a client' }),
      area,
      h('div', { class: 'row' }, [copy])
    ]);

    var flyer = h('div', { class: 'flyer-slot' });
    if (ev.flyer_path) {
      var c = NA.client();
      c.storage.from('event-flyers').createSignedUrl(ev.flyer_path, 3600).then(function (r) {
        if (r.data && r.data.signedUrl) {
          flyer.appendChild(h('img', { src: r.data.signedUrl, alt: 'Flyer for ' + ev.title, loading: 'lazy',
            style: 'width:100%;height:auto;border-radius:14px;border:1px solid var(--line);margin-bottom:12px' }));
        }
      });
    }

    return h('article', { class: 'card res', style: '--c:' + color }, [
      flyer,
      h('span', { class: 'tag', style: '--c:' + color, text: ev.need_category }),
      h('h3', { text: ev.title }),
      h('p', { class: 'muted', style: 'margin:0', text: ev.org_name || 'Partner organization' }),
      h('span', { class: 'pill plan', style: 'margin-top:6px', text: 'Approved partner' }),
      h('p', { style: 'margin:10px 0 0', text: EV.formatWhen(ev.starts_at, ev.ends_at) }),
      place ? h('p', { class: 'muted', style: 'margin:0', text: place }) : null,
      h('p', { class: 'muted', style: 'margin:0', text: costLabel(ev.cost) + (ev.age_min || ev.age_max ? ' · Ages ' + (ev.age_min || '') + (ev.age_max ? '–' + ev.age_max : '+') : '') }),
      ev.description ? h('p', { style: 'margin:10px 0 0', text: ev.description }) : null,
      h('div', { class: 'row' }, [reg, call, cal]),
      share
    ].filter(Boolean));
  }

  var all = [];

  function loadApproved() {
    var c = NA && NA.client ? NA.client() : null;
    if (!c) return Promise.resolve({ error: 'not configured' });
    return c.from('events')
      .select('id, title, description, need_category, starts_at, ends_at, is_virtual, venue, address, zip, service_area, age_min, age_max, cost, registration_url, contact_phone, org_name, flyer_path')
      .eq('status', 'approved')
      .gte('ends_at', new Date().toISOString())
      .order('starts_at', { ascending: true })
      .limit(200)
      .then(function (res) { return res.error ? { error: res.error.message } : { rows: res.data }; }, function (err) { return { error: String(err) }; });
  }

  function filters() {
    return {
      need: $('[data-filter="need"]') ? $('[data-filter="need"]').value : '',
      zip: $('[data-filter="zip"]') ? $('[data-filter="zip"]').value.trim() : '',
      age: $('[data-filter="age"]') ? $('[data-filter="age"]').value : '',
      freeOnly: !!($('[data-filter="free"]') && $('[data-filter="free"]').checked),
      virtual: $('[data-filter="virtual"]') && $('[data-filter="virtual"]').value !== '' ? $('[data-filter="virtual"]').value === 'yes' : undefined
    };
  }

  function drawFull() {
    var grid = $('[data-events]');
    var msg = $('[data-events-msg]');
    if (!grid) return;
    var shown = EV.filterEvents(all, filters());
    grid.innerHTML = '';
    if (!shown.length) {
      grid.appendChild(h('div', { class: 'card', style: 'grid-column:1/-1' }, [
        h('p', { text: 'No upcoming events match these choices. Try another need or area, or ask a Navigator about other options.' })
      ]));
    }
    shown.forEach(function (ev) { grid.appendChild(eventCard(ev)); });
    if (msg) msg.textContent = shown.length + (shown.length === 1 ? ' event' : ' events') + ' shown';
  }

  function drawUpcoming() {
    var box = $('[data-upcoming]');
    if (!box) return;
    box.innerHTML = '';
    var next = EV.filterEvents(all, {}).slice(0, 3);
    if (!next.length) {
      box.appendChild(h('p', { class: 'muted', text: 'No upcoming events right now. Check back soon.' }));
      return;
    }
    next.forEach(function (ev) {
      box.appendChild(h('div', { class: 'card', style: 'padding:18px' }, [
        h('strong', { text: ev.title }),
        h('p', { class: 'muted', style: 'margin:4px 0 0', text: EV.formatWhen(ev.starts_at, ev.ends_at) }),
        h('p', { class: 'muted', style: 'margin:0', text: (ev.is_virtual ? 'Online' : (ev.venue || '')) + ' · ' + costLabel(ev.cost) })
      ]));
    });
  }

  function init() {
    if (!NA || !NA.configured || !NA.configured()) {
      var msg = $('[data-events-msg]');
      if (msg) msg.textContent = 'Events are not available right now.';
      var up = $('[data-upcoming]');
      if (up) up.textContent = 'Events are not available right now.';
      return;
    }
    loadApproved().then(function (res) {
      var msg = $('[data-events-msg]');
      if (res.error) {
        if (msg) msg.textContent = 'Events are temporarily unavailable. Call 211 to find help now.';
        var up = $('[data-upcoming]');
        if (up) up.textContent = 'Events are temporarily unavailable. Call 211 for help now.';
        return;
      }
      all = res.rows || [];
      drawFull();
      drawUpcoming();
    });

    $all('[data-filter]').forEach(function (el) {
      el.addEventListener('input', drawFull);
      el.addEventListener('change', drawFull);
    });

    // Youth need tiles on the events page narrow the list (same tiles as the youth page).
    $all('[data-need-pick]').forEach(function (a) {
      a.addEventListener('click', function () {
        var sel = $('[data-filter="need"]');
        if (sel) { sel.value = a.getAttribute('data-need-pick'); drawFull(); }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
