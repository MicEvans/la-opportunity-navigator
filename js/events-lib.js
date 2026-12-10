/*
 * Events helpers (pure functions, no DOM). Used by events.html and the partner and owner pages.
 * Times are stored in UTC and shown in Los Angeles time.
 */
(function (root) {
  'use strict';

  var TZ = 'America/Los_Angeles';
  var NEEDS = ['Food', 'Housing', 'Mental health', 'Transportation', 'Workforce', 'Other'];

  /* Remove control characters and trim. Keeps normal text. */
  function clean(s, max) {
    var t = String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
    return max ? t.slice(0, max) : t;
  }

  /* Only https links are allowed on events. */
  function isHttpsUrl(u) {
    return /^https:\/\/[^\s]+$/i.test(String(u || ''));
  }

  function isZip(z) {
    return /^\d{5}$/.test(String(z || ''));
  }

  /* "Sat, Jan 10 · 2:00 to 4:00 PM" in Los Angeles time. */
  function formatWhen(startIso, endIso) {
    var s = new Date(startIso);
    var e = new Date(endIso);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return '';
    var day = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' }).format(s);
    var fmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
    return day + ' · ' + fmt.format(s) + ' to ' + fmt.format(e) + ' (Los Angeles time)';
  }

  /* Escape text for an .ics file. */
  function icsText(s) {
    return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }

  function icsStamp(d) {
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' +
      pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z';
  }

  /* Calendar file for one event. Opens in Google Calendar, Apple Calendar, and Outlook. */
  function toIcs(ev, now) {
    var start = new Date(ev.starts_at);
    var end = new Date(ev.ends_at);
    var stamp = icsStamp(now ? new Date(now) : new Date());
    var where = [ev.venue, ev.address].filter(Boolean).join(', ') || (ev.is_virtual ? 'Online' : '');
    var desc = [ev.description, ev.registration_url ? 'Register: ' + ev.registration_url : null,
      ev.contact_phone ? 'Phone: ' + ev.contact_phone : null].filter(Boolean).join('\n');
    return [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Dreamfree Navigator//Events//EN',
      'BEGIN:VEVENT',
      'UID:' + icsText(ev.id) + '@dreamfree-navigator',
      'DTSTAMP:' + stamp,
      'DTSTART:' + icsStamp(start),
      'DTEND:' + icsStamp(end),
      'SUMMARY:' + icsText(ev.title),
      'DESCRIPTION:' + icsText(desc),
      'LOCATION:' + icsText(where),
      ev.registration_url ? 'URL:' + ev.registration_url : null,
      'END:VEVENT',
      'END:VCALENDAR'
    ].filter(Boolean).join('\r\n');
  }

  /* Text a case manager can paste into a message to a client. Program facts only. */
  function shareText(ev) {
    var place = ev.is_virtual ? 'Online' : [ev.venue, ev.address].filter(Boolean).join(', ');
    var cost = ev.cost === 'free' ? 'Free' : (ev.cost === 'low' ? 'Low cost' : 'Paid');
    var how = ev.registration_url ? 'Sign up: ' + ev.registration_url : (ev.contact_phone ? 'Call: ' + ev.contact_phone : '');
    return [clean(ev.title, 140), formatWhen(ev.starts_at, ev.ends_at), place, cost, how]
      .filter(Boolean).join('. ') + '.';
  }

  /* Filters for the public page and digests. f is optional for each key. */
  function matchesFilters(ev, f, now) {
    var t = now ? new Date(now).getTime() : Date.now();
    if (new Date(ev.ends_at).getTime() < t) return false;
    if (f.need && ev.need_category !== f.need) return false;
    if (f.zip) {
      var countywide = /county/i.test(ev.service_area || '');
      var zips = ev.zip ? [ev.zip] : [];
      if (!countywide && !zips.length && !ev.is_virtual) return false;
      if (!countywide && zips.indexOf(f.zip) === -1 && !ev.is_virtual) return false;
    }
    if (f.age) {
      var a = parseInt(f.age, 10);
      if (ev.age_min !== null && ev.age_min !== undefined && a < ev.age_min) return false;
      if (ev.age_max !== null && ev.age_max !== undefined && a > ev.age_max) return false;
    }
    if (f.freeOnly && ev.cost !== 'free') return false;
    if (f.virtual === true && !ev.is_virtual) return false;
    if (f.virtual === false && ev.is_virtual) return false;
    return true;
  }

  function filterEvents(items, f, now) {
    return items
      .filter(function (ev) { return matchesFilters(ev, f || {}, now); })
      .sort(function (a, b) { return new Date(a.starts_at) - new Date(b.starts_at); });
  }

  root.NavEvents = {
    NEEDS: NEEDS,
    TZ: TZ,
    clean: clean,
    isHttpsUrl: isHttpsUrl,
    isZip: isZip,
    formatWhen: formatWhen,
    toIcs: toIcs,
    shareText: shareText,
    matchesFilters: matchesFilters,
    filterEvents: filterEvents
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.NavEvents;
})(typeof window !== 'undefined' ? window : globalThis);
