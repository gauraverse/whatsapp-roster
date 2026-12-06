<!-- Replace the line below with a screenshot of the popup / floating panel in action -->
<!-- ![WhatsApp Roster](docs/screenshot.png) -->

<h1 align="center">WhatsApp Roster</h1>

<p align="center">
  A set-and-go contact list builder for <a href="https://web.whatsapp.com">WhatsApp Web</a> —
  rolls up every member of a group, every 1-on-1 chat, or every labelled conversation
  into one clean Excel / CSV / VCard / JSON file, filtered the way you want.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.5.0-00a884" alt="version" />
  <img src="https://img.shields.io/badge/manifest-v3-555" alt="manifest v3" />
  <img src="https://img.shields.io/badge/license-MIT-2b7" alt="MIT license" />
  <img src="https://img.shields.io/badge/data-local--first-3a8" alt="local-first" />
</p>

---

## What it does

A WhatsApp group with a few hundred members is invisible outside WhatsApp —
Export chat gives you message logs, not a tidy contact list, and scrolling to
copy names by hand is a non-starter. **WhatsApp Roster** does the scrolling for
you: it opens the group info panel, clicks through to the full members list,
walks the virtualised list to the bottom, and hands you the whole roster as a
file you can import into Excel, Google Contacts, a CRM, or whatever you use
next.

It also works on your **full 1-on-1 chat list** and on the **labelled chats** a
WhatsApp Business account exposes — same flow, different source.

## Features

| Feature | What you get |
|---|---|
| Three extraction modes | **Group**, **All Chats**, or **Labels** — one tab switch. |
| Resilient scroll engine | Overlapping viewport scrolls, wheel-event fallback, scroll-stuck jolts, locale-aware member counts (handles `1,008 more`, `1.008 weitere`, `1 008 plus`). |
| Privacy-ID aware | Detects WhatsApp's modern `@lid` (Linked ID) format and marks those rows so you know the phone was hidden by WhatsApp itself. |
| Clean export schema | Name, Phone, Country, Country Code, Saved (Yes/No), Admin, Business, Privacy Masked, Source — all columns earn their place. |
| Four export formats | CSV with UTF-8 BOM (opens in Excel), native XLSX, standard vCard 3.0, pretty-printed JSON. |
| Country chips | Top 8 countries from your extraction, by count, with flag emojis — click to filter. |
| Live search + filter | Search any field; filter by Saved / Unsaved / Admin / Business / Country. |
| Dashboard preview | Scrollable preview of up to 60 contacts with badges, so you check before you export. |
| Lifetime counter | A live ⚡ counter of total contacts ever extracted, surfaced in both the popup and the on-page panel. |
| Local-first | Nothing leaves your browser — no servers, no analytics, no accounts. |

## Why I built it

> I was running a WhatsApp community and wanted the member list in a
> spreadsheet — not a transcript of messages, just the people. Export chat
> doesn't do that. Every extension I tried either stopped scrolling after one
> screen of members, showed US numbers as "Unknown", or made me pay before I
> could see if it worked. So I built one that keeps scrolling until the
> virtualiser runs out, maps every country code I could find, and writes an
> Excel I'd actually send to my team.

## Installation

### Option 1 — Download the latest release
Grab the ZIP from [Releases](../../releases/latest) and extract it.

### Option 2 — Clone the repo
```bash
git clone https://github.com/gauraverse/whatsapp-roster.git
```

