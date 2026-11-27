# LA Opportunity Navigator: website

A static site (plain HTML, CSS, and JavaScript, no build step) with three audience pages:

- `index.html`: chooser page
- `youth.html`: plain-language page for young people (16 to 24)
- `case-manager.html`: search, referral list, handoff form
- `school-social-worker.html`: campus resources, family list, handoff form

Listings load from a Google Sheet. Until the sheet is connected, the site shows the example rows in `data/sample-listings.csv`, marked "[EXAMPLE]".

## Files

| Path | Purpose |
|---|---|
| `js/config.js` | Settings: sheet link, SMS number, stale-listing days, crisis numbers |
| `js/strings.js` | All visible text (English). Add a Spanish block here later. |
| `js/listings.js` | Loads the sheet, filters, draws cards and tables, handles Save and print |
| `styles.css`, `app.css` | Styling and print rules |
| `data/sample-listings.csv` | Example rows, used only when no sheet is configured |
| `tests/check-listings.js` | Automated checks on the listing data |

## Connect the Google Sheet

1. In the sheet, go to **File > Share > Publish to web**.
2. Choose the listings tab and the **CSV** format. Copy the link.
3. Paste the link into `sheetCsvUrl` in `js/config.js`.
4. Reload any page. The example note disappears when real data loads.

**Before publishing:** "Publish to web" makes every column public. Put only the public columns on a separate tab, or move internal notes (such as `verified_by` and any staff comments) to a different tab. Do not put passwords or keys in the config file.

Required columns: `id, name, organization, description_plain, need_category, sub_type, urgency, age_min, age_max, service_area, zip_codes, eligibility_notes, documents_needed, cost, languages, phone, text_number, website, address, hours, walk_in, source_url, last_verified, verified_by, status`

Rules the site applies:
- Only rows with `status = active` appear.
- Rows missing `source_url`, `last_verified`, `name`, `organization`, or `need_category` are hidden, and the browser console lists them.
- `need_category` must match one of: `Food`, `Housing`, `Mental health`, `Transportation`, `Workforce`.
- `urgency` is `crisis`, `urgent`, or `planning`.
- `cost` is `free`, `low`, or `paid`. "Free only" filters on `free`.
- `zip_codes` and `hours` use `;` between several values (for example `91331;91340`).
- Listings older than `staleDays` (default 90) show "Call to confirm hours and eligibility."

## Change the SMS number

Edit `smsNumber` in `js/config.js`. Every "Text HELP to" prompt updates automatically.

## Add a program

1. Add a row to the sheet with every required column filled in.
2. Set `last_verified` to today's date and `status` to `active`.
3. Check the link and phone number by hand.
4. Reload the site. Run `node tests/check-listings.js` (on a machine with Node.js) to confirm the data passes.

## Report a broken link or outdated listing

Use the "Report a problem" link in the footer, or send the listing `id` and what changed to the program owner. Update the sheet and set `last_verified` to the date you checked it.

## Crisis numbers

The crisis strip at the top of every page is written into each HTML file (988, 911, 211). The same values are recorded in `js/config.js` for reference. If a number changes, update both places.

## Not connected yet

These controls are visual only. They have no backend:
- Text sign-up form and "Send me reminders"
- "Request a Navigator" and "Send handoff" buttons
- "Send to family" button
- Handoff status tables (sample rows)

They need a backend such as Airtable, Twilio, or a form service before real use. Do not collect names, dates of birth, immigration status, or school records through these forms.

## Testing

- Automated checks: `node tests/check-listings.js` (requires Node.js 18 or newer).
- Manual: open each page at 360px, 768px, and 1280px wide. Check the filters, Save, "Add to referral", and the print preview.
- Accessibility: check color contrast and keyboard navigation with a browser accessibility checker before launch.

## Deploying (after review)

This folder is not yet a Git repository, and no host is connected. Steps to publish, once approved:

1. Create a GitHub repository and push this folder.
2. Turn on GitHub Pages (deploy from the `main` branch), or connect the repository to Cloudflare Pages.
3. Test the live URL on a phone.
4. To update listings, edit the sheet. To change the site, edit the files and push to `main`.
