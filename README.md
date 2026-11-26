# Advanced Email Finder (Local)

A privacy-first Chrome extension (Manifest V3) for **saving and organizing business contacts**. It launches LinkedIn people searches in your own logged-in session, captures the profile you are currently viewing, and stores everything in `chrome.storage.local`.

> **What it is not:** it does not crawl LinkedIn, auto-visit profiles, or harvest emails in bulk. LinkedIn does not expose email addresses in profile pages, so there is nothing reliable to scrape. Emails are either visible in a profile's contact panel, typed by you, or found later through an email-lookup API that **you** configure.

## Features

### Search launcher (popup)

- Enter keywords and optional location, then click **Start search**
- Opens LinkedIn people search in a new tab using your existing session
- **Capture current profile** opens the capture card on the active LinkedIn tab

### Profile capture (LinkedIn)

- A content script runs on `linkedin.com/in/*` profile pages
- Reads the visible name, headline, company, profile URL, and any visible `mailto:` email
- Shows a floating **LeadFinder** card — you review and click **Save lead**
- Auto-show can be turned off in settings, leaving a small "Save this profile" pill
- Handles LinkedIn's single-page navigation, and detects duplicates by profile URL or email
- All selectors live in one place in `src/linkedin.js` for easy repair when LinkedIn changes its markup

### Dashboard

- Stats: total leads, unique emails, emails with a valid format
- Search across name, email, company, job title, source URL, and notes
- Per-lead **Delete**, plus **Clear all** with confirmation
- **Export CSV** (UTF-8 with BOM) and **Copy emails**
- **Find email** button on leads without an email — uses your Hunter.io key (see below)
- Settings: auto-capture toggle and API key, stored locally
- Live refresh when storage changes

## Install

No build step and no dependencies — `src/` is the unpacked extension.

1. Open `chrome://extensions` in Chrome (or any Chromium browser).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `src/` folder.
4. Pin the extension. Chrome will ask you to allow access to `linkedin.com` and `api.hunter.io`.
5. Reload the extension after editing any file, then refresh any open LinkedIn tab.

## Usage

1. **Search:** click the toolbar icon, enter a keyword, and press **Start search**.
2. **Capture:** open a profile from the results. The LeadFinder card appears (or click the pill). Check the fields, add the email if you know it, and click **Save lead**.
3. **Review:** open **Dashboard ↗** to search, export, or clean up leads.
4. **Enrich (optional):** in the dashboard, open *Settings & email lookup*, paste a Hunter.io API key, and click **Find email** on a lead that has a full name and a company domain.

### Optional: Hunter.io email lookup

- Create a key at <https://hunter.io> and paste it into the dashboard settings.
- The key is stored in `chrome.storage.local` and sent **only** to `api.hunter.io`.
- The lookup needs the contact's full name and a company domain. The domain is taken from the lead's non-LinkedIn source URL, a domain-looking company field, or a prompt.
- Results are attached to the lead with a `hunter` badge and consume your Hunter plan quota.
- Nothing is looked up automatically — each lookup is one explicit button click.

## Project structure

```
advanced_email_finder_extension/
├── README.md
├── .gitignore
├── src/                  # extension root (load this folder unpacked)
│   ├── manifest.json     # MV3 manifest: permissions, popup, content script
│   ├── popup.html        # toolbar popup: search launcher + manual form
│   ├── popup.js          # search URL builder, capture message, save/validate
│   ├── linkedin.js       # profile parser + floating capture card
│   ├── dashboard.html    # options page: stats, table, settings
│   ├── dashboard.js      # render, search, delete, CSV, clipboard, Hunter
│   └── styles.css        # shared stylesheet (+ appended extension styles)
└── .claude/
    └── skills/           # local AI skill (gitignored)
```

There is no bundler, test runner, or package manager. The JavaScript is plain browser JS loaded directly by the HTML files or by the content-script declaration.

## Data model

Leads live in a single `leads` array in `chrome.storage.local`:

```json
{
  "leads": [
    {
      "id": "5f2c1a9e-…",
      "name": "Jane Smith",
      "email": "jane@company.com",
      "company": "Company name",
      "title": "Marketing Director",
      "url": "https://www.linkedin.com/in/janesmith",
      "notes": "",
      "source": "linkedin",
      "emailMeta": { "provider": "hunter", "score": 92, "status": "valid", "at": "…" },
      "createdAt": "2026-11-27T09:00:00.000Z"
    }
  ]
}
```

| Field | Type | Notes |
|---|---|---|
| `id` | string | `crypto.randomUUID()` |
| `name` | string | optional |
| `email` | string | optional; lowercased when present |
| `company` | string | optional |
| `title` | string | optional |
| `url` | string | optional; profile or source link |
| `notes` | string | optional |
| `source` | string | `manual`, `linkedin`, or omitted for older leads |
| `emailMeta` | object | optional; set when an email was found via an API |
| `createdAt` | string | ISO 8601 timestamp |

Settings live under a separate `settings` key:

```json
{ "autoCapture": true, "hunterApiKey": "" }
```

CSV exports use `name,email,company,title,url,notes,source,createdAt`.

## Permissions & privacy

| Permission | Why |
|---|---|
| `storage` | Save leads and settings in `chrome.storage.local` |
| `tabs` | Read the active tab URL for **Capture current profile**; open search tabs |
| `https://*.linkedin.com/*` | Let the content script read the profile you are viewing |
| `https://api.hunter.io/*` | Send an email lookup only when you click **Find email** |

- Lead data never leaves the browser.
- The only outbound request the extension can make is the Hunter lookup you trigger.
- The Hunter key is stored locally in plain text inside the Chrome profile.
- Clearing browser data or removing the extension deletes all leads, settings, and the key.

## Limitations

- **No bulk scraping.** The extension only reads the profile page currently open. There is no crawler, queue, or background navigation.
- **Emails are rarely visible on LinkedIn.** They appear only if a contact shares them. For everyone else use a manual entry or the Hunter lookup.
- LinkedIn changes its DOM often; the selectors in `src/linkedin.js` are best-effort and may need updates.
- Format validation is syntax-only. Hunter results can be missing, outdated, or wrong; its `score` is a confidence hint, not a guarantee.
- Hunter's free plan is limited (for example 25 searches/month) and requires a key.
- No automated tests, linting, or CI.
- No icons are declared in the manifest, so Chrome shows the default placeholder.

## Responsible use

Automating LinkedIn at scale violates its User Agreement and will get accounts restricted. Bulk email harvesting is also regulated (GDPR, CAN-SPAM, and similar). This extension is deliberately human-paced: you browse, you confirm each save, and you trigger each lookup.

Only collect and contact people whose information you are permitted to use.

## Development notes

- `styles.css` starts as one minified line; new rules are appended in a readable block. A full Prettier pass would rewrite the first line.
- The `leads` shape is the contract between `popup.js`, `linkedin.js`, and `dashboard.js`. Update all three and migrate existing data if it changes.
- Test changes by reloading the extension, refreshing a LinkedIn profile tab, and exercising both the popup and dashboard.
- Debug the popup with right-click → **Inspect**; debug the content script in the LinkedIn tab's DevTools console.
