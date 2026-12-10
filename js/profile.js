/* Staff profile: edit name, title, and work phone. Email comes from the sign-in and is read-only. */
(function () {
  'use strict';

  var A = window.NavAccount;
  var R = window.NavRecords;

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

  function init() {
    if (!A || !A.configured() || !A.client()) { show('signedout'); return; }
    A.session().then(function (s) {
      if (!s) { show('signedout'); return; }
      $('#p-email').value = s.user.email || '';
      return R.me().then(function (p) {
        $('#p-first').value = p.first_name || '';
        $('#p-last').value = p.last_name || '';
        $('#p-title').value = p.title || '';
        $('#p-phone').value = p.phone || '';
        show('app');
        $('[data-form="profile"]').addEventListener('submit', function (e) {
          e.preventDefault();
          var first = $('#p-first').value.trim();
          var last = $('#p-last').value.trim();
          if (!first || !last) { say('Enter your first and last name.', true); return; }
          R.updateProfile({
            first_name: first,
            last_name: last,
            title: $('#p-title').value.trim() || null,
            phone: $('#p-phone').value.trim() || null
          }).then(function () {
            say('Profile saved.', false);
          }, function () {
            say('Your profile could not be saved. Try again.', true);
          });
        });
      });
    }).catch(function (err) {
      if (err && /not signed in/i.test(err.message || '')) { show('signedout'); return; }
      // Signed in, but the profile row is missing or unreadable.
      show('app');
      say('Your profile is not set up yet. Ask your Dreamfree Navigator contact to finish setting up your account.', true);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
