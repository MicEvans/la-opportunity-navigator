/*
 * Dreamfree Navigator: case manager accounts and saved resources (Supabase).
 * Uses the publishable key from js/config.js. Row-level security in the database
 * limits every request to the signed-in person's own rows.
 * Nothing here stores names or client information.
 */
(function (root) {
  'use strict';

  var CFG = root.NAV_CONFIG || {};
  var client = null;

  function configured() {
    return !!(CFG.supabaseUrl && CFG.supabaseKey && CFG.supabaseUrl.indexOf('YOUR-') === -1);
  }

  /* Returns the Supabase client, or null if the library or keys are missing. */
  function getClient() {
    if (client) return client;
    if (!root.supabase || !root.supabase.createClient || !configured()) return null;
    client = root.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    return client;
  }

  function session() {
    var c = getClient();
    if (!c) return Promise.resolve(null);
    return c.auth.getSession().then(function (r) { return r.data.session || null; });
  }

  function ok(res) {
    if (res.error) throw res.error;
    return res.data;
  }

  /* Resolves to { programId: note } for the signed-in person. */
  function savedMap() {
    var c = getClient();
    return session().then(function (s) {
      if (!s) return {};
      return c.from('saved_programs').select('program_id, note').eq('user_id', s.user.id)
        .then(ok)
        .then(function (rows) {
          var m = {};
          rows.forEach(function (r) { m[r.program_id] = r.note || ''; });
          return m;
        });
    });
  }

  function save(programId) {
    var c = getClient();
    return session().then(function (s) {
      if (!s) throw new Error('not signed in');
      return c.from('saved_programs')
        .upsert({ user_id: s.user.id, program_id: programId }, { onConflict: 'user_id,program_id', ignoreDuplicates: true })
        .then(ok);
    });
  }

  function unsave(programId) {
    var c = getClient();
    return session().then(function (s) {
      if (!s) throw new Error('not signed in');
      return c.from('saved_programs').delete().eq('user_id', s.user.id).eq('program_id', programId).then(ok);
    });
  }

  function setNote(programId, note) {
    var c = getClient();
    var clean = String(note || '').slice(0, 200);
    return session().then(function (s) {
      if (!s) throw new Error('not signed in');
      return c.from('saved_programs').update({ note: clean }).eq('user_id', s.user.id).eq('program_id', programId).then(ok);
    });
  }

  function signIn(email, password) {
    var c = getClient();
    return c.auth.signInWithPassword({ email: email, password: password }).then(ok);
  }

  /* Sends a password reset email. The link returns to account.html in reset mode. */
  function sendReset(email) {
    var c = getClient();
    var redirect = (CFG.siteUrl || '') + 'account.html?reset=1';
    return c.auth.resetPasswordForEmail(email, { redirectTo: redirect }).then(ok);
  }

  function updatePassword(password) {
    var c = getClient();
    return c.auth.updateUser({ password: password }).then(ok);
  }

  function signOut() {
    var c = getClient();
    return c.auth.signOut();
  }

  root.NavAccount = {
    configured: configured,
    client: getClient,
    session: session,
    savedMap: savedMap,
    save: save,
    unsave: unsave,
    setNote: setNote,
    signIn: signIn,
    sendReset: sendReset,
    updatePassword: updatePassword,
    signOut: signOut
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.NavAccount;
})(typeof window !== 'undefined' ? window : globalThis);
