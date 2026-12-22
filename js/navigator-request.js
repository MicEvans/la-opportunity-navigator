/* Youth request for a navigator. Stores first name, one contact method, and age range only.
 * The database function enforces the rules and does the round-robin assignment. */
(function () {
  'use strict';

  var NA = window.NavAccount;

  function $(s) { return document.querySelector(s); }

  function say(text, isError) {
    var box = $('[data-navigator-msg]');
    box.hidden = false;
    box.textContent = text;
    box.style.background = isError ? '#ffe3e0' : '#ededff';
  }

  function ageChoice() {
    var r = document.querySelector('input[name="nr-age"]:checked');
    return r ? r.value : null;
  }

  function friendly(err) {
    var m = (err && err.message) || '';
    if (/Enter a first name|Enter how we can reach you|Choose|valid|Too many requests/i.test(m)) return m;
    return 'We could not send your request. Please try again in a few minutes, or email support@dreamfreenow.com.';
  }

  function init() {
    var form = $('[data-navigator-form]');
    if (!form) return;

    // The Ask for a Navigator button opens the form in place.
    var open = $('[data-open-navigator]');
    var section = $('#ask-navigator');
    if (open && section) {
      open.addEventListener('click', function () {
        section.hidden = false;
        open.setAttribute('aria-expanded', 'true');
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        var first = $('#nr-first');
        if (first) first.focus();
      });
    }

    // Under 18: tell the young person up front what we keep.
    document.querySelectorAll('input[name="nr-age"]').forEach(function (r) {
      r.addEventListener('change', function () {
        $('[data-minor-note]').hidden = ageChoice() !== 'under_18';
      });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var first = $('#nr-first').value.trim();
      var type = $('#nr-type').value;
      var contact = $('#nr-contact').value.trim();
      var age = ageChoice();
      var agreed = $('#nr-ok').checked;

      if (!first) { say('Enter your first name.', true); return; }
      if (!age) { say('Choose your age range.', true); return; }
      if (!contact) { say('Enter how we can reach you.', true); return; }
      if (!agreed) { say('Please read the privacy notice and tick the box so a Navigator can contact you.', true); return; }
      if (!NA || !NA.configured || !NA.configured() || !NA.client()) { say('Requests are not available right now. Please email support@dreamfreenow.com.', true); return; }

      var btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      say('Sending…', false);
      NA.client().rpc('submit_navigator_request', {
        p_first_name: first,
        p_contact_type: type,
        p_contact: contact,
        p_age_range: age
      }).then(function (res) {
        if (res.error) throw res.error;
        form.reset();
        $('[data-minor-note]').hidden = true;
        say('Thank you. A Navigator will contact you. If you need help right now, call or text 988, or call 911.', false);
      }).catch(function (err) {
        // Do not log the request contents.
        say(friendly(err), true);
      }).then(function () { btn.disabled = false; });
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
