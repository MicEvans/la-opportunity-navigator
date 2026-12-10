/* Owner review queue: approve or reject pending events. Uses review_event() in the database. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var EV = window.NavEvents;

  function $(s) { return document.querySelector(s); }
  function show(name) {
    document.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== name; });
  }
  function say(text, isError) {
    var box = $('[data-msg-box]');
    box.hidden = false;
    box.textContent = text;
    box.style.background = isError ? '#ffe3e0' : '#ededff';
  }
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

  function card(ev) {
    var c = A.client();
    var note = h('textarea', { class: 'field', rows: '2', maxlength: '500', 'aria-label': 'Note to the partner (required if rejecting)',
      placeholder: 'Reason, if rejecting. Shown to the partner.', style: 'padding:10px 14px;min-height:72px' });
    var flyer = h('p', { class: 'muted', style: 'margin:0', text: 'No flyer attached.' });
    if (ev.flyer_path) {
      c.storage.from('event-flyers').createSignedUrl(ev.flyer_path, 600).then(function (r) {
        if (r.data && r.data.signedUrl) {
          flyer.textContent = '';
          flyer.appendChild(h('img', { src: r.data.signedUrl, alt: 'Flyer for ' + ev.title, loading: 'lazy',
            style: 'max-width:100%;max-height:360px;border-radius:14px;border:1px solid var(--line)' }));
        } else {
          flyer.textContent = 'The flyer could not be loaded.';
        }
      });
    }

    function decide(status) {
      if (status === 'rejected' && !note.value.trim()) { say('Add a reason before rejecting, so the partner knows what to fix.', true); return; }
      approve.disabled = true; reject.disabled = true;
      c.rpc('review_event', { p_event: ev.id, p_status: status, p_note: note.value.trim() || null }).then(function (r) {
        if (r.error) throw r.error;
        say(status === 'approved' ? 'Approved. It is now public.' : 'Sent back to the partner with your note.', false);
        return load();
      }).catch(function (err) {
        approve.disabled = false; reject.disabled = false;
        say('That could not be saved: ' + (err.message || 'unknown error'), true);
      });
    }

    var approve = h('button', { class: 'btn btn-primary', type: 'button', text: 'Approve' });
    approve.addEventListener('click', function () { decide('approved'); });
    var reject = h('button', { class: 'btn btn-ghost', type: 'button', text: 'Reject with note' });
    reject.addEventListener('click', function () { decide('rejected'); });

    return h('article', { class: 'card', style: 'display:grid;gap:10px' }, [
      h('span', { class: 'pill urgent', text: 'Waiting for review' }),
      h('h2', { style: 'font-size:24px;margin:4px 0 0', text: ev.title }),
      h('p', { class: 'muted', style: 'margin:0', text: (ev.org_name || 'Unknown organization') + ' · ' + (ev.need_category || '') }),
      h('p', { style: 'margin:0', text: EV.formatWhen(ev.starts_at, ev.ends_at) }),
      h('p', { class: 'muted', style: 'margin:0', text: ev.is_virtual ? 'Online' : [ev.venue, ev.address].filter(Boolean).join(', ') }),
      h('p', { class: 'muted', style: 'margin:0', text: 'Cost: ' + (ev.cost || '') + (ev.zip ? ' · ZIP ' + ev.zip : '') + (ev.service_area ? ' · ' + ev.service_area : '') }),
      ev.description ? h('p', { style: 'margin:0', text: ev.description }) : null,
      h('p', { style: 'margin:0', text: 'Registration: ' + (ev.registration_url || 'none') }),
      h('p', { style: 'margin:0', text: 'Phone: ' + (ev.contact_phone || 'none') }),
      flyer,
      note,
      h('div', { class: 'row' }, [approve, reject])
    ].filter(Boolean));
  }

  function load() {
    return A.client().from('events').select('*').eq('status', 'pending').order('starts_at', { ascending: true })
      .then(function (r) {
        if (r.error) throw r.error;
        var box = $('[data-queue]');
        box.innerHTML = '';
        $('[data-count]').textContent = r.data.length + (r.data.length === 1 ? ' event' : ' events') + ' waiting for review';
        r.data.forEach(function (ev) { box.appendChild(card(ev)); });
      });
  }

  function init() {
    if (!A || !A.configured() || !A.client()) { show('signedout'); return; }
    A.session().then(function (s) {
      if (!s) { show('signedout'); return null; }
      return A.client().from('profiles').select('role').eq('id', s.user.id).single().then(function (p) {
        if (p.error || !p.data || p.data.role !== 'admin') { show('notowner'); return null; }
        show('app');
        return load();
      });
    }).catch(function (err) { show('app'); say('Could not load the review queue: ' + (err.message || ''), true); });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
