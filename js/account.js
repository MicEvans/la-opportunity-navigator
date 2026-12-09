/* Sign-in page: sign in, forgot password, choose a new password, sign out. */
(function () {
  'use strict';

  var A = window.NavAccount;

  function show(name) {
    document.querySelectorAll('[data-panel]').forEach(function (p) {
      p.hidden = p.getAttribute('data-panel') !== name;
    });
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
    if (/should be at least|Password should/i.test(m)) return 'Choose a longer password (at least 10 characters).';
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

    wire('reset', function (form) {
      var email = form.querySelector('#rs-email').value.trim();
      return A.sendReset(email).then(function () {
        say(form, 'If an account exists for that email, a reset link is on its way. Check your inbox and spam folder.', false);
      });
    });

    wire('newpass', function (form) {
      var pass = form.querySelector('#np-pass').value;
      if (pass.length < 10) return Promise.reject(new Error('Password should be at least 10 characters'));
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
