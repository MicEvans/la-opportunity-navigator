/* Partner events page: create, edit, submit for review, draft, cancel, and flyer upload. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var EV = window.NavEvents;
  var state = { orgId: null, userId: null, events: [], editing: null };
  var MAX_FLYER = 5 * 1024 * 1024;
  var TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var STATUS_LABEL = { draft: 'Draft', pending: 'Waiting for review', approved: 'Public', rejected: 'Not approved', cancelled: 'Cancelled' };
  var STATUS_PILL = { draft: 'plan', pending: 'urgent', approved: 'done', rejected: 'crisis', cancelled: 'plan' };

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
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function friendly(err) {
    var m = (err && err.message) || '';
    if (/row-level security|permission|violates row/i.test(m)) return 'You do not have permission for that. Check that your organization is a verified partner.';
    if (/check constraint|violates check/i.test(m)) return 'Check the form: dates, the registration link (https://), and the ZIP code must be valid.';
    if (/bucket|storage|mime|size|too large/i.test(m)) return 'The flyer could not be uploaded. Use a JPG, PNG, or WebP image under 5 MB.';
    if (/Review fields|platform owner/i.test(m)) return 'That change is reserved for the platform owner.';
    return 'Something went wrong. Try again. If it keeps happening, contact your Dreamfree Navigator contact.';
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

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ISO time to a value for <input type="datetime-local"> in the viewer's own time. */
  function toLocalInput(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function readForm() {
    var v = function (id) { return $(id).value.trim(); };
    var num = function (id) { var x = v(id); return x === '' ? null : parseInt(x, 10); };
    return {
      title: v('#m-title'),
      description: v('#m-desc') || null,
      need_category: $('#m-need').value,
      starts_at: v('#m-start') ? new Date(v('#m-start')).toISOString() : null,
      ends_at: v('#m-end') ? new Date(v('#m-end')).toISOString() : null,
      is_virtual: $('#m-virtual').checked,
      venue: v('#m-venue') || null,
      address: v('#m-address') || null,
      zip: v('#m-zip') || null,
      service_area: v('#m-area') || null,
      age_min: num('#m-agemin'),
      age_max: num('#m-agemax'),
      cost: $('#m-cost').value,
      registration_url: v('#m-url') || null,
      contact_phone: v('#m-phone') || null
    };
  }

  /* Returns a message for the first problem found, or null. */
  function validate(f, file) {
    if (f.title.length < 3) return 'Give the event a title of at least 3 characters.';
    if (f.description && f.description.length > 2000) return 'The description is too long (2000 characters at most).';
    if (!f.starts_at || !f.ends_at) return 'Enter a start and end time.';
    if (new Date(f.ends_at) < new Date(f.starts_at)) return 'The end time must be after the start time.';
    if (!f.is_virtual && !f.venue && !f.address) return 'Add a place, or mark the event as online.';
    if (f.zip && !EV.isZip(f.zip)) return 'The ZIP code must be 5 digits.';
    if (f.registration_url && !EV.isHttpsUrl(f.registration_url)) return 'The registration link must start with https://';
    if (f.age_min !== null && f.age_max !== null && f.age_max < f.age_min) return 'The oldest age must be at least the youngest age.';
    if (file && TYPES.indexOf(file.type) === -1) return 'The flyer must be a JPG, PNG, or WebP image.';
    if (file && file.size > MAX_FLYER) return 'The flyer is over 5 MB. Choose a smaller image.';
    return null;
  }

  function resetForm() {
    state.editing = null;
    $('[data-form-title]').textContent = 'New event';
    ['#m-title', '#m-desc', '#m-venue', '#m-address', '#m-zip', '#m-area', '#m-agemin', '#m-agemax', '#m-url', '#m-phone', '#m-start', '#m-end'].forEach(function (id) { $(id).value = ''; });
    $('#m-need').value = 'Food';
    $('#m-cost').value = 'free';
    $('#m-virtual').checked = false;
    $('#m-flyer').value = '';
    $('[data-flyer-now]').hidden = true;
  }

  function editEvent(ev) {
    state.editing = ev;
    $('[data-form-title]').textContent = 'Edit event';
    $('#m-title').value = ev.title || '';
    $('#m-desc').value = ev.description || '';
    $('#m-need').value = ev.need_category || 'Other';
    $('#m-start').value = toLocalInput(ev.starts_at);
    $('#m-end').value = toLocalInput(ev.ends_at);
    $('#m-virtual').checked = !!ev.is_virtual;
    $('#m-venue').value = ev.venue || '';
    $('#m-address').value = ev.address || '';
    $('#m-zip').value = ev.zip || '';
    $('#m-area').value = ev.service_area || '';
    $('#m-agemin').value = ev.age_min === null ? '' : ev.age_min;
    $('#m-agemax').value = ev.age_max === null ? '' : ev.age_max;
    $('#m-cost').value = ev.cost || 'free';
    $('#m-url').value = ev.registration_url || '';
    $('#m-phone').value = ev.contact_phone || '';
    $('#m-flyer').value = '';
    var now = $('[data-flyer-now]');
    now.hidden = !ev.flyer_path;
    now.textContent = ev.flyer_path ? 'A flyer is attached. Choosing a new file replaces it.' : '';
    $('#m-title').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function uploadFlyer(eventId, file) {
    var c = A.client();
    var ext = file.type === 'image/png' ? 'png' : (file.type === 'image/webp' ? 'webp' : 'jpg');
    var path = state.orgId + '/' + eventId + '-' + Date.now() + '.' + ext;
    return c.storage.from('event-flyers').upload(path, file, { contentType: file.type, upsert: false })
      .then(function (r) { if (r.error) throw r.error; return path; });
  }

  function saveEvent(status) {
    var c = A.client();
    var f = readForm();
    var file = $('#m-flyer').files[0] || null;
    var problem = validate(f, file);
    if (problem) { say(problem, true); return; }

    var job;
    if (state.editing) {
      var changes = Object.assign({}, f, { status: status });
      job = c.from('events').update(changes).eq('id', state.editing.id).select('id, flyer_path').single();
    } else {
      var id = (window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : null;
      if (!id) { say('Your browser is too old to post events. Use a current browser.', true); return; }
      var row = Object.assign({}, f, { id: id, org_id: state.orgId, created_by: state.userId, status: status });
      job = c.from('events').insert(row).select('id, flyer_path').single();
    }

    job.then(function (r) {
      if (r.error) throw r.error;
      var ev = r.data;
      if (!file) return ev;
      return uploadFlyer(ev.id, file).then(function (path) {
        return c.from('events').update({ flyer_path: path }).eq('id', ev.id).then(function (u) {
          if (u.error) throw u.error;
          if (ev.flyer_path && ev.flyer_path !== path) c.storage.from('event-flyers').remove([ev.flyer_path]);
          return ev;
        });
      });
    }).then(function () {
      say(status === 'pending' ? 'Submitted for review. The platform owner checks each event before it is public.' : 'Draft saved. Only your organization can see it.', false);
      resetForm();
      return loadEvents();
    }).catch(function (err) { say(friendly(err), true); });
  }

  function cancelEvent(ev) {
    if (!window.confirm('Cancel "' + ev.title + '"? It will no longer appear publicly.')) return;
    A.client().from('events').update({ status: 'cancelled' }).eq('id', ev.id).then(function (r) {
      if (r.error) throw r.error;
      say('Event cancelled.', false);
      return loadEvents();
    }).catch(function (err) { say(friendly(err), true); });
  }

  function reachText(row) {
    if (!row) return 'Reach: fewer than 5 saves or shares so far.';
    var s = row.saves === null ? 'fewer than 5' : String(row.saves);
    var sh = row.shares === null ? 'fewer than 5' : String(row.shares);
    return 'Saved by staff: ' + s + ' · Shared with clients: ' + sh;
  }

  function renderEvents() {
    var box = $('[data-my-events]');
    box.innerHTML = '';
    if (!state.events.length) {
      box.appendChild(h('p', { class: 'muted', text: 'No events yet. Use the form to add your first one.' }));
      return;
    }
    state.events.forEach(function (ev) {
      var reach = h('p', { class: 'muted', style: 'margin:6px 0 0;font-size:14px', text: '' });
      if (ev.status === 'approved') {
        A.client().rpc('event_reach', { p_event: ev.id }).then(function (r) {
          reach.textContent = reachText(r.data && r.data[0]);
        }, function () { reach.textContent = ''; });
      }
      var edit = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Edit' });
      edit.addEventListener('click', function () { editEvent(ev); });
      var cancel = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Cancel event' });
      cancel.addEventListener('click', function () { cancelEvent(ev); });
      box.appendChild(h('article', { class: 'card res', style: '--c:var(--brand)' }, [
        h('span', { class: 'pill ' + (STATUS_PILL[ev.status] || 'plan'), text: STATUS_LABEL[ev.status] || ev.status }),
        h('h3', { style: 'margin-top:8px', text: ev.title }),
        h('p', { class: 'muted', style: 'margin:0', text: EV.formatWhen(ev.starts_at, ev.ends_at) }),
        ev.flyer_path ? h('p', { class: 'muted', style: 'margin:4px 0 0;font-size:14px', text: 'Flyer attached' }) : null,
        ev.status === 'rejected' && ev.review_note ? h('div', { class: 'notice', style: 'margin-top:10px', text: 'Reason from the reviewer: ' + ev.review_note }) : null,
        ev.status === 'approved' ? reach : null,
        h('div', { class: 'row' }, [edit, ev.status !== 'cancelled' ? cancel : null])
      ].filter(Boolean)));
    });
  }

  function loadEvents() {
    return A.client().from('events')
      .select('*')
      .eq('org_id', state.orgId)
      .order('starts_at', { ascending: false })
      .then(function (r) {
        if (r.error) throw r.error;
        state.events = r.data || [];
        renderEvents();
      });
  }

  function init() {
    if (!A || !A.configured() || !A.client()) { show('signedout'); return; }
    var c = A.client();
    A.session().then(function (s) {
      if (!s) { show('signedout'); return null; }
      state.userId = s.user.id;
      return c.from('profiles').select('org_id, role').eq('id', s.user.id).single().then(function (p) {
        if (p.error) throw p.error;
        state.orgId = p.data.org_id;
        if (!state.orgId || ['partner_staff', 'org_admin'].indexOf(p.data.role) === -1) { show('notpartner'); return null; }
        return c.from('organizations').select('is_partner').eq('id', state.orgId).single().then(function (o) {
          if (o.error || !o.data.is_partner) { show('notpartner'); return null; }
          show('app');
          $('[data-save="pending"]').addEventListener('click', function () { saveEvent('pending'); });
          $('[data-save="draft"]').addEventListener('click', function () { saveEvent('draft'); });
          $('[data-reset]').addEventListener('click', resetForm);
          return loadEvents();
        });
      });
    }).catch(function (err) { show('app'); say(friendly(err), true); });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
