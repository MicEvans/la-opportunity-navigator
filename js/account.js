/* Sign-in page: sign in, forgot password, choose a new password, sign out. */
(function () {
  'use strict';

  var A = window.NavAccount;

  function show(name) {
    document.querySelectorAll('[data-panel]').forEach(function (p) {
      p.hidden = p.getAttribute('data-panel') !== name;
    });
    // The "Sign in" heading only belongs on the sign-in screens.
    var intro = document.querySelector('[data-intro]');
    if (intro) intro.hidden = name === 'home';
    if (name === 'home') loadHome();
  }

  /* Home screen: personal greeting and counts. Failures leave the defaults in place. */
  function loadHome() {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function countUp(sel, target) {
      var el = document.querySelector(sel);
      if (!el) return;
      if (reduce || target === 0) { el.textContent = String(target); return; }
      var start = null;
      function step(ts) {
        if (start === null) start = ts;
        var p = Math.min(1, (ts - start) / 700);
        el.textContent = String(Math.round(target * p));
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    if (window.NavRecords) {
      window.NavRecords.me().then(function (p) {
        var g = document.querySelector('[data-greeting]');
        if (g && p.first_name) g.textContent = 'Welcome back, ' + p.first_name;
        var sub = document.querySelector('[data-subline]');
        if (sub && p.title) sub.textContent = p.title + ': pick up where you left off.';
        // Accounts waiting for approval get no access yet, so hide the tiles and say why.
        var waiting = p.role === 'pending';
        var pendingNote = document.querySelector('[data-pending]');
        if (pendingNote) pendingNote.hidden = !waiting;
        document.querySelectorAll('.home-grid, .home-stats').forEach(function (el) { el.hidden = waiting; });
        // Partner and owner tiles appear only for the matching role.
        document.querySelectorAll('[data-role-show]').forEach(function (el) {
          var roles = el.getAttribute('data-role-show').split(',');
          el.hidden = roles.indexOf(p.role) === -1;
        });
      }).catch(function () {});

      window.NavRecords.listClients().then(function (rows) {
        countUp('[data-stat-clients]', rows.length);
      }).catch(function () {});
    }

    A.savedMap().then(function (m) {
      countUp('[data-stat-saved]', Object.keys(m).length);
    }).catch(function () {});
  }

  function say(form, text, isError) {
    var m = form.querySelector('[data-msg]');
    if (!m) return;
    m.hidden = false;
    m.textContent = text;
    m.style.background = isError ? '#ffe3e0' : '#ededff';
  }

  function busy(form, on) {
    form.querySelectorAll('button').forEach(function (b) { b.disabled = on; });
  }

  function friendly(err) {
    var m = (err && err.message) || '';
    if (/Invalid login/i.test(m)) return 'Email or password is not right. Try again, or use "Forgot your password?"';
    if (/Email not confirmed/i.test(m)) return 'Your account is waiting for confirmation. Open the invitation email first.';
    if (/rate limit|too many/i.test(m)) return 'Too many tries. Wait a few minutes and try again.';
    if (/requirements shown above/i.test(m)) return m;
    if (/should be at least|Password should/i.test(m)) return 'Choose a longer password (at least 8 characters).';
    return 'Something went wrong. Try again. If it keeps happening, contact your Dreamfree Navigator contact.';
  }

  function wire(formName, handler) {
    var form = document.querySelector('[data-form="' + formName + '"]');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      busy(form, true);
      handler(form).then(function () { busy(form, false); }, function (err) {
        busy(form, false);
        say(form, friendly(err), true);
      });
    });
  }

  function init() {
    if (!A || !A.configured() || !A.client()) { show('setup'); return; }
    var c = A.client();

    // Invited case managers and people resetting a password both land here to choose a password.
    var wantsReset = /reset=1/.test(location.search) || /type=(recovery|invite)/.test(location.hash);

    // Supabase sends the reset link back with a recovery event.
    c.auth.onAuthStateChange(function (event) {
      if (event === 'PASSWORD_RECOVERY') show('newpass');
    });

    A.session().then(function (s) {
      if (wantsReset && s) { show('newpass'); return; }
      show(s ? 'home' : 'signin');
    });

    wire('signin', function (form) {
      var email = form.querySelector('#si-email').value.trim();
      var pass = form.querySelector('#si-pass').value;
      return A.signIn(email, pass).then(function () {
        show('home');
      });
    });

    // Partner staff request access. Their profile starts as pending until a Dreamfree admin approves it.
    wire('signup', function (form) {
      var first = form.querySelector('#su-first').value.trim();
      var last = form.querySelector('#su-last').value.trim();
      var org = form.querySelector('#su-org').value.trim();
      var email = form.querySelector('#su-email').value.trim();
      var pass = form.querySelector('#su-pass').value;
      if (!first || !last || !org || !email) { say(form, 'Enter your name, organization, and work email.', true); return Promise.resolve(); }
      if (pass.length < 8 || !/[a-z]/.test(pass) || !/[A-Z]/.test(pass) || !/[0-9]/.test(pass) || !/[^A-Za-z0-9]/.test(pass)) {
        say(form, 'Choose a password with at least 8 characters, a lowercase letter, an uppercase letter, a number, and a symbol.', true);
        return Promise.resolve();
      }
      return c.auth.signUp({
        email: email,
        password: pass,
        options: {
          emailRedirectTo: new URL('account.html', location.href).href,
          data: { first_name: first, last_name: last, requested_org_name: org }
        }
      }).then(function (res) {
        if (res.error) throw res.error;
        form.reset();
        say(form, 'Thank you. Check your email and confirm your address. A Dreamfree admin will then approve your access.', false);
      });
    });

    wire('reset', function (form) {
      var email = form.querySelector('#rs-email').value.trim();
      return A.sendReset(email).then(function () {
        say(form, 'If an account exists for that email, a reset link is on its way. Check your inbox and spam folder.', false);
      });
    });

    // Password rules: shown on the page and checked as the person types.
    var npInput = document.querySelector('#np-pass');
    function ruleResults(pass) {
      return {
        length: pass.length >= 8,
        lower: /[a-z]/.test(pass),
        upper: /[A-Z]/.test(pass),
        number: /[0-9]/.test(pass),
        symbol: /[^A-Za-z0-9]/.test(pass)
      };
    }
    function paintRules() {
      if (!npInput) return;
      var r = ruleResults(npInput.value);
      document.querySelectorAll('.pw-rules li').forEach(function (li) {
        var met = r[li.getAttribute('data-rule')];
        li.textContent = (met ? '✓ ' : '○ ') + li.textContent.replace(/^[✓○] /, '');
        li.style.color = met ? '#1e7a3a' : '#000000';
      });
    }
    if (npInput) npInput.addEventListener('input', paintRules);

    wire('newpass', function (form) {
      var pass = form.querySelector('#np-pass').value;
      var r = ruleResults(pass);
      if (!r.length || !r.lower || !r.upper || !r.number || !r.symbol) {
        return Promise.reject(new Error('Password does not meet the requirements shown above.'));
      }
      return A.updatePassword(pass).then(function () {
        say(form, 'Password saved. You are signed in.', false);
        history.replaceState(null, '', location.pathname);
        setTimeout(function () { show('home'); }, 900);
      });
    });

    var out = document.querySelector('[data-signout]');
    if (out) out.addEventListener('click', function () {
      A.signOut().then(function () { show('signin'); });
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
