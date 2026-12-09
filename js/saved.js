/* My saved resources: lists the signed-in person's saved programs with notes and remove. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var NL = window.NavListings;

  function $(sel) { return document.querySelector(sel); }
  function t(key) { return (window.NAV_STRINGS && window.NAV_STRINGS.en && window.NAV_STRINGS.en[key]) || key; }

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (attrs[k] === null || attrs[k] === undefined) return;
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  function show(name) {
    document.querySelectorAll('[data-panel]').forEach(function (p) {
      p.hidden = p.getAttribute('data-panel') !== name;
    });
  }

  function status(text, isError) {
    var s = $('[data-status]');
    if (!s) return;
    s.hidden = false;
    s.textContent = text;
    s.style.background = isError ? '#ffe3e0' : '#ededff';
  }

  function telHref(p) { var d = String(p || '').replace(/[^\d+]/g, ''); return d ? 'tel:' + d : null; }

  function card(item, note, listEl, emptyEl) {
    var noteBox = h('textarea', { class: 'field', rows: '3', maxlength: '200', 'aria-label': 'Note for this program',
      placeholder: 'Program details only. No names or client information.',
      style: 'padding:10px 14px;min-height:88px' });
    noteBox.value = note || '';

    var saveNote = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Save note' });
    saveNote.addEventListener('click', function () {
      saveNote.disabled = true;
      window.NavAccount.setNote(item.id, noteBox.value).then(function () {
        status('Note saved.', false);
      }, function () {
        status('The note could not be saved. Try again.', true);
      }).then(function () { saveNote.disabled = false; });
    });

    var remove = h('button', { class: 'btn btn-accent btn-sm', type: 'button', text: 'Remove from my resources' });
    remove.addEventListener('click', function () {
      remove.disabled = true;
      A.unsave(item.id).then(function () {
        wrap.remove();
        if (!listEl.children.length) emptyEl.hidden = false;
        status('Removed.', false);
      }, function () {
        remove.disabled = false;
        status('Could not remove this program. Try again.', true);
      });
    });

    var tel = telHref(item.phone);
    var kids = [
      h('span', { class: 'eyebrow', text: item.need || 'Program' }),
      h('h3', { text: item.name }),
      h('p', { class: 'muted', style: 'margin:0', text: item.organization || '' }),
      item.hours ? h('p', { class: 'muted', style: 'font-size:14px;margin:0', text: t('hours') + ': ' + item.hours }) : null,
      h('p', { class: 'verified', text: t('source') + ': ' + (item.organization || '') + ' · ' + t('checked') + ' ' + (item.lastVerified || '') }),
      h('label', { text: 'Your note' }),
      noteBox,
      h('div', { class: 'row' }, [
        tel ? h('a', { class: 'btn btn-primary btn-sm', href: tel, text: t('call') }) : null,
        saveNote,
        remove
      ])
    ];
    var wrap = h('article', { class: 'card res', style: '--c:var(--brand)' }, kids);
    return wrap;
  }

  function missingCard(id, listEl, emptyEl) {
    var remove = h('button', { class: 'btn btn-accent btn-sm', type: 'button', text: 'Remove from my resources' });
    var wrap = h('article', { class: 'card res', style: '--c:var(--muted)' }, [
      h('h3', { text: 'No longer listed (' + id + ')' }),
      h('p', { class: 'muted', style: 'margin:0', text: 'This program was paused or removed from the directory. Remove it from your list.' }),
      h('div', { class: 'row' }, [remove])
    ]);
    remove.addEventListener('click', function () {
      remove.disabled = true;
      A.unsave(id).then(function () {
        wrap.remove();
        if (!listEl.children.length) emptyEl.hidden = false;
      }, function () {
        remove.disabled = false;
        status('Could not remove this item. Try again.', true);
      });
    });
    return wrap;
  }

  function init() {
    if (!A || !A.configured() || !A.client()) { show('notconfigured'); return; }
    var listEl = $('[data-saved-list]');
    var emptyEl = $('[data-empty]');

    A.session().then(function (s) {
      if (!s) { show('signedout'); return; }
      show('list');
      return Promise.all([A.savedMap(), NL.loadListings()]).then(function (r) {
        var saved = r[0];
        var items = r[1].items;
        var ids = Object.keys(saved);
        if (!ids.length) { emptyEl.hidden = false; return; }
        ids.forEach(function (id) {
          var item = items.filter(function (it) { return it.id === id; })[0];
          listEl.appendChild(item ? card(item, saved[id], listEl, emptyEl) : missingCard(id, listEl, emptyEl));
        });
      });
    }).catch(function () {
      status('Your saved resources could not be loaded. Refresh the page to try again.', true);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
