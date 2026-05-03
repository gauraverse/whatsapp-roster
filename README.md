# WhatsApp Roster — Contact List Builder

A Chrome / Edge / Brave extension that builds a complete **roster** of contacts from any WhatsApp group, your full chat list, or WhatsApp Business labels — and exports them to **Excel (.xlsx)**, **CSV**, **VCard (.vcf)**, or **JSON**.

> **Made with ❤ by [Gaurav](https://tools.gauraverse.com)**

No accounts. No cloud. No telemetry. Everything runs locally in your browser.

---

## Features

**Three extraction sources** — pick a tab, click Extract:

- **👥 Group** — every member of the currently open group. Opens the "View all" modal automatically and scrolls until every member is captured (tested on 1000+ member groups).
- **💬 All Chats** — every 1-on-1 conversation in your sidebar. Skips groups and broadcasts.
- **🏷 Labels** — for WhatsApp Business: filter the chat list by a label first, then click Extract.

**Powerful filtering** — after extraction:

- Live **search** by name, phone, or country
- **Type chips**: All / ⭐ Saved / ❓ Unsaved / 👑 Admin / 💼 Business (last two appear only when relevant)
- **Country chips** with flag emojis showing your top countries by count — click to filter

**Four export formats** — every export respects your filters:

- **CSV** — UTF-8 BOM, opens cleanly in Excel including Hindi / Marathi / emojis
- **Excel (.xlsx)** — native format, handwritten OOXML zip (no SheetJS)
- **VCard (.vcf)** — standard vCard 3.0; drop on a phone or import into iCloud / Google Contacts
- **JSON** — for developers

**Extra fields beyond the basics** — every row includes Name, Phone, Country, Country Code, Saved (Yes/No), **Admin (Yes/No)**, **Business (Yes/No)**, Source.

---

## Install (developer / unpacked mode)

1. **Download** this folder to your computer.
2. Open Chrome and go to `chrome://extensions/` (Edge: `edge://extensions/`, Brave: `brave://extensions/`).
3. Toggle **Developer mode** ON (top-right).
4. Click **Load unpacked** and select the `whatsapp-group-extractor` folder.
5. The 📇 icon appears in your toolbar — pin it for easy access.

---

## How to use

1. Open **https://web.whatsapp.com** and log in.
2. Click the WhatsApp Roster icon in your toolbar.
3. Pick a tab — **Group**, **All Chats**, or **Labels**.
4. Click **⚡ Extract**. Live progress shows in the popup.
5. After extraction, use the search box and chips to filter, then click any export button.

The downloaded file is named with the source and timestamp, e.g. `whatsapp_chats_20260503_1142.xlsx`.

---

## Privacy

- All extraction happens **inside your browser**, on your already-logged-in WhatsApp Web tab.
- The extension makes **no network requests** — no API calls, no analytics, no remote servers.
- Files save to your local **Downloads** folder via the browser's standard download API.

---

## Legal & ethical use

- This tool reads data already visible to you as a member of a group or chat. It does not bypass any permission or encryption.
- WhatsApp's Terms of Service prohibit automated bulk messaging and scraping at scale. **Use only on groups you own / administer or where you have the participants' consent**, and don't use the extracted numbers for spam.
- DPDP Act (India), GDPR, and most regional privacy laws treat phone numbers as personal data. Have a lawful basis (consent, legitimate interest) before storing or sharing the output.
- This extension is an unofficial enhancement for WhatsApp™ Web and is not affiliated with, endorsed by, or related in any way to WhatsApp LLC. WhatsApp is a trademark of WhatsApp LLC.

---

## Version history

- **2.1** — Renamed to WhatsApp Roster. Cleaner branding.
- **2.0** — Added All Chats and Labels modes. Country filter with flag emojis. VCard export. Live search and stats dashboard. Admin / business detection.
- **1.2** — Robust scroll engine for huge groups (1000+ members). Verified scroll containers.
- **1.1** — Click "View all" to open center modal for full member list. Removed auto-show panel.
- **1.0** — Initial release.

---

Made with ❤ by [Gaurav](https://tools.gauraverse.com)
