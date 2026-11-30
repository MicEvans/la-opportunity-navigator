# Listing verification report, 2026-11-30

Scope: all 15 rows in the published listings sheet (all currently `paused`).
Method: each row's `source_url` was opened and compared with the sheet for name, phone, address, hours, and eligibility. Phone numbers were **not** called. Hours and eligibility were not confirmed with the provider.

This is a desk check of published pages, not a phone verification. Set `status` to `active` only after a person has confirmed the row, and set `last_verified` and `verified_by` to the date and initials of that person.

## Summary

| Result | Rows |
|---|---|
| Matches the official page (name, phone, address, hours) | SLA-003, SLA-005, SLA-006, SLA-008, SLA-009, SLA-010, SLA-011, SLA-012, SLA-013, SLA-014, SLA-015 |
| Needs a phone call or a correction before activating | SLA-001, SLA-002, SLA-004, SLA-007 |

## Row by row

| id | Program | Result | Notes |
|---|---|---|---|
| SLA-001 | Ongoing Emergency Food Assistance (Salvation Army Corps Community Center, South LA) | **Call first** | 211 page matches the phone (323) 586-0288, address, and hours. But the website in the sheet (siemoncenter.org) is the Siemon Family Youth & Community Center, which lists no food program. The organization name may be wrong. Call to confirm the food program and correct the website field. |
| SLA-002 | Ongoing Emergency Food Assistance (All Peoples Community Center) | **Call first** | Phone, address, and eligibility match 211. The 211 page requires a **CAID** (not just "ID"). Update `documents_needed` to match. Food pantry hours are not on the website: the sheet shows Friday 9–11:30am, but Saturdays are "call for information." Confirm by phone. |
| SLA-003 | Community center with emergency food (African American Unity Center) | Confirmed | Name, phone (323) 789-7300, address, and hours match the County locator. Eligibility ("South Central area") is not stated on the page. Confirm by phone. |
| SLA-004 | Emergency food and clothing (Holy Cross Community Center) | **Call first** | Name, phone (323) 232-3333, and address match. The page has **no hours**. The service boundary is unclear ("call to confirm"). Get hours and boundary by phone. |
| SLA-005 | Watts YouthSource Center (Watts Labor Community Action Center) | Confirmed | Main number (323) 563-4702, address, hours (M–F 8:30–6), and ages 16–21 match. The page lists a second intake number, (323) 923-1434, which is not in the sheet. Decide which one to publish. |
| SLA-006 | Exposition Park YouthSource Center (Archdiocesan Youth Employment) | Confirmed | Phone (323) 731-8596, address, hours (M–F 8:30–5), and eligibility match. The page's name starts with "Cdd," which looks like a typo on the County page. The sheet name is fine. |
| SLA-007 | Ruth's Place drop-in center (CRCD) | **Call first** | Address matches. The phone (323) 432-2440 is the Housing & Support Services line, not a drop-in line. The page gives no hours and says to fill out an interest form to check eligibility. Get hours and the intake process by phone. |
| SLA-008 | Outpatient mental health (St. Anne's at Crenshaw District) | Confirmed | Phone (213) 381-2931 ext. 716, address, hours (M–F 8–5), and TAY/child services match. Walk-in hours say "contact provider." The sheet's walk_in is blank, which is correct. |
| SLA-009 | ACCESS Center 24/7 Helpline (LA County DMH) | Confirmed | Helpline (800) 854-7771 and 24/7 hours appear on the DMH page under Telephone Hotlines. |
| SLA-010 | Student GoPass | Confirmed | The phone (866) 827-8646 is the TAPTOGO line, which matches the GoPass activation number. The page says K-12, adult school, and community college students are eligible and the card is picked up at school. Free rides run through Sept 30, 2027 for K-12 and adult school students. |
| SLA-011 | LIFE low-income fare program | Confirmed, with a note | The phone (213) 922-2378 is for updating contact information and checking application status. The page's TAP card issue line is (213) 922-3091. Consider publishing both or the one that matches what the row is for. The "cannot combine with GoPass" note matches. |
| SLA-012 | Lighthouse Christian Fellowship (emergency food) | Confirmed | Phone (323) 630-1122, address, hours (M–F 9–5), and eligibility match. |
| SLA-013 | Crenshaw YouthSource Center (City EWDD) | Confirmed | Phone (323) 903-6926, address, hours (M/W/F 9–6, T/Th 9–8), ages 16–24, documents (ID, income, SSN), and appointment-required all match. |
| SLA-014 | Mental health for children and young adults (Tessie Cleveland CSC) | Confirmed | Phone, address, hours (M–F 8–5), and TAY services match. Walk-in hours say "contact provider." |
| SLA-015 | Case management for former foster youth (Sanctuary of Hope) | Confirmed | Phone (323) 786-2413, address, hours (M–F 9–5), and eligibility (ages 18–24, former foster youth or at risk) match. The website uses http. |

## Problems to fix in the sheet itself

1. **`last_verified` is wrong for every row.** All 15 rows say 2026-11-30 and `verified_by` says "Claude web research." No one has checked the phone numbers, so do not leave these dates as they are. After a person confirms a row, update the date and initials.
2. **SLA-001 website:** replace with the food program's own page, or remove it.
3. **SLA-002 documents:** change "ID" to "CAID" as 211 requires.
4. **SLA-011 phone:** match the number to the purpose of the row.
5. **Typos on source pages** (for example "Cdd," "managment," "47Th") are on the government sites, not in the sheet. Do not copy them into the sheet.

## Before any row goes active

- Call each phone number and confirm the name, address, hours, and eligibility.
- For the "Call first" rows, get the missing hours and the intake process.
- Use the 211 LA line (2-1-1) or the provider's line to confirm the food rows, since those change often.
- Record the date and your initials in `last_verified` and `verified_by`.
- Change `status` to `active` only for rows that pass.
