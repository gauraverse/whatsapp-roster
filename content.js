/* ============================================================================
 * WhatsApp Roster — content script
 * Runs inside web.whatsapp.com
 *
 * Strategy:
 *   1. Inject a floating panel that the user can drag/use to trigger extraction.
 *   2. When extraction starts:
 *        a. Open the currently selected group's "Group Info" pane (click header).
 *        b. Locate the participants list inside the pane.
 *        c. Auto-scroll the participants container to load all members
 *           (WhatsApp uses a virtualized list — only visible rows are in DOM).
 *        d. For each row: read the name and the phone number.
 *           - For unsaved contacts, the phone is shown directly as the title.
 *           - For saved contacts, only the saved name is shown; we attempt to
 *             read the phone from data-id / aria-label / sub-text fallbacks.
 *   3. Deduplicate, then send the rows back to the popup which downloads the file.
 *
 * Notes:
 *   - WhatsApp Web ships obfuscated CSS class names that change between releases,
 *     so we never rely on classes. We rely on stable signals:
 *       role="listitem", role="list", role="button"
 *       aria-label, title, dir="auto", data-id
 * ========================================================================== */

(() => {
  // Guard against double injection (extension reloaded / SPA navigation)
  if (window.__waGroupExtractorInjected__) return;
  window.__waGroupExtractorInjected__ = true;

  // ---------- tiny utility helpers ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // Accepts international phone formatting: parens, dots, spaces, dashes.
  // E.g. "+1 (251) 372-9187", "+44.7777.777777", "+91-987-654-3210".
  // Requires leading + and trailing digit so we don't false-match "+text".
  const PHONE_RE = /\+\d[\d\s\-\.\(\)]{5,25}\d/;

  const normalizePhone = (raw) => {
    if (!raw) return "";
    const m = raw.match(PHONE_RE);
    if (!m) return "";
    const digits = m[0].replace(/[^\d]/g, "");
    // E.164: 7-15 digits total. Reject anything outside that range.
    if (digits.length < 7 || digits.length > 15) return "";
    return "+" + digits;
  };

  const looksLikePhone = (str) => {
    if (!str || !PHONE_RE.test(str)) return false;
    const digits = str.replace(/[^\d]/g, "");
    return digits.length >= 7 && digits.length <= 15;
  };

  // WhatsApp prefixes "pushnames" (the user's WhatsApp display name shown when
  // they're NOT in your address book) with "~". So "~ Aakash" means: not saved,
  // their profile name is Aakash.
  const isPushName = (s) => /^\s*~/.test(s || "");

  // ---------- Country code lookup (sorted longest-prefix-first) ----------
  // Used to derive country/flag/code from any +E164 phone number.
  const COUNTRY_CODES = [
    ["1242","Bahamas","🇧🇸"],["1246","Barbados","🇧🇧"],["1264","Anguilla","🇦🇮"],["1268","Antigua","🇦🇬"],
    ["1284","BVI","🇻🇬"],["1340","USVI","🇻🇮"],["1345","Cayman","🇰🇾"],["1441","Bermuda","🇧🇲"],
    ["1473","Grenada","🇬🇩"],["1649","Turks & Caicos","🇹🇨"],["1664","Montserrat","🇲🇸"],
    ["1670","N. Mariana","🇲🇵"],["1671","Guam","🇬🇺"],["1684","Am. Samoa","🇦🇸"],
    ["1721","Sint Maarten","🇸🇽"],["1758","Saint Lucia","🇱🇨"],["1767","Dominica","🇩🇲"],
    ["1784","St Vincent","🇻🇨"],["1787","Puerto Rico","🇵🇷"],["1809","Dominican R.","🇩🇴"],
    ["1829","Dominican R.","🇩🇴"],["1849","Dominican R.","🇩🇴"],["1868","Trinidad","🇹🇹"],
    ["1869","St Kitts & Nevis","🇰🇳"],["1876","Jamaica","🇯🇲"],["1939","Puerto Rico","🇵🇷"],
    ["212","Morocco","🇲🇦"],["213","Algeria","🇩🇿"],["216","Tunisia","🇹🇳"],["218","Libya","🇱🇾"],
    ["220","Gambia","🇬🇲"],["221","Senegal","🇸🇳"],["222","Mauritania","🇲🇷"],["223","Mali","🇲🇱"],
    ["224","Guinea","🇬🇳"],["225","Côte d'Ivoire","🇨🇮"],["226","Burkina Faso","🇧🇫"],["227","Niger","🇳🇪"],
    ["228","Togo","🇹🇬"],["229","Benin","🇧🇯"],["230","Mauritius","🇲🇺"],["231","Liberia","🇱🇷"],
    ["232","Sierra Leone","🇸🇱"],["233","Ghana","🇬🇭"],["234","Nigeria","🇳🇬"],["235","Chad","🇹🇩"],
    ["236","CAR","🇨🇫"],["237","Cameroon","🇨🇲"],["238","Cape Verde","🇨🇻"],["239","São Tomé","🇸🇹"],
    ["240","Eq. Guinea","🇬🇶"],["241","Gabon","🇬🇦"],["242","Congo","🇨🇬"],["243","DR Congo","🇨🇩"],
    ["244","Angola","🇦🇴"],["245","Guinea-Bissau","🇬🇼"],["248","Seychelles","🇸🇨"],["249","Sudan","🇸🇩"],
    ["250","Rwanda","🇷🇼"],["251","Ethiopia","🇪🇹"],["252","Somalia","🇸🇴"],["253","Djibouti","🇩🇯"],
    ["254","Kenya","🇰🇪"],["255","Tanzania","🇹🇿"],["256","Uganda","🇺🇬"],["257","Burundi","🇧🇮"],
    ["258","Mozambique","🇲🇿"],["260","Zambia","🇿🇲"],["261","Madagascar","🇲🇬"],["262","Réunion","🇷🇪"],
    ["263","Zimbabwe","🇿🇼"],["264","Namibia","🇳🇦"],["265","Malawi","🇲🇼"],["266","Lesotho","🇱🇸"],
    ["267","Botswana","🇧🇼"],["268","Eswatini","🇸🇿"],["269","Comoros","🇰🇲"],["291","Eritrea","🇪🇷"],
    ["297","Aruba","🇦🇼"],["298","Faroe Is.","🇫🇴"],["299","Greenland","🇬🇱"],
    ["350","Gibraltar","🇬🇮"],["351","Portugal","🇵🇹"],["352","Luxembourg","🇱🇺"],["353","Ireland","🇮🇪"],
    ["354","Iceland","🇮🇸"],["355","Albania","🇦🇱"],["356","Malta","🇲🇹"],["357","Cyprus","🇨🇾"],
    ["358","Finland","🇫🇮"],["359","Bulgaria","🇧🇬"],["370","Lithuania","🇱🇹"],["371","Latvia","🇱🇻"],
    ["372","Estonia","🇪🇪"],["373","Moldova","🇲🇩"],["374","Armenia","🇦🇲"],["375","Belarus","🇧🇾"],
    ["376","Andorra","🇦🇩"],["377","Monaco","🇲🇨"],["378","San Marino","🇸🇲"],["380","Ukraine","🇺🇦"],
    ["381","Serbia","🇷🇸"],["382","Montenegro","🇲🇪"],["383","Kosovo","🇽🇰"],["385","Croatia","🇭🇷"],
    ["386","Slovenia","🇸🇮"],["387","Bosnia","🇧🇦"],["389","N. Macedonia","🇲🇰"],["420","Czechia","🇨🇿"],
    ["421","Slovakia","🇸🇰"],["423","Liechtenstein","🇱🇮"],["500","Falklands","🇫🇰"],["501","Belize","🇧🇿"],
    ["502","Guatemala","🇬🇹"],["503","El Salvador","🇸🇻"],["504","Honduras","🇭🇳"],["505","Nicaragua","🇳🇮"],
    ["506","Costa Rica","🇨🇷"],["507","Panama","🇵🇦"],["509","Haiti","🇭🇹"],["591","Bolivia","🇧🇴"],
    ["592","Guyana","🇬🇾"],["593","Ecuador","🇪🇨"],["594","Fr. Guiana","🇬🇫"],["595","Paraguay","🇵🇾"],
    ["597","Suriname","🇸🇷"],["598","Uruguay","🇺🇾"],["670","Timor-Leste","🇹🇱"],["673","Brunei","🇧🇳"],
    ["675","PNG","🇵🇬"],["676","Tonga","🇹🇴"],["677","Solomon Is.","🇸🇧"],["678","Vanuatu","🇻🇺"],
    ["679","Fiji","🇫🇯"],["680","Palau","🇵🇼"],["685","Samoa","🇼🇸"],["687","New Caledonia","🇳🇨"],
    ["689","Fr. Polynesia","🇵🇫"],["850","North Korea","🇰🇵"],["852","Hong Kong","🇭🇰"],["853","Macau","🇲🇴"],
    ["855","Cambodia","🇰🇭"],["856","Laos","🇱🇦"],["880","Bangladesh","🇧🇩"],["886","Taiwan","🇹🇼"],
    ["960","Maldives","🇲🇻"],["961","Lebanon","🇱🇧"],["962","Jordan","🇯🇴"],["963","Syria","🇸🇾"],
    ["964","Iraq","🇮🇶"],["965","Kuwait","🇰🇼"],["966","Saudi Arabia","🇸🇦"],["967","Yemen","🇾🇪"],
    ["968","Oman","🇴🇲"],["970","Palestine","🇵🇸"],["971","UAE","🇦🇪"],["972","Israel","🇮🇱"],
    ["973","Bahrain","🇧🇭"],["974","Qatar","🇶🇦"],["975","Bhutan","🇧🇹"],["976","Mongolia","🇲🇳"],
    ["977","Nepal","🇳🇵"],["992","Tajikistan","🇹🇯"],["993","Turkmenistan","🇹🇲"],["994","Azerbaijan","🇦🇿"],
    ["995","Georgia","🇬🇪"],["996","Kyrgyzstan","🇰🇬"],["998","Uzbekistan","🇺🇿"],
    ["20","Egypt","🇪🇬"],["27","South Africa","🇿🇦"],["30","Greece","🇬🇷"],["31","Netherlands","🇳🇱"],
    ["32","Belgium","🇧🇪"],["33","France","🇫🇷"],["34","Spain","🇪🇸"],["36","Hungary","🇭🇺"],
    ["39","Italy","🇮🇹"],["40","Romania","🇷🇴"],["41","Switzerland","🇨🇭"],["43","Austria","🇦🇹"],
    ["44","UK","🇬🇧"],["45","Denmark","🇩🇰"],["46","Sweden","🇸🇪"],["47","Norway","🇳🇴"],
    ["48","Poland","🇵🇱"],["49","Germany","🇩🇪"],["51","Peru","🇵🇪"],["52","Mexico","🇲🇽"],
    ["53","Cuba","🇨🇺"],["54","Argentina","🇦🇷"],["55","Brazil","🇧🇷"],["56","Chile","🇨🇱"],
    ["57","Colombia","🇨🇴"],["58","Venezuela","🇻🇪"],["60","Malaysia","🇲🇾"],["61","Australia","🇦🇺"],
    ["62","Indonesia","🇮🇩"],["63","Philippines","🇵🇭"],["64","New Zealand","🇳🇿"],["65","Singapore","🇸🇬"],
    ["66","Thailand","🇹🇭"],["81","Japan","🇯🇵"],["82","South Korea","🇰🇷"],["84","Vietnam","🇻🇳"],
    ["86","China","🇨🇳"],["90","Turkey","🇹🇷"],["91","India","🇮🇳"],["92","Pakistan","🇵🇰"],
    ["93","Afghanistan","🇦🇫"],["94","Sri Lanka","🇱🇰"],["95","Myanmar","🇲🇲"],["98","Iran","🇮🇷"],
    ["1","USA/Canada","🇺🇸"],["7","Russia/KZ","🇷🇺"],
  ];

  const lookupCountry = (phone) => {
    if (!phone || phone[0] !== "+") return { code: "", name: "Unknown", flag: "🌐" };
    const digits = phone.slice(1).replace(/[^\d]/g, "");
    if (!digits) return { code: "", name: "Unknown", flag: "🌐" };
    for (const [code, name, flag] of COUNTRY_CODES) {
      if (digits.startsWith(code)) return { code, name, flag };
    }
    return { code: "", name: "Unknown", flag: "🌐" };
  };

  // Add country fields onto each row
  const augmentWithCountry = (rows) =>
    rows.map((r) => {
      const c = lookupCountry(r.phone);
      return { ...r, countryCode: c.code, countryName: c.name, countryFlag: c.flag };
    });

  // ---------- Persistent state (last extraction + lifetime counter) ----------
  // Stored in chrome.storage.local so both the popup and the in-page panel
  // can render the download buttons / counter and survive page navigation.
  const STORAGE_KEY = "wa_roster_last";
  const COUNTER_KEY = "wa_roster_count";

  const saveLastExtraction = async (data) => {
    try {
      await chrome.storage.local.set({
        [STORAGE_KEY]: { ...data, savedAt: Date.now() }
      });
    } catch (e) { /* storage may be unavailable; ignore */ }
  };

  const loadLastExtraction = async () => {
    try {
      const got = await chrome.storage.local.get(STORAGE_KEY);
      return got[STORAGE_KEY] || null;
    } catch (e) { return null; }
  };

  const incrementCounterBy = async (n) => {
    try {
      const got = await chrome.storage.local.get(COUNTER_KEY);
      const next = (got[COUNTER_KEY] || 0) + (n || 0);
      await chrome.storage.local.set({ [COUNTER_KEY]: next });
      return next;
    } catch (e) { return 0; }
  };

  const loadCounter = async () => {
    try {
      const got = await chrome.storage.local.get(COUNTER_KEY);
      return got[COUNTER_KEY] || 0;
    } catch (e) { return 0; }
  };

  // Status broadcaster — both updates the floating panel AND messages the popup
  const status = (msg, data = {}) => {
    try {
      chrome.runtime.sendMessage({ type: "WA_EXTRACT_STATUS", msg, ...data });
    } catch (_) { /* popup may be closed — ignore */ }
    const el = document.getElementById("wa-extr-status");
    if (el) el.textContent = msg;
    const bar = document.getElementById("wa-extr-progress-bar");
    if (bar && data.total) {
      const pct = Math.min(100, Math.round((data.count / data.total) * 100));
      bar.style.width = pct + "%";
    } else if (bar && data.count) {
      // No total known — pulse a small indicator
      bar.style.width = "40%";
      bar.classList.add("indeterminate");
    }
  };

  // ---------- finding the right WhatsApp Web panels ----------

  /**
   * The "right pane" that opens with group info / contact info.
   * WhatsApp marks it with role="complementary" or it lives inside #app > div > div > div > div:nth-child(4).
   * We try multiple stable signals.
   */
  const getRightPane = () => {
    const byRole = document.querySelector('div[role="complementary"]');
    if (byRole) return byRole;
    // Fallback — last "div" panel inside the main app shell
    const app = document.getElementById("app");
    if (!app) return null;
    const panels = app.querySelectorAll("div > div > div > div");
    return panels[panels.length - 1] || null;
  };

  /**
   * The center "Search members" dialog that opens after clicking "View all".
   * It contains the FULL member list (the right pane only shows ~5-6).
   * We identify it by being a role="dialog" that contains a list of members
   * AND a search field at the top.
   */
  const getMembersDialog = () => {
    const dialogs = document.querySelectorAll('div[role="dialog"]');
    for (const d of dialogs) {
      const hasList = !!d.querySelector('div[role="listitem"]');
      if (!hasList) continue;
      const text = (d.textContent || "").toLowerCase();
      const hasSearchUI =
        !!d.querySelector('input, [contenteditable="true"]') ||
        text.includes("search members") ||
        text.includes("search contacts");
      if (hasSearchUI) return d;
    }
    return null;
  };

  /**
   * Header of the currently-open conversation. Clicking it opens the group info
   * panel on the right. We find it by looking for a header element containing
   * the chat title.
   */
  const getChatHeader = () => {
    // The conversation header sits in a region with role="main" and contains a
    // <header> element. We click on it to toggle the right pane.
    const main = document.querySelector('div[role="main"]') ||
                 document.querySelector('#main');
    if (!main) return null;
    return main.querySelector("header");
  };

  /**
   * Open group info if not already open.
   */
  const openGroupInfo = async () => {
    let pane = getRightPane();
    // If the right pane already shows the group info (has a "Group info" heading)
    // or contains a participants list, we're done.
    if (pane && pane.querySelector('div[role="list"], div[role="listitem"]')) {
      // Heuristic: contact info also has a "list" but it's a single-action list.
      // We accept either; if it's the wrong pane the participant detection
      // below will simply find 0 rows and we'll bail out cleanly.
      return pane;
    }
    const header = getChatHeader();
    if (!header) {
      throw new Error("Open a group chat first — no conversation is selected.");
    }
    header.click();
    // Wait for pane to populate
    for (let i = 0; i < 30; i++) {
      await sleep(150);
      pane = getRightPane();
      if (pane && pane.querySelector('div[role="list"], div[role="listitem"]')) {
        return pane;
      }
    }
    throw new Error("Could not open Group Info panel. Make sure a group is selected.");
  };

  /**
   * Click the "View all (X more)" / "View all 247" / "See all" button to open
   * the center modal with ALL members. Returns the dialog element if it opens,
   * otherwise null (small groups have no "View all" — they're shown inline).
   */
  const expandParticipantsList = async (pane) => {
    // First check if a members dialog is already open from a previous click
    const existing = getMembersDialog();
    if (existing) return existing;

    // Find the button by its visible text
    const buttons = $$('div[role="button"], button', pane);
    let viewAllBtn = null;
    for (const b of buttons) {
      const t = (b.textContent || "").trim().toLowerCase();
      // Matches "view all", "view all 247", "view all (42 more)", "see all"
      if (/^(view all|see all)\b/.test(t)) {
        viewAllBtn = b;
        break;
      }
    }

    if (!viewAllBtn) return null; // group is small, list is inline in the pane

    viewAllBtn.click();

    // Wait for the dialog to render
    for (let i = 0; i < 40; i++) {
      await sleep(150);
      const dlg = getMembersDialog();
      if (dlg && dlg.querySelectorAll('div[role="listitem"]').length > 0) {
        return dlg;
      }
    }
    return null;
  };

  /**
   * Close the members dialog if we opened it. Looks for the X / close button.
   */
  const closeMembersDialog = (dialog) => {
    if (!dialog) return;
    // Look for a close button (typically aria-label="Close" or a button at the top)
    const closeBtn =
      dialog.querySelector('[aria-label="Close" i]') ||
      dialog.querySelector('div[role="button"][aria-label]') ||
      dialog.querySelector('button[aria-label]');
    if (closeBtn) closeBtn.click();
    else {
      // Fallback: press Escape
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    }
  };

  /**
   * Find the scrollable container that actually scrolls.
   * We try several strategies in order, and verify by writing to scrollTop
   * and seeing if it sticks. WhatsApp Web changes this regularly so we
   * try lots of candidates.
   */
  const findScrollableCandidates = (root) => {
    const items = $$('div[role="listitem"]', root);
    const candidates = new Set();

    // Strategy 1: walk up from each of the first few listitems
    for (const it of items.slice(0, 3)) {
      let el = it.parentElement;
      while (el && el !== document.body) {
        const cs = getComputedStyle(el);
        const okOverflow = ["auto", "scroll", "overlay"].includes(cs.overflowY);
        if (okOverflow && el.scrollHeight > el.clientHeight + 5) {
          candidates.add(el);
        }
        el = el.parentElement;
      }
    }

    // Strategy 2: check direct descendants for any tall scrollable div
    $$("div", root).forEach((el) => {
      if (el.scrollHeight > el.clientHeight + 50) {
        const cs = getComputedStyle(el);
        if (["auto", "scroll", "overlay"].includes(cs.overflowY)) {
          candidates.add(el);
        }
      }
    });

    // Strategy 3: the root itself if it scrolls
    if (root.scrollHeight > root.clientHeight + 5) {
      candidates.add(root);
    }

    return [...candidates];
  };

  /**
   * Verify a candidate by trying to scroll it and checking scrollTop changed.
   * Returns the first candidate that actually scrolls, or the largest by height.
   */
  const verifyScrollContainer = async (candidates) => {
    for (const el of candidates) {
      const before = el.scrollTop;
      el.scrollTop = before + 100;
      // Browser may clamp; that's fine, we just need *some* movement
      await sleep(50);
      if (el.scrollTop !== before) {
        el.scrollTop = before; // restore
        return el;
      }
    }
    // Fallback: return the candidate with the most content
    return candidates.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || null;
  };

  const getScrollContainer = async (root) => {
    const candidates = findScrollableCandidates(root);
    if (!candidates.length) return null;
    return await verifyScrollContainer(candidates);
  };

  // ---------- extraction of a single row ----------

  /**
   * Given a [role="listitem"] element representing a member row, return
   * { name, phone, raw } or null if the row isn't a participant.
   */
  const extractFromRow = (row) => {
    // Skip rows that are clearly not member rows (search box, "Add member" etc.)
    const text = (row.textContent || "").trim();
    if (!text) return null;
    if (/^(add member|invite to group via link|search)$/i.test(text)) return null;

    // 1) Try data-id attribute on the row or any descendant.
    //    WhatsApp uses two formats:
    //      - "1234567890@c.us"  → individual contact, phone in plain digits
    //      - "1234567890@lid"   → privacy-masked Linked ID (modern WA builds)
    //    Only @c.us gives us a usable phone directly. For @lid, we fall back
    //    to the row's other signals (title/aria-label/visible text).
    let phone = "";
    let hasLid = false;
    const idEls = [row, ...$$("[data-id]", row)];
    for (const el of idEls) {
      const dataId = el.getAttribute && el.getAttribute("data-id");
      if (!dataId) continue;
      const cus = dataId.match(/(\d{6,15})@c\.us/);
      if (cus) { phone = "+" + cus[1]; break; }
      if (/@lid\b/i.test(dataId)) hasLid = true;
    }

    // 2) Look for any element whose title or aria-label contains a phone number
    if (!phone) {
      const candidates = [row, ...$$('[title], [aria-label]', row)];
      for (const el of candidates) {
        for (const attr of ["title", "aria-label"]) {
          const v = el.getAttribute && el.getAttribute(attr);
          if (looksLikePhone(v)) { phone = normalizePhone(v); break; }
        }
        if (phone) break;
      }
    }

    // 3) Look for any text node inside the row that is a phone number.
    if (!phone) {
      const spans = $$('span[dir="auto"], span', row);
      for (const s of spans) {
        const t = (s.textContent || "").trim();
        if (looksLikePhone(t)) { phone = normalizePhone(t); break; }
      }
    }

    // 4) Secondary line: WhatsApp sometimes puts the phone number on the
    //    row's second line (status/subtitle area). Scan the trailing text
    //    after stripping the main name.
    if (!phone) {
      const match = text.match(PHONE_RE);
      if (match) phone = normalizePhone(match[0]);
    }

    // ----- name -----
    // The first span[dir="auto"] is the displayed name (saved name, or the phone
    // for unsaved contacts). When we already extracted a phone we want the
    // *human* name, which may equal the phone string for unsaved contacts.
    let name = "";
    const nameEl =
      row.querySelector('span[dir="auto"][title]') ||
      row.querySelector('span[dir="auto"]');
    if (nameEl) name = (nameEl.getAttribute("title") || nameEl.textContent || "").trim();

    // Strip the trailing "(You)" that WhatsApp shows for the current user
    name = name.replace(/\s*\(You\)\s*$/i, "").trim();

    // Strip status-line if it leaked into name (rare): names never contain newlines
    name = name.split("\n")[0].trim();

    if (!name && !phone) return null;

    // ---- Determine if name is really a name vs a phone or a pushname ----
    const nameIsPhone = looksLikePhone(name);
    if (nameIsPhone && !phone) phone = normalizePhone(name);
    if (nameIsPhone) name = ""; // we'll surface phone only

    // "Saved" means: there's a real human name AND it's not a phone AND it's
    // not a WhatsApp pushname (those are shown to you because the contact
    // ISN'T in your address book — by definition, not saved).
    const saved = !!name && !nameIsPhone && !isPushName(name);

    // ---- admin / business badges (best-effort across WA Web versions) ----
    // Admins are shown either as a small "Group admin" pill OR via aria-label
    // on a badge element. Match both forms.
    const isAdmin =
      /(^|[\s\W])(group\s*admin|admin)([\s\W]|$)/i.test(text) ||
      !!row.querySelector(
        '[aria-label*="admin" i], [data-testid*="admin" i], [title*="admin" i]'
      );

    // Business accounts have a verified-business checkmark badge. WA renders
    // this as an SVG with aria-label "Verified business" (older builds) or
    // "Verified" (newer). Also match the literal "Business account" label.
    const isBusiness =
      /\bbusiness\s*account\b/i.test(text) ||
      !!row.querySelector(
        '[aria-label*="Verified" i], [data-icon*="verified" i], ' +
        '[data-icon*="business" i], [aria-label*="business account" i]'
      );

    return {
      name,
      phone,
      saved,
      isAdmin,
      isBusiness,
      privacyMasked: hasLid && !phone,
      source: "group",
      raw: text.slice(0, 120)
    };
  };

  // ---------- Chat list (left sidebar) helpers ----------

  /**
   * Find the left sidebar chat list pane. WhatsApp Web has used several
   * structures over time: #pane-side, #side, [aria-label="Chat list"].
   */
  const getChatListPane = () => {
    return (
      document.querySelector("#pane-side") ||
      document.querySelector("#side") ||
      document.querySelector('[aria-label="Chat list" i]') ||
      document.querySelector('div[role="grid"][aria-label*="chat" i]') ||
      document.querySelector("aside") ||
      null
    );
  };

  /**
   * Extract data from a single chat-list row. Skips group chats (we want
   * only 1-1 conversations for "All Chats" mode).
   */
  const extractFromChatRow = (row) => {
    const text = (row.textContent || "").trim();
    if (!text) return null;

    // Look for data-id which encodes the chat type:
    //   <phone>@c.us → individual chat (phone usable)
    //   <id>@lid     → individual chat (privacy-masked, phone hidden)
    //   <id>@g.us    → group chat (skip)
    //   <id>@broadcast → broadcast list (skip)
    //   <id>@newsletter → channel (skip)
    let phone = "";
    let hasLid = false;
    let isGroupRow = false;
    const idEls = [row, ...$$("[data-id]", row)];
    for (const el of idEls) {
      const dataId = el.getAttribute && el.getAttribute("data-id");
      if (!dataId) continue;
      if (/@g\.us|@broadcast|@newsletter/i.test(dataId)) { isGroupRow = true; break; }
      const cus = dataId.match(/(\d{6,15})@c\.us/);
      if (cus) { phone = "+" + cus[1]; break; }
      if (/@lid\b/i.test(dataId)) hasLid = true;
    }
    if (isGroupRow) return null; // not a 1-1 contact

    // Fall back to text-based phone detection
    if (!phone) {
      const spans = $$('span[dir="auto"]', row);
      for (const s of spans) {
        const t = (s.textContent || "").trim();
        if (looksLikePhone(t)) { phone = normalizePhone(t); break; }
      }
    }
    if (!phone) {
      const match = text.match(PHONE_RE);
      if (match) phone = normalizePhone(match[0]);
    }

    // Name (chat title)
    let name = "";
    const titleEl =
      row.querySelector('span[dir="auto"][title]') ||
      row.querySelector('span[dir="auto"]');
    if (titleEl) name = (titleEl.getAttribute("title") || titleEl.textContent || "").trim();
    name = name.replace(/\s*\(You\)\s*$/i, "").trim().split("\n")[0].trim();

    const nameIsPhone = looksLikePhone(name);
    if (nameIsPhone && !phone) phone = normalizePhone(name);
    if (nameIsPhone) name = "";

    // Saved excludes pushnames (the "~ name" pattern WhatsApp uses for
    // contacts not in your address book).
    const saved = !!name && !nameIsPhone && !isPushName(name);

    if (!name && !phone) return null;

    // Business detection in chat row (same logic as group rows)
    const isBusiness =
      /\bbusiness\s*account\b/i.test(text) ||
      !!row.querySelector(
        '[aria-label*="Verified" i], [data-icon*="verified" i], ' +
        '[data-icon*="business" i], [aria-label*="business account" i]'
      );

    return {
      name,
      phone,
      saved,
      isAdmin: false,
      isBusiness,
      privacyMasked: hasLid && !phone,
      source: "chat",
      raw: text.slice(0, 120)
    };
  };

  /**
   * Orchestrator: extract all 1-1 chats from the left sidebar.
   * If the user has applied a label filter (WhatsApp Business), this will
   * only see the filtered chats — which is exactly what "Labels" mode wants.
   */
  const extractChatList = async (modeName) => {
    cancelRequested = false;
    status("Finding chat list…");

    const pane = getChatListPane();
    if (!pane) {
      throw new Error("Could not find the chat list. Open WhatsApp Web first.");
    }

    if (!pane.querySelector('div[role="listitem"]')) {
      throw new Error("Chat list is empty or hidden. Click any chat first to load the list.");
    }

    const scrollEl = await getScrollContainer(pane);
    if (!scrollEl) throw new Error("Could not find a scrollable chat list.");

    const collected = new Map();
    const addRow = (r) => {
      if (!r) return;
      const key = r.phone || ("name:" + r.name);
      if (!collected.has(key)) collected.set(key, r);
    };

    scrollEl.scrollTop = 0;
    await sleep(300);

    let scrollStuckCount = 0;
    let lastSize = 0;
    let sizeStuckCount = 0;
    let round = 0;
    const HARD_CAP = 5000;
    const wait = 600;
    const SCROLL_STUCK_LIMIT = 6;
    const SIZE_STUCK_LIMIT = 20;

    const wheelScroll = (el, deltaY) => {
      try {
        el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY, deltaMode: 0 }));
      } catch (_) {}
    };

    while (round < HARD_CAP && !cancelRequested) {
      round++;

      const rows = $$('div[role="listitem"]', pane);
      for (const r of rows) addRow(extractFromChatRow(r));

      const got = collected.size;
      status(`Scanning ${modeName}… ${got} found`, { count: got });

      const step = Math.max(Math.floor(scrollEl.clientHeight * 0.7), 200);
      const before = scrollEl.scrollTop;
      const maxTop = scrollEl.scrollHeight - scrollEl.clientHeight;
      scrollEl.scrollTop = Math.min(before + step, maxTop);

      await sleep(wait);
      let after = scrollEl.scrollTop;

      if (after <= before + 1) {
        scrollStuckCount++;
        // Try wheel event
        wheelScroll(scrollEl, step);
        await sleep(wait);
        after = scrollEl.scrollTop;
        if (after <= before + 1) {
          // Jolt
          scrollEl.scrollTop = Math.max(0, before - 60);
          await sleep(160);
          scrollEl.scrollTop = before + step;
          await sleep(wait);
        }
        if (scrollStuckCount >= SCROLL_STUCK_LIMIT) {
          scrollEl.scrollTop = scrollEl.scrollHeight;
          await sleep(600);
          for (const r of $$('div[role="listitem"]', pane)) addRow(extractFromChatRow(r));
          if (collected.size > got) { scrollStuckCount = 0; continue; }
          break;
        }
      } else {
        scrollStuckCount = 0;
      }

      if (collected.size === lastSize) {
        sizeStuckCount++;
        if (sizeStuckCount >= SIZE_STUCK_LIMIT) break;
      } else {
        sizeStuckCount = 0;
        lastSize = collected.size;
      }
    }

    const out = Array.from(collected.values())
      .filter((r) => r.name || r.phone)
      .sort((a, b) => {
        if (!!b.name - !!a.name) return !!b.name - !!a.name;
        return (a.name || a.phone).localeCompare(b.name || b.phone);
      });

    if (cancelRequested) status(`Cancelled. Captured ${out.length} so far.`);
    else status(`Done — extracted ${out.length} ${modeName}.`);
    return out;
  };

  // ---------- Source-name helpers ----------

  let cancelRequested = false;
  const cancel = () => { cancelRequested = true; };

  // ---------- main scroll-and-collect for groups ----------
  const extractGroup = async () => {
    cancelRequested = false;
    status("Opening group info…");

    const pane = await openGroupInfo();

    status("Opening full member list…");
    const dialog = await expandParticipantsList(pane);

    // Use the modal if it opened (large groups), else fall back to the
    // right pane (small groups where the list is shown inline).
    const container = dialog || pane;
    const usingDialog = !!dialog;

    if (!container.querySelector('div[role="listitem"]')) {
      throw new Error("Couldn't find the participants list. Open a group and try again.");
    }

    await sleep(500); // let the modal settle

    const scrollEl = await getScrollContainer(container);
    if (!scrollEl) {
      throw new Error("Couldn't find a scrollable list. Try clicking 'View all' manually and re-run.");
    }

    const collected = new Map(); // key -> {name, phone}
    const addRow = (r) => {
      if (!r) return;
      const key = r.phone || ("name:" + r.name);
      if (!collected.has(key)) collected.set(key, r);
    };

    // Read total members from "View all (X more)" text or "X members" heading.
    // Robust to thousand separators: "1,008", "1.008" (DE), "1 008" (FR),
    // "1 008" (narrow no-break space), or just "1008".
    let totalHint = 0;
    const hintSources = [
      pane.textContent,
      container.textContent,
    ].join(" ");
    const SEP = "[\\d,.\\s\\u00A0\\u202F]";          // any digit-or-grouping char
    const stripGrouping = (s) => parseInt(String(s).replace(/[^0-9]/g, ""), 10) || 0;

    let m = hintSources.match(new RegExp("view all\\s*\\(?\\s*(" + SEP + "+?)\\s*more", "i"));
    if (m) {
      // "View all (1,008 more)" means 1,008 PLUS those already shown in the
      // drawer (typically ~5-7). Bump the hint up a little for safety.
      const n = stripGrouping(m[1]);
      if (n) totalHint = n + 10;
    }
    if (!totalHint) {
      m = hintSources.match(new RegExp("(" + SEP + "+?)\\s+members?", "i"));
      if (m) totalHint = stripGrouping(m[1]);
    }

    // Start at the very top
    scrollEl.scrollTop = 0;
    await sleep(400);

    // ---- Main scroll loop ----
    // Key insight for huge groups (1000+):
    //   - WhatsApp's virtualized list aggressively recycles rows. We MUST
    //     collect rows BEFORE scrolling further, or they're gone forever.
    //   - We scroll in OVERLAPPING steps (~70% of viewport) so no row is
    //     missed between renders.
    //   - We stop when scrollTop physically can't go further, not when the
    //     row count plateaus (virtualization can pause briefly).
    //   - For very large groups, the renderer can lag 2-3 s when scrolled past
    //     a render boundary, so the stuck-thresholds and waits are generous.
    let scrollStuckCount = 0;
    let lastSize = 0;
    let sizeStuckCount = 0;
    let round = 0;
    const HARD_CAP = 5000; // enough for 100,000+ members

    // Scroll thresholds scale with group size — bigger groups get more patience.
    const huge = totalHint > 500;
    const wait = huge ? 850 : 500;
    const SCROLL_STUCK_LIMIT = huge ? 8 : 5;
    const SIZE_STUCK_LIMIT = huge ? 25 : 15;

    // Wheel-event fallback. Some WhatsApp Web builds use a custom scroller
    // that ignores direct scrollTop writes; dispatching a real wheel event on
    // the inner list can drive that scroller forward.
    const wheelScroll = (el, deltaY) => {
      try {
        el.dispatchEvent(new WheelEvent("wheel", {
          bubbles: true, cancelable: true, deltaY, deltaMode: 0,
        }));
      } catch (_) { /* ignore */ }
    };

    while (round < HARD_CAP && !cancelRequested) {
      round++;

      // 1) Collect every visible row BEFORE we scroll (otherwise virtualization may recycle them).
      const rows = $$('div[role="listitem"]', container);
      for (const row of rows) addRow(extractFromRow(row));

      const got = collected.size;
      const target = totalHint ? `${got} / ${totalHint}` : `${got}`;
      status(`Scanning members… ${target}`, { count: got, total: totalHint });

      // 2) Early-exit if we've hit the hinted total (with small margin).
      if (totalHint && got >= totalHint - 2) {
        // Do one more scroll-to-bottom + collect to be safe
        scrollEl.scrollTop = scrollEl.scrollHeight;
        await sleep(500);
        for (const row of $$('div[role="listitem"]', container)) addRow(extractFromRow(row));
        break;
      }

      // 3) Decide the scroll target. Overlapping by 30% prevents row skipping.
      const step = Math.max(Math.floor(scrollEl.clientHeight * 0.7), 200);
      const before = scrollEl.scrollTop;
      const maxTop = scrollEl.scrollHeight - scrollEl.clientHeight;
      const targetTop = Math.min(before + step, maxTop);
      scrollEl.scrollTop = targetTop;

      // Wait for virtualization to render new rows. Bigger groups need more time.
      await sleep(wait);

      let after = scrollEl.scrollTop;

      // 4) Scroll-stuck detection. If scrollTop didn't move, try harder before giving up:
      //    a) wheel event (for custom scrollers that ignore scrollTop)
      //    b) jolt up-then-down (kicks lazy virtualizers awake)
      //    c) finally, after several stucks AND no new rows, accept we're done.
      if (after <= before + 1) {
        scrollStuckCount++;

        // Attempt a) — dispatch wheel event
        wheelScroll(scrollEl, step);
        await sleep(wait);
        after = scrollEl.scrollTop;

        if (after <= before + 1) {
          // Attempt b) — jolt
          scrollEl.scrollTop = Math.max(0, before - 60);
          await sleep(160);
          scrollEl.scrollTop = before + step;
          await sleep(wait);
          after = scrollEl.scrollTop;
        }

        // c) Bail only when we've been stuck many times AND no new rows
        // are coming in — true end-of-list.
        if (scrollStuckCount >= SCROLL_STUCK_LIMIT) {
          // Final pass: jump to bottom and collect anything still rendering.
          scrollEl.scrollTop = scrollEl.scrollHeight;
          await sleep(700);
          for (const row of $$('div[role="listitem"]', container)) addRow(extractFromRow(row));

          // If size grew on this last pass, give the loop one more round.
          if (collected.size > got) { scrollStuckCount = 0; continue; }
          break;
        }
      } else {
        scrollStuckCount = 0;
      }

      // 5) Size-stuck detection (secondary safety): if size hasn't grown for
      //    many rounds despite scrolling, we're truly done.
      if (collected.size === lastSize) {
        sizeStuckCount++;
        if (sizeStuckCount >= SIZE_STUCK_LIMIT) break;
      } else {
        sizeStuckCount = 0;
        lastSize = collected.size;
      }
    }

    // Build the final, sorted, deduped list
    const out = Array.from(collected.values())
      // Drop empty noise
      .filter((r) => r.name || r.phone)
      // Stable sort: rows with names first, then by phone
      .sort((a, b) => {
        if (!!b.name - !!a.name) return !!b.name - !!a.name;
        return (a.name || a.phone).localeCompare(b.name || b.phone);
      });

    // Close the modal we opened, so we leave WhatsApp's UI as we found it
    if (usingDialog) closeMembersDialog(dialog);

    if (cancelRequested) status(`Cancelled. Captured ${out.length} so far.`);
    else status(`Done — extracted ${out.length} members.`);
    return out;
  };

  // ---------- floating UI panel inside WhatsApp Web ----------

  // Module-scope state for the floating panel — survives re-rendering and
  // is the single source of truth for the panel's download buttons.
  let panelState = {
    rows: [],
    groupName: "",
    mode: "group",
    counter: 0,
  };

  const ensurePanel = async () => {
    if (document.getElementById("wa-extr-panel")) return;

    // Restore last extraction so download buttons are immediately available
    const last = await loadLastExtraction();
    const counter = await loadCounter();
    if (last && last.rows && last.rows.length) {
      panelState = {
        rows: last.rows,
        groupName: last.groupName || "whatsapp_export",
        mode: last.mode || "group",
        counter,
      };
    } else {
      panelState.counter = counter;
    }

    const iconUrl = chrome.runtime.getURL("icons/icon128.png");

    const panel = document.createElement("div");
    panel.id = "wa-extr-panel";
    panel.innerHTML = `
      <div id="wa-extr-header">
        <span class="wa-extr-title">
          <img class="wa-extr-logo" src="${iconUrl}" alt="" />
          <span>WhatsApp Roster</span>
        </span>
        <button id="wa-extr-close" title="Hide">×</button>
      </div>
      <div id="wa-extr-body">
        <button id="wa-extr-start" class="primary">⚡ Extract members</button>
        <button id="wa-extr-stop" class="secondary" disabled>Stop</button>
        <div id="wa-extr-status">Open a group, then click Extract.</div>
        <div id="wa-extr-progress"><div id="wa-extr-progress-bar"></div></div>

        <div id="wa-extr-actions" style="display:none">
          <div id="wa-extr-source"></div>
          <div id="wa-extr-dl-row">
            <button id="wa-extr-csv"  class="dl-mini" title="CSV (Excel)">CSV</button>
            <button id="wa-extr-xlsx" class="dl-mini" title="Native Excel">XLSX</button>
            <button id="wa-extr-vcf"  class="dl-mini" title="VCard for phone import">VCF</button>
            <button id="wa-extr-json" class="dl-mini" title="JSON for developers">JSON</button>
          </div>
        </div>

        <div id="wa-extr-hint">Tip: open the popup for filters and country chips.</div>

        <!-- Session Warmer-style footer: centered credit → divider → stats row -->
        <div id="wa-extr-foot">
          <div id="wa-extr-credit">
            Made with <span class="wa-heart">❤</span> by
            <a href="https://tools.gauraverse.com" target="_blank" rel="noopener" id="wa-extr-credit-link">Gaurav</a>
          </div>
          <div id="wa-extr-foot-div"></div>
          <div id="wa-extr-foot-stats">
            <div class="wa-extr-stat">
              <span class="wa-extr-bolt">⚡</span>
              <span class="wa-extr-count" id="wa-extr-counter-n">0</span>
              <span class="wa-extr-meta">TOTAL EXTRACTED</span>
            </div>
            <div class="wa-extr-version">
              <span class="wa-extr-vtag">V2.5</span>
              <span class="wa-extr-bullet">•</span>
              <span>LOCAL &amp; PRIVATE</span>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(panel);

    // ---- Drag handle ----
    const header = panel.querySelector("#wa-extr-header");
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    header.addEventListener("mousedown", (e) => {
      if (e.target.id === "wa-extr-close") return;
      dragging = true;
      sx = e.clientX; sy = e.clientY;
      const r = panel.getBoundingClientRect();
      ox = r.left; oy = r.top;
      e.preventDefault();
    });
    document.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      panel.style.left = (ox + e.clientX - sx) + "px";
      panel.style.top  = (oy + e.clientY - sy) + "px";
      panel.style.right = "auto"; panel.style.bottom = "auto";
    });
    document.addEventListener("mouseup", () => { dragging = false; });

    panel.querySelector("#wa-extr-close").onclick = () => panel.remove();

    const setBusy = (busy) => {
      panel.querySelector("#wa-extr-start").disabled = busy;
      panel.querySelector("#wa-extr-stop").disabled = !busy;
    };

    // ---- Extract button ----
    panel.querySelector("#wa-extr-start").onclick = async () => {
      try {
        setBusy(true);
        // hide the existing actions while a new extraction runs
        panel.querySelector("#wa-extr-actions").style.display = "none";
        const rows = augmentWithCountry(await extractGroup());
        if (rows.length) {
          const sourceName = getGroupName();
          await saveLastExtraction({ rows, groupName: sourceName, mode: "group" });
          const total = await incrementCounterBy(rows.length);
          renderPanelFromState(rows, sourceName, "group", total);
        }
      } catch (err) {
        status("⚠ " + err.message);
      } finally {
        setBusy(false);
      }
    };

    panel.querySelector("#wa-extr-stop").onclick = () => {
      cancel();
      setBusy(false);
    };

    // ---- Download buttons (always wired, even before extraction) ----
    panel.querySelector("#wa-extr-csv").onclick  = () => downloadCSV(panelState.rows,  panelState.groupName);
    panel.querySelector("#wa-extr-xlsx").onclick = () => downloadXLSX(panelState.rows, panelState.groupName);
    panel.querySelector("#wa-extr-vcf").onclick  = () => downloadVCF(panelState.rows,  panelState.groupName);
    panel.querySelector("#wa-extr-json").onclick = () => downloadJSON(panelState.rows, panelState.groupName);

    // Render initial state (download row visible if we have a saved extraction)
    renderPanelFromState(panelState.rows, panelState.groupName, panelState.mode, panelState.counter);
  };

  /**
   * Update the panel UI from a state snapshot. Safe to call repeatedly.
   * If `rows` is non-empty, the download row becomes visible.
   */
  const renderPanelFromState = (rows, groupName, mode, counter) => {
    panelState = { rows: rows || [], groupName: groupName || "", mode: mode || "group", counter: counter || 0 };
    const panel = document.getElementById("wa-extr-panel");
    if (!panel) return;

    const actions = panel.querySelector("#wa-extr-actions");
    const source  = panel.querySelector("#wa-extr-source");
    const cnt     = panel.querySelector("#wa-extr-counter-n");

    if (cnt) cnt.textContent = String(counter || panelState.counter || 0);

    if (rows && rows.length) {
      const modeLabel = mode === "chats" ? "chats" : mode === "labels" ? "labelled" : "group";
      if (source) {
        source.innerHTML = `<span class="wa-extr-src-icon">📋</span>` +
          `<span class="wa-extr-src-text">` +
            `<b>${rows.length}</b> from <i>${escapeForPanel(groupName)}</i>` +
            ` <span class="wa-extr-src-mode">· ${modeLabel}</span>` +
          `</span>`;
      }
      actions.style.display = "flex";
    } else {
      actions.style.display = "none";
    }
  };

  const escapeForPanel = (s) =>
    String(s || "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));

  const getGroupName = () => {
    const header = getChatHeader();
    if (!header) return "whatsapp_group";
    const titleEl = header.querySelector('span[dir="auto"][title]') ||
                    header.querySelector('span[dir="auto"]');
    let name = (titleEl && (titleEl.getAttribute("title") || titleEl.textContent)) || "whatsapp_group";
    return name.replace(/[\\\/:*?"<>|]/g, "_").trim().slice(0, 60) || "whatsapp_group";
  };

  // ---------- file builders ----------

  const triggerDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 200);
  };

  const csvEscape = (v) => {
    if (v == null) return "";
    const s = String(v);
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  // Full schema mirrors what the popup writes — keeps both code paths consistent.
  const FULL_HEADERS = ["S.No", "Name", "Phone Number", "Country", "Country Code", "Saved", "Admin", "Business", "Privacy Masked", "Source"];
  const rowToFullArray = (r, i) => [
    i + 1,
    r.name || "",
    r.phone || "",
    r.countryName || "",
    r.countryCode ? "+" + r.countryCode : "",
    r.saved ? "Yes" : "No",
    r.isAdmin ? "Yes" : "No",
    r.isBusiness ? "Yes" : "No",
    r.privacyMasked ? "Yes" : "No",
    r.source || ""
  ];

  const downloadCSV = (rows, groupName) => {
    if (!rows || !rows.length) return;
    const lines = [FULL_HEADERS.join(",")];
    rows.forEach((r, i) => lines.push(rowToFullArray(r, i).map(csvEscape).join(",")));
    // UTF-8 BOM so Excel renders Unicode (Hindi/Marathi/emoji) correctly
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    triggerDownload(blob, `${groupName}_${stamp()}.csv`);
  };

  const downloadJSON = (rows, groupName) => {
    if (!rows || !rows.length) return;
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
    triggerDownload(blob, `${groupName}_${stamp()}.json`);
  };

  // VCard 3.0 — imports cleanly into iPhone, Android, Google, Outlook contacts.
  const vcfEscape = (s) => String(s || "")
    .replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\n/g, "\\n");

  const downloadVCF = (rows, groupName) => {
    if (!rows || !rows.length) return;
    const out = [];
    for (const r of rows) {
      if (!r.phone) continue;
      const display = r.name || r.phone;
      out.push("BEGIN:VCARD");
      out.push("VERSION:3.0");
      out.push("FN:" + vcfEscape(display));
      if (r.name) out.push("N:" + vcfEscape(r.name) + ";;;;");
      out.push("TEL;TYPE=CELL:" + r.phone);
      const noteBits = ["WhatsApp"];
      if (r.countryName && r.countryName !== "Unknown") noteBits.push(r.countryName);
      if (r.isAdmin)    noteBits.push("Admin");
      if (r.isBusiness) noteBits.push("Business");
      out.push("NOTE:" + vcfEscape(noteBits.join(" · ")));
      out.push("END:VCARD");
    }
    const blob = new Blob([out.join("\r\n")], { type: "text/vcard;charset=utf-8" });
    triggerDownload(blob, `${groupName}_${stamp()}.vcf`);
  };

  // Minimal XLSX writer — produces a valid .xlsx (zip + 4 small XML files).
  // We do this without bundling SheetJS, keeping the extension lightweight.
  const downloadXLSX = async (rows, groupName) => {
    if (!rows || !rows.length) return;
    const data = [FULL_HEADERS, ...rows.map((r, i) => rowToFullArray(r, i))];
    const xml = buildSheetXML(data);
    const files = {
      "[Content_Types].xml": CT_XML,
      "_rels/.rels": RELS_XML,
      "xl/workbook.xml": WORKBOOK_XML,
      "xl/_rels/workbook.xml.rels": WB_RELS_XML,
      "xl/worksheets/sheet1.xml": xml,
    };
    const blob = await zipFiles(files);
    triggerDownload(blob, `${groupName}_${stamp()}.xlsx`);
  };

  const stamp = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
  };

  // --- minimal XLSX scaffolding (Office Open XML) ---
  const CT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const WORKBOOK_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Contacts" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const WB_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const xmlEscape = (s) => String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  }[c]));

  const colLetter = (n) => {
    let s = "";
    while (n >= 0) { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; }
    return s;
  };

  const buildSheetXML = (data) => {
    const rowsXML = data.map((row, ri) => {
      const cells = row.map((v, ci) => {
        const ref = colLetter(ci) + (ri + 1);
        if (typeof v === "number" && isFinite(v)) {
          return `<c r="${ref}"><v>${v}</v></c>`;
        }
        // Use inline strings to avoid the shared-strings table
        return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(v ?? "")}</t></is></c>`;
      }).join("");
      return `<row r="${ri + 1}">${cells}</row>`;
    }).join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetData>${rowsXML}</sheetData>
