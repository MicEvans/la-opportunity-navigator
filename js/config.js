// Site settings. Everything you need to change when connecting the real sheet or
// the text-in number lives in this file.
// This file is public once the site is deployed, so never put passwords or API keys here.
window.NAV_CONFIG = {
  // Google Sheet > File > Share > Publish to web > CSV (for the listings tab).
  // Leave empty until the sheet is ready. While empty, the site shows the sample data.
  sheetCsvUrl: "",

  // Sample rows, used only while sheetCsvUrl is empty.
  sampleCsvUrl: "data/sample-listings.csv",

  // Listings not checked within this many days show the "call to confirm" warning.
  staleDays: 90,

  // Text-in number for the "Text HELP to ..." prompts. Replace the placeholder once it exists.
  smsNumber: "[SMS number]",

  // Crisis numbers. The crisis strips in the HTML pages use the same numbers.
  crisis: { suicide: "988", emergency: "911", resources: "211" }
};
