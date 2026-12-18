/*
 * Chat helpers (pure functions, no DOM, no network). Used by the chat UI and mirrored by the server function.
 * Safety rules live here in code, not in the model.
 */
(function (root) {
  'use strict';

  var NEEDS = ['Food', 'Housing', 'Mental health', 'Transportation', 'Workforce'];
  var AGE_GROUPS = ['under18', '18to24', '25plus'];
  var MAX_TURNS = 8;
  var MAX_CHARS = 500;

  // Phrases that mean a person may be in danger. English and Spanish.
  var CRISIS = [
    /suicid/i, /kill myself/i, /end my life/i, /want to die/i, /don'?t want to (live|be alive)/i,
    /hurt myself/i, /self[- ]?harm/i, /cut myself/i,
    /abus(e|ed|ing)/i, /\bhit(s|ting)? me\b/i, /sexual(ly)? (assault|abuse)/i, /\brape[ds]?\b/i,
    /\bunsafe\b/i, /not (feel )?safe/i, /kicked out/i, /no safe place/i,
    /traffick/i, /forced to (work|sell|have sex)/i, /forc(ing|e) me/i,
    /suicid|matarme|quitarme la vida|quiero morir|me quiero matar|hacerme da[ñn]o/i,
    /abuso|abusaron|me pegan|no estoy segur[oa] en (mi )?casa|tr[aá]fico humano|me obligan/i
  ];

  function detectCrisis(text) {
    var s = String(text || '');
    return CRISIS.some(function (re) { return re.test(s); });
  }

  /* Fixed script, shown instead of any model reply. */
  function crisisReply(lang) {
    var es = lang === 'es';
    return {
      crisis: true,
      text: es
        ? 'Si estás en peligro o piensas hacerte daño, llama al 911 ahora. Para apoyo emocional 24 horas, llama o envía un texto al 988. Para comida, refugio o transporte, llama al 211. Para trata de personas, llama al 1-888-373-7888.'
        : 'If you are in danger or thinking about harming yourself, call 911 now. For 24-hour emotional support, call or text 988. For food, shelter, or rides, call 211. For human trafficking, call 1-888-373-7888.',
      offerNavigator: true
    };
  }

  /* Merge a model or form update into the selection. Only known values are kept. */
  function mergeSelection(current, update) {
    var out = { needs: (current && current.needs ? current.needs.slice() : []), age_group: (current && current.age_group) || null, zip: (current && current.zip) || null };
    (update && update.needs || []).forEach(function (n) {
      if (NEEDS.indexOf(n) !== -1 && out.needs.indexOf(n) === -1) out.needs.push(n);
    });
    if (update && AGE_GROUPS.indexOf(update.age_group) !== -1) out.age_group = update.age_group;
    if (update && /^\d{5}$/.test(String(update.zip || ''))) out.zip = String(update.zip);
    return out;
  }

  /* Keep the last few turns, each trimmed. Sent to the model with every request. */
  function trimHistory(messages) {
    return (messages || []).slice(-MAX_TURNS).map(function (m) {
      var role = m.role === 'assistant' ? 'assistant' : 'user';
      return { role: role, content: String(m.content || '').slice(0, MAX_CHARS) };
    }).filter(function (m) { return m.content.trim() !== ''; });
  }

  /* Remove phone numbers and links the verified data does not contain. Returns the cleaned text. */
  function sanitizeReply(reply, allowedPhones, allowedUrls) {
    var phones = (allowedPhones || []).map(function (p) { return String(p).replace(/\D/g, ''); });
    var urls = (allowedUrls || []).map(function (u) { return String(u).toLowerCase(); });
    var text = String(reply || '');
    var removed = 0;

    text = text.replace(/https?:\/\/[^\s)]+/gi, function (u) {
      if (urls.indexOf(u.toLowerCase().replace(/[.,;:]+$/, '')) !== -1) return u;
      removed += 1;
      return '[link removed]';
    });

    text = text.replace(/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g, function (num) {
      var digits = num.replace(/\D/g, '');
      if (phones.indexOf(digits) !== -1) return num;
      removed += 1;
      return '[call the program for the number]';
    });

    return { text: text, removed: removed };
  }

  root.NavChat = {
    NEEDS: NEEDS,
    AGE_GROUPS: AGE_GROUPS,
    MAX_TURNS: MAX_TURNS,
    MAX_CHARS: MAX_CHARS,
    detectCrisis: detectCrisis,
    crisisReply: crisisReply,
    mergeSelection: mergeSelection,
    trimHistory: trimHistory,
    sanitizeReply: sanitizeReply
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.NavChat;
})(typeof window !== 'undefined' ? window : globalThis);
