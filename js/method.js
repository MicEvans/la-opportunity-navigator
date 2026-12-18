/* Front page: the visitor chooses "chat" or "directory" first. The chosen method's panels open,
 * and the other method's panels close. With no script, every panel stays visible. */
(function () {
  'use strict';

  var S = window.NavSite || {};
  var KEY = 'nav-method-v1';
  var LABEL = { chat: 'chat with our assistant', directory: 'the directory' };
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function $all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function saved() {
    try { return S.methodFromHash ? (sessionStorage.getItem(KEY) || null) : null; } catch (e) { return null; }
  }
  function remember(method) {
    try { sessionStorage.setItem(KEY, method || ''); } catch (e) { /* storage blocked */ }
  }

  function other(method) { return method === 'chat' ? 'directory' : 'chat'; }

  function show(method, moveFocus) {
    $all('[data-method]').forEach(function (btn) {
      var on = btn.getAttribute('data-method') === method;
      btn.setAttribute('aria-pressed', String(on));
      btn.classList.toggle('is-selected', on);
    });

    $all('[data-method-panel]').forEach(function (panel) {
      var owners = panel.getAttribute('data-method-panel').split(' ');
      panel.classList.toggle('is-open', !!method && owners.indexOf(method) !== -1);
    });

    // Each open panel gets a "switch" link to the other method.
    $all('[data-method-panel] .switch-method').forEach(function (p) { p.remove(); });
    if (method) {
      var target = other(method);
      $all('[data-method-panel]').forEach(function (panel) {
        var owners = panel.getAttribute('data-method-panel').split(' ');
        if (owners.indexOf(method) === -1 || owners.length > 1) return;
        var link = document.createElement('p');
        link.className = 'switch-method';
        var a = document.createElement('a');
        a.href = '#' + (target === 'chat' ? 'helper' : 'needs');
        a.textContent = 'Switch to ' + LABEL[target];
        a.addEventListener('click', function (e) {
          e.preventDefault();
          choose(target, true);
        });
        link.appendChild(a);
        panel.insertBefore(link, panel.firstChild);
      });

      if (moveFocus) {
        var panelEl = document.querySelector('[data-method-panel="' + method + '"]');
        var heading = panelEl && panelEl.querySelector('h2');
        if (heading) {
          heading.setAttribute('tabindex', '-1');
          heading.focus({ preventScroll: true });
        }
        if (panelEl) panelEl.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      }
    }
  }

  function choose(method, moveFocus) {
    remember(method);
    show(method, moveFocus);
  }

  function fromHash() {
    var h = location.hash;
    if (S.methodFromHash && S.methodFromHash(h)) return S.methodFromHash(h);
    // Links to the matches or to the directory open the directory method when none is chosen.
    if (h === '#results' || h === '#needs') return 'directory';
    if (h === '#helper') return 'chat';
    return null;
  }

  function init() {
    var buttons = $all('[data-method]');
    if (!buttons.length) return;

    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var method = btn.getAttribute('data-method');
        // Spin once, then open the section.
        if (reduceMotion) { choose(method, true); return; }
        btn.classList.remove('spin-once');
        void btn.offsetWidth; // restart the animation
        btn.classList.add('spin-once');
        setTimeout(function () {
          btn.classList.remove('spin-once');
          choose(method, true);
        }, 520);
      });
    });

    var fromLink = fromHash();
    var start = fromLink || saved();
    if (start) show(start, false);
    else show(null, false);

    window.addEventListener('hashchange', function () {
      var m = fromHash();
      if (m) choose(m, true);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