</worksheet>`;
  };

  // --- minimal ZIP writer (store mode, no compression) ---
  // Produces a tiny valid ZIP without any third-party library.
  const zipFiles = async (files) => {
    const enc = new TextEncoder();
    const fileEntries = [];
    const central = [];
    let offset = 0;

    // CRC-32 table
    const crcTable = (() => {
      const t = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c >>> 0;
      }
      return t;
    })();
    const crc32 = (buf) => {
      let c = 0xFFFFFFFF;
      for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
      return (c ^ 0xFFFFFFFF) >>> 0;
    };

    const u16 = (n) => new Uint8Array([n & 0xFF, (n >>> 8) & 0xFF]);
    const u32 = (n) => new Uint8Array([n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF]);
    const concat = (...arrs) => {
      const total = arrs.reduce((s, a) => s + a.length, 0);
      const out = new Uint8Array(total);
      let p = 0;
      for (const a of arrs) { out.set(a, p); p += a.length; }
      return out;
    };

    for (const [name, content] of Object.entries(files)) {
      const nameBytes = enc.encode(name);
      const data = enc.encode(content);
      const crc = crc32(data);
      const localHeader = concat(
        u32(0x04034b50),       // local file header signature
        u16(20),               // version needed
        u16(0),                // flags
        u16(0),                // method = store
        u16(0), u16(0),        // mod time, mod date
        u32(crc),
        u32(data.length),      // compressed size
        u32(data.length),      // uncompressed size
        u16(nameBytes.length),
        u16(0),                // extra field length
        nameBytes,
        data
      );
      fileEntries.push(localHeader);

      const centralHeader = concat(
        u32(0x02014b50),       // central directory signature
        u16(20), u16(20),      // version made by, needed
        u16(0), u16(0),
        u16(0), u16(0),
        u32(crc),
        u32(data.length), u32(data.length),
        u16(nameBytes.length),
        u16(0), u16(0), u16(0), u16(0),
        u32(0),                // external attrs
        u32(offset),
        nameBytes
      );
      central.push(centralHeader);
      offset += localHeader.length;
    }

    const centralBlob = concat(...central);
    const eocd = concat(
      u32(0x06054b50),
      u16(0), u16(0),
      u16(central.length), u16(central.length),
      u32(centralBlob.length),
      u32(offset),
      u16(0)
    );
    const all = concat(...fileEntries, centralBlob, eocd);
    return new Blob([all], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
  };

  // ---------- popup ↔ content message bridge ----------

  chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
    (async () => {
      try {
        if (req.type === "WA_PING") {
          sendResponse({ ok: true, onWhatsApp: location.host === "web.whatsapp.com" });
        } else if (req.type === "WA_OPEN_PANEL") {
          await ensurePanel();
          sendResponse({ ok: true });
        } else if (req.type === "WA_EXTRACT_NOW") {
          await ensurePanel();
          const mode = req.mode || "group";
          let rows, sourceName;
          if (mode === "chats") {
            rows = await extractChatList("chats");
            sourceName = "whatsapp_chats";
          } else if (mode === "labels") {
            rows = await extractChatList("labelled chats");
            sourceName = "whatsapp_labels";
          } else {
            rows = await extractGroup();
            sourceName = getGroupName();
          }
          // Add country / flag fields
          rows = augmentWithCountry(rows);
          // Persist as the most recent extraction so popup / panel can restore
          // download buttons after navigation or popup close.
          if (rows.length) {
            await saveLastExtraction({ rows, groupName: sourceName, mode });
            const total = await incrementCounterBy(rows.length);
            // Refresh the panel UI to show downloads + new count
            renderPanelFromState(rows, sourceName, mode, total);
          }
          sendResponse({ ok: true, rows, groupName: sourceName, mode });
        } else if (req.type === "WA_GET_LAST") {
          // Popup asks: do you have a previous extraction to restore?
          const last = await loadLastExtraction();
          const counter = await loadCounter();
          sendResponse({ ok: true, last, counter });
        } else if (req.type === "WA_CLEAR_LAST") {
          // Popup explicitly wants to start fresh.
          await chrome.storage.local.remove(STORAGE_KEY);
          sendResponse({ ok: true });
        } else if (req.type === "WA_CANCEL") {
          cancel();
          sendResponse({ ok: true });
        }
      } catch (err) {
        sendResponse({ ok: false, error: err.message || String(err) });
      }
    })();
    return true; // keep the channel open for the async sendResponse
  });

  // The floating panel is NOT shown automatically.
  // It only appears when the user clicks the extension toolbar icon
  // (which sends WA_OPEN_PANEL or WA_EXTRACT_NOW from the popup).
})();