### Then load it into your browser
1. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select the extension folder (the one containing `manifest.json`).
4. Open [web.whatsapp.com](https://web.whatsapp.com), log in, then click the Roster icon to start.

## Usage

| Action | How |
|---|---|
| Extract a group's members | Open the group → click the extension icon → **Extract members**. |
| Extract every 1-on-1 chat | Switch to **All Chats** tab → **Extract**. |
| Extract WhatsApp Business labels | Filter the sidebar by a label first → switch to **Labels** → **Extract**. |
| Filter the results | Use the search box, or click Saved / Unsaved / Admin / Business / 🇮🇳 India chips. |
| Download the result | Click **CSV**, **XLSX**, **VCard**, or **JSON** — exports always reflect the active filters. |
| Reopen downloads later | Pop open the extension again — the last extraction is restored until you run a new one. |
| On-page panel | Click **Show floating panel** — same download row lives on top of WhatsApp Web. |

## How it works

A Manifest V3 service worker plus a content script on `web.whatsapp.com`,
organized into focused pieces:

- **`content.js`** — runs on web.whatsapp.com and does the work. Three jobs:
  - **Dialog opener**: clicks the right-pane *View all (X more)* link and
    waits for the center modal to render.
  - **Scroll engine**: finds the real scroll container (tested by actually
    writing to `scrollTop` and watching it move), walks the virtualised list
    with overlapping viewport steps, falls back to `WheelEvent` when
    `scrollTop` writes are ignored, and nudges the virtualiser with a
    scroll-jolt when it stalls.
  - **Row extractor**: reads each row's `data-id` for a `@c.us` phone;
    for modern `@lid` IDs the phone is privacy-masked, so it falls back to
    `title` / `aria-label` / visible text and marks the row as **Privacy
    Masked** when nothing usable survives.
- **`popup.html` / `popup.js`** — the dashboard: mode tabs, search, filter
  chips, country chips, scrollable preview, download grid, lifetime counter.
- **`background.js`** — first-run opens `web.whatsapp.com` for you. That's it.
- **Exports** — the XLSX writer is hand-rolled (OOXML + a tiny STORE-mode
  ZIP), so the extension stays small and ships no third-party code.

## Privacy

**Local-first. No servers, no analytics, no third parties.** Everything runs in
your own browser. Rows you extract live in `chrome.storage.local`; files you
download land in your own Downloads folder. The extension only runs on
`https://web.whatsapp.com/*`.

It requests the minimum permissions it needs to do its job:

| Permission | Why |
|---|---|
| `activeTab` | Act on the WhatsApp Web tab when you click the icon |
| `scripting` | Inject the extractor into web.whatsapp.com |
| `storage` | Remember the last extraction + the lifetime counter |
| `downloads` | Save CSV / XLSX / VCard / JSON into your Downloads folder |

## Compatibility

Chromium browsers (Chrome, Edge, Brave, Arc) on Manifest V3. Because WhatsApp
Web is not a public API, Meta's occasional UI reshuffles can shift the markup.
The row-reading selectors are centralised in `content.js` and are built with
stable ARIA signals (`role="listitem"`, `role="dialog"`, `data-id`) and
multiple fallbacks per field — most UI tweaks won't break it.

## Changelog

### v2.5.0
- **`@lid` privacy-ID support.** Modern WhatsApp Web often uses privacy-masked
  Linked IDs instead of the older `<phone>@c.us` form. The extractor now
  recognises both, surfaces a dedicated **Privacy Masked** column in every
  export, and falls back through `title` / `aria-label` / visible text / a
  secondary text scan before giving up on a row's phone.
- **Session Warmer-style footer** across both popup and floating panel: centred
  *Made with ❤ by Gaurav*, divider, then ⚡ `<count>` TOTAL EXTRACTED on the
  left and `V2.5 • LOCAL & PRIVATE` on the right.
- **Shared export schema.** Popup and content script now share one `HEADERS`
  array and one row-to-array mapper, so CSV, XLSX, VCard, and JSON can never
  drift apart again.

### v2.4.0
- Real extension icon used in the popup header and on-page panel (replaced the
  placeholder emoji), so the toolbar, popup, and panel all show the same mark.
- Popup header and footer now stay pinned; only the dashboard body scrolls.
- Lifetime counter switched from counting runs to counting **contacts**.

### v2.3.0
- CSV/XLSX schema expanded: **Country**, **Country Code**, **Saved**,
  **Admin**, **Business**, **Source**.
- VCard export (vCard 3.0) added, with per-contact notes (admin / business /
  country).
- Floating panel + popup now restore the last extraction from
  `chrome.storage.local` after navigation.
- Phone detector accepts US parens, dots, and dashes; pushnames (`~ Aakash`)
  correctly classified as **Unsaved**.

### v2.2.0
- Group-size hint parser now handles thousand separators
  (`1,008 more`, `1.008`, `1 008`, `1 008`).
- Wheel-event scroll fallback for virtualisers that ignore `scrollTop` writes.
- Adaptive patience thresholds for 500+ member groups.

### v2.1.0
- Renamed to **WhatsApp Roster**.

### v2.0.0
- Three modes: **Group**, **All Chats**, **Labels**.
- Country filter with flag chips.
- VCard export.
- Live search and stats dashboard.

### v1.2.0
- Verified scroll-container detection. Handles 1000+ member groups.

### v1.1.0
- Clicks *View all* to open the center modal with the full member list.

### v1.0.0
- Initial release.

## License

[MIT](LICENSE) (c) 2026 Gaurav

---

<p align="center">
  Made with &#9829; by <a href="https://tools.gauraverse.com">Gaurav</a> —
  part of <a href="https://tools.gauraverse.com">tools.gauraverse.com</a>
</p>
