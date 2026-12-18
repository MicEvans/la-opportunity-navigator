/* Waitlist for text messaging (coming soon). Stores a name and one contact method only. */
(function () {
  'use strict';

  var NA = window.NavAccount;

  function $(s) { return document.querySelector(s); }

  function say(text, isError) {
    var box = $('[data-waitlist-msg]');
    box.hidden = false;
    box.textContent = text;
    box.style.background = isError ? '#ffe3e0' : '#ededff';
  }

  function isEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s); }
  function isPhone(s) { return /^\+?[\d\s().-]{10,}$/.test(s) && s.replace(/\D/g, '').length >= 10; }

  function init() {
    var form = $('[data-waitlist-form]');
    if (!form) return;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var first = $('#wl-first').value.trim();
      var last = $('#wl-last').value.trim();
      var name = (first + ' ' + last).trim();
      var contact = $('#wl-contact').value.trim();
      var consent = $('#wl-consent').checked;

      if (!first || !last) { say('Enter your first and last name.', true); return; }
      if (name.length > 80) { say('Your name is too long. Please shorten it.', true); return; }
      var type = isEmail(contact) ? 'email' : (isPhone(contact) ? 'phone' : null);
      if (!type) { say('Enter a valid email address or mobile number.', true); return; }
      if (!consent) { say('Tick the box so we can contact you about the launch.', true); return; }
      if (!NA || !NA.configured || !NA.configured() || !NA.client()) { say('The waitlist is not available right now. Please try again later.', true); return; }

      var btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      say('Sending…', false);
      NA.client().from('waitlist').insert({ name: name, first_name: first, last_name: last, contact: contact, contact_type: type, source: 'front-page' })
        .then(function (res) {
          if (res.error) throw res.error;
          form.reset();
          say('Thank you! We will let you know when text messaging is live.', false);
        })
        .catch(function (err) {
          console.error('Waitlist save failed:', err);
          say('We could not save that. Please try again in a few minutes.', true);
        })
        .then(function () { btn.disabled = false; });
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
