/* AI chat on the front page. Chips and typed messages set the same needs as the need tiles.
 * Replies are shown with textContent only. If the AI is unavailable, the tiles and results still work. */
(function () {
  'use strict';

  var CFG = window.NAV_CONFIG || {};
  var MAX_AI_CALLS = 12;          // per conversation (the server also limits per visitor and per day)
  var TIMEOUT_MS = 15000;
  var CHIPS = ['Food', 'Housing', 'Mental health', 'Transportation', 'Workforce'];
  var CHIP_LABEL = { Food: 'Food', Housing: 'Housing', 'Mental health': 'Mental health', Transportation: 'Rides & transit', Workforce: 'Jobs & school' };

  var state = { needs: [], calls: 0, history: [], busy: false, aiOff: !CFG.chatUrl };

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

  function addMessage(who, text, extra) {
    var log = $('[data-chat-log]');
    var bubble = h('div', { class: who === 'me' ? 'bubble me' : 'bubble bot', text: text });
    var row = h('div', { class: 'chat-row' }, [bubble, extra || null]);
    log.appendChild(row);
    row.scrollIntoView({ block: 'nearest' });
    return row;
  }

  function note(text, isError) {
    var n = $('[data-chat-note]');
    n.hidden = !text;
    n.textContent = text || '';
    n.style.background = isError ? '#ffe3e0' : '#ededff';
  }

  /* Keep chips and need tiles in step with one list of needs. */
  function setNeeds(list) {
    CHIPS.forEach(function (need) {
      var want = list.indexOf(need) !== -1;
      var chip = document.querySelector('[data-chip="' + need + '"]');
      if (chip) chip.setAttribute('aria-pressed', String(want));
      var tile = document.querySelector('[data-need-pick="' + need + '"]');
      if (tile && (tile.getAttribute('aria-pressed') === 'true') !== want) tile.click();
    });
    state.needs = list.slice();
  }

  function toggleChip(need) {
    var at = state.needs.indexOf(need);
    var next = state.needs.slice();
    if (at === -1) next.push(need); else next.splice(at, 1);
    setNeeds(next);
  }

  function remember(role, content) {
    state.history.push({ role: role, content: String(content).slice(0, 500) });
    state.history = state.history.slice(-8);
  }

  function guidedNote(reason) {
    var msg = reason === 'visitor_limit'
      ? 'You have reached the chat limit for now. You can still pick needs above and see matches.'
      : 'The assistant is not available right now. You can still pick needs above and see matches.';
    note(msg, false);
  }

  /* Calls the server. Resolves to the reply object, or null when the AI cannot be used. */
  function ask(userText) {
    if (state.aiOff || state.calls >= MAX_AI_CALLS) { guidedNote('daily_cap'); return Promise.resolve(null); }
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS);
    remember('user', userText);
    state.calls += 1;
    return fetch(CFG.chatUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: state.history, selection: { needs: state.needs }, lang: /[áéíóúñ¿¡]/i.test(userText) ? 'es' : 'en' }),
      signal: ctrl.signal
    }).then(function (r) {
      clearTimeout(timer);
      return r.json().catch(function () { return null; });
    }).catch(function () {
      clearTimeout(timer);
      return null;
    });
  }

  /* Program cards under a reply. Built from the verified fields only, with text set by textContent. */
  function programCard(p) {
    var color = 'var(--' + ({ Food: 'food', Housing: 'housing', 'Mental health': 'mental', Transportation: 'transport', Workforce: 'workforce' }[p.need] || 'brand') + ')';
    var tel = p.phone ? 'tel:' + String(p.phone).replace(/[^\d+]/g, '') : null;
    var web = /^https:\/\//i.test(p.website || '') ? p.website : null;
    var src = /^https:\/\//i.test(p.source_url || '') ? p.source_url : null;
    return h('article', { class: 'card res', style: '--c:' + color }, [
      h('h3', { text: p.name || 'Program' }),
      p.organization ? h('p', { class: 'muted', style: 'margin:0', text: p.organization }) : null,
      h('div', { class: 'tags' }, [
        p.need ? h('span', { class: 'tag', style: '--c:' + color, text: p.need }) : null,
        p.cost ? h('span', { class: 'tag', style: '--c:' + color, text: p.cost === 'free' ? 'Free' : (p.cost === 'low' ? 'Low cost' : 'Paid') }) : null
      ].filter(Boolean)),
      p.hours ? h('p', { class: 'muted', style: 'font-size:14px;margin:0', text: 'Hours: ' + p.hours }) : null,
      p.description ? h('p', { style: 'margin:8px 0 0', text: p.description }) : null,
      h('div', { class: 'row' }, [
        tel ? h('a', { class: 'btn btn-primary btn-sm', href: tel, text: 'Call ' + p.phone }) : null,
        web ? h('a', { class: 'btn btn-ghost btn-sm', href: web, target: '_blank', rel: 'noopener noreferrer', text: 'Website' }) : null,
        src ? h('a', { class: 'verified', href: src, target: '_blank', rel: 'noopener noreferrer', text: 'Source' }) : null
      ].filter(Boolean))
    ].filter(Boolean));
  }

  function showPrograms(list) {
    var log = $('[data-chat-log]');
    if (!log || !Array.isArray(list) || !list.length) return;
    var grid = h('div', { class: 'results', style: 'margin-top:8px' });
    list.slice(0, 5).forEach(function (p) { grid.appendChild(programCard(p)); });
    log.appendChild(h('div', { class: 'chat-row' }, [grid]));
    grid.scrollIntoView({ block: 'nearest' });
  }

  function showReply(reply) {
    if (!reply) { guidedNote('unavailable'); return; }
    if (reply.reason === 'visitor_limit' || reply.reason === 'daily_cap') guidedNote(reply.reason);
    var extra = null;
    if (reply.crisis || reply.offerNavigator) {
      extra = h('a', { class: 'btn btn-accent btn-sm', href: '#navigator', text: 'Talk to a Navigator' });
    }
    addMessage('bot', reply.text || '', extra);
    showPrograms(reply.programs);
    remember('assistant', reply.text || '');
    if (Array.isArray(reply.selection && reply.selection.needs)) setNeeds(reply.selection.needs);
    if (reply.aiAvailable === false && !reply.reason) guidedNote('unavailable');
  }

  function sendTyped(text) {
    if (!text || state.busy) return;
    addMessage('me', text);
    state.busy = true;
    ask(text).then(function (reply) {
      state.busy = false;
      showReply(reply);
    });
  }

  function done() {
    if (state.busy) return;
    var chosen = state.needs.length ? state.needs.join(', ') : 'nothing yet';
    var text = 'I chose: ' + chosen + '. Please give me a short summary of what I can look at.';
    addMessage('me', chosen === 'nothing yet' ? 'Show me everything.' : 'My needs: ' + chosen);
    state.busy = true;
    ask(text).then(function (reply) {
      state.busy = false;
      showReply(reply || { aiAvailable: false, text: '' });
      var results = document.getElementById('results');
      if (results) results.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function init() {
    var log = $('[data-chat-log]');
    if (!log) return;

    addMessage('bot', 'Hi! Tap the needs that fit, or type what is going on. Tap Done when you are ready to see matches.');
    if (state.aiOff) note('The assistant is not connected yet. Tap needs above and see matches below.', false);

    $all('[data-chip]').forEach(function (chip) {
      chip.addEventListener('click', function () { toggleChip(chip.getAttribute('data-chip')); });
    });

    // Keep chips in step when the need tiles are tapped directly.
    $all('[data-need-pick]').forEach(function (tile) {
      tile.addEventListener('click', function () {
        setTimeout(function () {
          var need = tile.getAttribute('data-need-pick');
          var on = tile.getAttribute('aria-pressed') === 'true';
          var list = state.needs.filter(function (n) { return n !== need; });
          if (on) list.push(need);
          state.needs = list;
          var chip = document.querySelector('[data-chip="' + need + '"]');
          if (chip) chip.setAttribute('aria-pressed', String(on));
        }, 0);
      });
    });

    var done_ = $('[data-chat-done]');
    if (done_) done_.addEventListener('click', done);

    var typed = $('#chat-input');
    if (typed) typed.addEventListener('keydown', function (e) {
      // Enter sends; Shift+Enter starts a new line.
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        var form = $('[data-chat-form]');
        if (form && form.requestSubmit) form.requestSubmit(); else if (form) form.dispatchEvent(new Event('submit', { cancelable: true }));
      }
    });

    var form = $('[data-chat-form]');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('#chat-input');
      var text = input.value.trim();
      if (!text) return;
      input.value = '';
      sendTyped(text);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
