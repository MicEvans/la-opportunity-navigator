// Site settings. Everything you need to change when connecting the real sheet or
// the text-in number lives in this file.
// This file is public once the site is deployed, so never put passwords or API keys here.
window.NAV_CONFIG = {
  // Google Sheet > File > Share > Publish to web > CSV (for the listings tab).
  // Leave empty until the sheet is ready. While empty, the site shows the sample data.
  sheetCsvUrl: "https://docs.google.com/spreadsheets/d/e/2PACX-1vTWfnEt_Ry_uU_3tYqxGQyJyoidKo4XdyZ3x-AYGwcX4R90j0HWU8XzoNCWkK-2z9GqTLmiyqTA96q_/pub?gid=0&single=true&output=csv",

  // Sample rows, used only while sheetCsvUrl is empty.
  sampleCsvUrl: "data/sample-listings.csv",

  // Listings not checked within this many days show the "call to confirm" warning.
  staleDays: 90,

  // Text-in number for the "Text HELP to ..." prompts. Replace the placeholder once it exists.
  smsNumber: "[SMS number]",

  // Case manager accounts (Supabase). The publishable key is designed to be public;
  // data is protected by row-level security. Never put the "service_role" key here.
  supabaseUrl: "https://jxyurilswxuyddcamemz.supabase.co",
  supabaseKey: "sb_publishable_gJt5WHVMdz9xWmrakOOojA_0Ra2u3Eh",
  // AI chat on the front page (Supabase Edge Function). Leave empty to run without the AI.
  chatUrl: "https://jxyurilswxuyddcamemz.supabase.co/functions/v1/navigator-chat",
  // Public address of the site. Password reset emails return here.
  siteUrl: "https://micevans.github.io/la-opportunity-navigator/",

  // Crisis numbers. The crisis strips in the HTML pages use the same numbers.
  crisis: { suicide: "988", emergency: "911", resources: "211" }
};
