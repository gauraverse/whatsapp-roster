/* ============================================================================
 * Popup script v2.0
 *  - Multi-mode extraction (group / chats / labels)
 *  - Country lookup with flags
 *  - Live search + filter (saved/unsaved/admin/business/country)
 *  - Exports: CSV, XLSX, VCard (.vcf), JSON
 *  - Dashboard stats + scrollable preview
 * ========================================================================== */

const $  = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// ---------- App state ----------
const state = {
  mode: "group",        // "group" | "chats" | "labels"
  rows: [],             // raw extracted rows
  groupName: "whatsapp_export",
  filter: {
    text: "",           // search query
    type: "all",        // "all" | "saved" | "unsaved" | "admin" | "business"
    country: null,      // country code string (e.g. "91"), or null
  },
};

// ---------- Mode help text ----------
const MODE_HELP = {
  group:  { icon: "💡", text: "Open the group you want to extract, then click Extract." },
  chats:  { icon: "💡", text: "Pulls every 1-on-1 conversation from your sidebar (groups skipped)." },
  labels: { icon: "💼", text: "WhatsApp Business: filter chats by a label first, then click Extract." },
};

// ---------- Country code lookup ----------
// Sorted longest-first so prefix matching is greedy.
const COUNTRY_CODES = [
  // 4-digit
  ["1242","Bahamas","🇧🇸"],["1246","Barbados","🇧🇧"],["1264","Anguilla","🇦🇮"],["1268","Antigua","🇦🇬"],
  ["1284","BVI","🇻🇬"],["1340","USVI","🇻🇮"],["1345","Cayman","🇰🇾"],["1441","Bermuda","🇧🇲"],
  ["1473","Grenada","🇬🇩"],["1649","Turks & Caicos","🇹🇨"],["1664","Montserrat","🇲🇸"],
  ["1670","N. Mariana","🇲🇵"],["1671","Guam","🇬🇺"],["1684","Am. Samoa","🇦🇸"],
  ["1721","Sint Maarten","🇸🇽"],["1758","Saint Lucia","🇱🇨"],["1767","Dominica","🇩🇲"],
  ["1784","St Vincent","🇻🇨"],["1787","Puerto Rico","🇵🇷"],["1809","Dominican R.","🇩🇴"],
  ["1829","Dominican R.","🇩🇴"],["1849","Dominican R.","🇩🇴"],["1868","Trinidad","🇹🇹"],
  ["1869","St Kitts & Nevis","🇰🇳"],["1876","Jamaica","🇯🇲"],["1939","Puerto Rico","🇵🇷"],
  // 3-digit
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
  // 2-digit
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
  // 1-digit
  ["1","USA/Canada","🇺🇸"],["7","Russia/KZ","🇷🇺"],
];

const lookupCountry = (phone) => {
  if (!phone || phone[0] !== "+") return { code: "", name: "Unknown", flag: "🌐" };
  const digits = phone.slice(1);
  for (const [code, name, flag] of COUNTRY_CODES) {
    if (digits.startsWith(code)) return { code, name, flag };
  }
  return { code: "", name: "Unknown", flag: "🌐" };
};

// ---------- Helpers ----------
const setStatus = (msg) => { $("#status").textContent = msg || ""; };

const showToast = (msg) => {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  // force reflow so transition runs
  void t.offsetWidth;
  t.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    t.classList.remove("show");
    setTimeout(() => t.classList.add("hidden"), 300);
  }, 2200);
};

const getActiveWhatsAppTab = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return null;
  if (!tab.url || !tab.url.startsWith("https://web.whatsapp.com")) return null;
  return tab;
};

const send = (tabId, msg) =>
  new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, msg, (resp) => {
      if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
      else resolve(resp || { ok: false, error: "No response" });
    });
  });

// ---------- Init ----------
const init = async () => {
  const tab = await getActiveWhatsAppTab();
  if (!tab) {
    $("#not-on-whatsapp").classList.remove("hidden");
    $("#conn-text").textContent = "Disconnected";
    return;
  }
  $("#on-whatsapp").classList.remove("hidden");
  $("#conn-pill").classList.add("connected");
  $("#conn-text").textContent = "Connected";

  // Mode tabs
  $$(".mode-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchMode(tab.dataset.mode));
  });
  // Position the indicator on first paint
  requestAnimationFrame(() => positionTabIndicator());

  // Action buttons
  $("#extract").addEventListener("click", () => extract(tab.id));
  $("#show-panel").addEventListener("click", async () => {
    const r = await send(tab.id, { type: "WA_OPEN_PANEL" });
    if (r.ok) { showToast("Panel opened on WhatsApp"); window.close(); }
    else showToast("⚠ " + (r.error || "Failed to open panel"));
  });

  // Search
  $("#search").addEventListener("input", (e) => {
    state.filter.text = e.target.value.trim().toLowerCase();
    $("#search-clear").classList.toggle("hidden", !state.filter.text);
    renderResults();
  });
  $("#search-clear").addEventListener("click", () => {
    $("#search").value = "";
    state.filter.text = "";
    $("#search-clear").classList.add("hidden");
    renderResults();
  });

  // Type chips
  $$(".chip-toggle").forEach((chip) => {
    chip.addEventListener("click", () => {
      $$(".chip-toggle").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.filter.type = chip.dataset.filter;
      renderResults();
    });
  });

  // Reset filters
  $("#reset-filters").addEventListener("click", () => {
    state.filter = { text: "", type: "all", country: null };
    $("#search").value = "";
    $("#search-clear").classList.add("hidden");
    $$(".chip-toggle").forEach((c) => c.classList.toggle("active", c.dataset.filter === "all"));
    renderCountryChips();
    renderResults();
  });

  // Export buttons
  $("#dl-csv").addEventListener("click", () => downloadCSV(getFiltered(), state.groupName));
  $("#dl-xlsx").addEventListener("click", () => downloadXLSX(getFiltered(), state.groupName));
  $("#dl-vcf").addEventListener("click", () => downloadVCF(getFiltered(), state.groupName));
  $("#dl-json").addEventListener("click", () => downloadJSON(getFiltered(), state.groupName));

  // ---- Restore last extraction + lifetime counter ----
  const r = await send(tab.id, { type: "WA_GET_LAST" });
  if (r && r.ok) {
    if (r.counter != null) updateLifetimeCounter(r.counter);
    if (r.last && r.last.rows && r.last.rows.length) {
      restoreExtraction(r.last);
    }
  }
};

const updateLifetimeCounter = (n) => {
  const el = $("#lifetime-count");
  if (el) el.textContent = String(n);
};

const restoreExtraction = (last) => {
  state.rows = last.rows;
  state.groupName = last.groupName || "whatsapp_export";
  state.mode = last.mode || "group";

  // Highlight the right mode tab
  $$(".mode-tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === state.mode));
  positionTabIndicator();
  const help = MODE_HELP[state.mode] || MODE_HELP.group;
  $("#mode-help .help-icon").textContent = help.icon;
  $("#mode-help .help-text").textContent = help.text;

  // Reset filters
  state.filter = { text: "", type: "all", country: null };
  $("#search").value = "";
  $("#search-clear").classList.add("hidden");
  $$(".chip-toggle").forEach((c) => c.classList.toggle("active", c.dataset.filter === "all"));

  // Reveal the dashboard with a status note
  setStatus(`Showing your last extraction: ${last.rows.length} contacts.`);
  $("#progress-bar").style.width = "100%";
  $("#results").classList.remove("hidden");
  renderStats();
  renderCountryChips();
  showHideAdminBusinessChips();
  renderResults();
};

// ---------- Mode switching ----------
const switchMode = (mode) => {
  state.mode = mode;
  $$(".mode-tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === mode));
  positionTabIndicator();
  const help = MODE_HELP[mode];
  $("#mode-help .help-icon").textContent = help.icon;
  $("#mode-help .help-text").textContent = help.text;
};

const positionTabIndicator = () => {
  const active = $(".mode-tab.active");
  if (!active) return;
  const indicator = $(".tab-indicator");
  indicator.style.left  = active.offsetLeft + "px";
  indicator.style.width = active.offsetWidth + "px";
};

// ---------- Extraction ----------
const extract = async (tabId) => {
  $("#extract").disabled = true;
  $("#results").classList.add("hidden");
  $("#progress-bar").style.width = "0%";
  setStatus("Working… keep this WhatsApp tab visible.");

  const r = await send(tabId, { type: "WA_EXTRACT_NOW", mode: state.mode });
  $("#extract").disabled = false;

  if (!r.ok) {
    setStatus("⚠ " + (r.error || "Extraction failed."));
    $("#progress-bar").style.width = "0%";
    showToast("⚠ Extraction failed");
    return;
  }
  // Content script already augments rows with country fields & saves to storage
  state.rows = r.rows || [];
  state.groupName = r.groupName || "whatsapp_export";

  if (!state.rows.length) {
    setStatus("No contacts found. Open a group/chat and try again.");
    return;
  }

  $("#progress-bar").style.width = "100%";
  setStatus(`✨ Done — ${state.rows.length} contacts captured.`);
  showToast(`✨ ${state.rows.length} contacts extracted!`);

  // Refresh lifetime counter (incremented by content script)
  const c = await send(tabId, { type: "WA_GET_LAST" });
  if (c && c.ok && c.counter != null) updateLifetimeCounter(c.counter);

  // Reset filters and render
  state.filter = { text: "", type: "all", country: null };
  $("#search").value = "";
  $("#search-clear").classList.add("hidden");
  $$(".chip-toggle").forEach((c) => c.classList.toggle("active", c.dataset.filter === "all"));
  $("#results").classList.remove("hidden");
  renderStats();
  renderCountryChips();
  showHideAdminBusinessChips();
  renderResults();
};

// Listen for live status updates broadcast by content script
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "WA_EXTRACT_STATUS") {
    setStatus(msg.msg);
    const bar = $("#progress-bar");
    if (bar && msg.total && msg.count != null) {
      const pct = Math.min(100, Math.round((msg.count / msg.total) * 100));
      bar.style.width = pct + "%";
    } else if (bar && msg.count) {
      bar.style.width = "30%";
    }
  }
});

// ---------- Filtering ----------
const getFiltered = () => {
  let rows = state.rows.slice();
  const f = state.filter;

  if (f.type === "saved")    rows = rows.filter((r) => r.saved);
  if (f.type === "unsaved")  rows = rows.filter((r) => !r.saved);
  if (f.type === "admin")    rows = rows.filter((r) => r.isAdmin);
  if (f.type === "business") rows = rows.filter((r) => r.isBusiness);

  if (f.country) rows = rows.filter((r) => r.countryCode === f.country);

  if (f.text) {
    const q = f.text;
    rows = rows.filter(
      (r) =>
        (r.name || "").toLowerCase().includes(q) ||
        (r.phone || "").toLowerCase().includes(q) ||
        (r.countryName || "").toLowerCase().includes(q)
    );
  }
  return rows;
};

const filtersActive = () =>
  state.filter.text || state.filter.type !== "all" || state.filter.country;

// ---------- Rendering ----------
const renderStats = () => {
  const rows = state.rows;
  $("#stat-total").textContent    = rows.length;
  $("#stat-saved").textContent    = rows.filter((r) => r.saved).length;
  $("#stat-unsaved").textContent  = rows.filter((r) => !r.saved).length;
  $("#stat-countries").textContent = new Set(rows.map((r) => r.countryCode).filter(Boolean)).size;
};

const renderCountryChips = () => {
  const counts = new Map();
  for (const r of state.rows) {
    if (!r.countryCode) continue;
    const k = r.countryCode;
    counts.set(k, (counts.get(k) || 0) + 1);
  }

  // Sort by count descending and take top 8
  const top = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  const container = $("#country-chips");
  if (!top.length) { container.innerHTML = ""; return; }

  container.innerHTML = top.map(([code, count]) => {
    const meta = lookupCountry("+" + code + "00000000") /* phone-shaped */;
    const isActive = state.filter.country === code;
    return `<button class="chip${isActive ? " active" : ""}" data-country="${code}">
      <span>${meta.flag}</span>
      <span>${meta.name}</span>
      <span class="chip-count">${count}</span>
    </button>`;
  }).join("");

  container.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const code = chip.dataset.country;
      state.filter.country = state.filter.country === code ? null : code;
      renderCountryChips();
      renderResults();
    });
  });
};

const showHideAdminBusinessChips = () => {
  const hasAdmin = state.rows.some((r) => r.isAdmin);
  const hasBiz   = state.rows.some((r) => r.isBusiness);
  $$(".chip-toggle[data-filter='admin']").forEach((c) => c.classList.toggle("hidden", !hasAdmin));
  $$(".chip-toggle[data-filter='business']").forEach((c) => c.classList.toggle("hidden", !hasBiz));
};

const renderResults = () => {
  const rows = getFiltered();
  $("#visible-count").textContent = rows.length;
  $("#total-count").textContent   = state.rows.length;
  $("#reset-filters").classList.toggle("hidden", !filtersActive());

  const list = $("#preview-list");
  if (!rows.length) {
    list.innerHTML = `
      <div class="preview-empty">
        <div class="preview-empty-icon">🔍</div>
        <div>No contacts match these filters</div>
      </div>`;
    return;
  }

  // Render at most 60 rows for performance; show "X more" footer
  const MAX_PREVIEW = 60;
  const slice = rows.slice(0, MAX_PREVIEW);

  list.innerHTML = slice.map((r) => {
    const display = r.name || r.phone || "(unknown)";
    const nameClass = r.saved ? "" : "unsaved";
    const badges = [];
    if (r.isAdmin)    badges.push(`<span class="preview-badge badge-admin">ADMIN</span>`);
    if (r.isBusiness) badges.push(`<span class="preview-badge badge-business">BIZ</span>`);
    return `
      <div class="preview-row">
        <span class="preview-flag">${r.countryFlag || "🌐"}</span>
        <div class="preview-info">
          <div class="preview-name ${nameClass}">${escapeHtml(display)}</div>
          ${r.name && r.phone ? `<div class="preview-phone">${escapeHtml(r.phone)}</div>` : ""}
        </div>
        <div class="preview-badges">${badges.join("")}</div>
      </div>`;
  }).join("");

  if (rows.length > MAX_PREVIEW) {
    list.innerHTML += `<div class="preview-more">+ ${rows.length - MAX_PREVIEW} more — included in your export</div>`;
  }
};

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));

// ============================================================================
// File generators
// ============================================================================

const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

const triggerDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  chrome.downloads.download({ url, filename, saveAs: false }, () => {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
};

const csvEscape = (v) => {
  if (v == null) return "";
  const s = String(v);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
};

const downloadCSV = (rows, name) => {
  if (!rows.length) { showToast("Nothing to export"); return; }
  const headers = ["S.No", "Name", "Phone Number", "Country", "Country Code", "Saved", "Admin", "Business", "Source"];
  const lines = [headers.join(",")];
  rows.forEach((r, i) => {
    lines.push([
      i + 1,
      r.name || "",
      r.phone || "",
      r.countryName || "",
      r.countryCode ? "+" + r.countryCode : "",
      r.saved ? "Yes" : "No",
      r.isAdmin ? "Yes" : "No",
      r.isBusiness ? "Yes" : "No",
      r.source || ""
    ].map(csvEscape).join(","));
  });
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  triggerDownload(blob, `${name}_${stamp()}.csv`);
  showToast(`✓ Downloaded ${rows.length} contacts (CSV)`);
};

const downloadJSON = (rows, name) => {
  if (!rows.length) { showToast("Nothing to export"); return; }
  const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
  triggerDownload(blob, `${name}_${stamp()}.json`);
  showToast(`✓ Downloaded ${rows.length} contacts (JSON)`);
};

// ---------- VCard (.vcf) ----------
// Standard VCard 3.0. Imports cleanly into iPhone Contacts, Android Contacts,
// Google Contacts, Outlook, etc.
const vcfEscape = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\n/g, "\\n");

const downloadVCF = (rows, name) => {
  if (!rows.length) { showToast("Nothing to export"); return; }
  const out = [];
  for (const r of rows) {
    if (!r.phone) continue; // VCard needs at least a phone
    const display = r.name || r.phone;
    out.push("BEGIN:VCARD");
    out.push("VERSION:3.0");
    out.push(`FN:${vcfEscape(display)}`);
    if (r.name) out.push(`N:${vcfEscape(r.name)};;;;`);
    out.push(`TEL;TYPE=CELL:${r.phone}`);
    if (r.countryName) out.push(`NOTE:${vcfEscape("WhatsApp · " + r.countryName + (r.isAdmin ? " · Admin" : "") + (r.isBusiness ? " · Business" : ""))}`);
    else               out.push(`NOTE:${vcfEscape("WhatsApp" + (r.isAdmin ? " · Admin" : "") + (r.isBusiness ? " · Business" : ""))}`);
    out.push("END:VCARD");
  }
  const blob = new Blob([out.join("\r\n")], { type: "text/vcard;charset=utf-8" });
  triggerDownload(blob, `${name}_${stamp()}.vcf`);
  showToast(`✓ Downloaded ${rows.filter(r => r.phone).length} contacts (VCard)`);
};

// ---------- XLSX (handwritten, no SheetJS) ----------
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
      if (typeof v === "number" && isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(v ?? "")}</t></is></c>`;
    }).join("");
    return `<row r="${ri + 1}">${cells}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetData>${rowsXML}</sheetData></worksheet>`;
};
const CT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;
const RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
const WORKBOOK_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Contacts" sheetId="1" r:id="rId1"/></sheets></workbook>`;
const WB_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`;

const zipFiles = (files) => {
  const enc = new TextEncoder();
  const fileEntries = []; const central = []; let offset = 0;
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    } return t;
  })();
  const crc32 = (buf) => { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const u16 = (n) => new Uint8Array([n & 0xFF, (n >>> 8) & 0xFF]);
  const u32 = (n) => new Uint8Array([n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF]);
  const concat = (...arrs) => { const total = arrs.reduce((s, a) => s + a.length, 0); const out = new Uint8Array(total); let p = 0; for (const a of arrs) { out.set(a, p); p += a.length; } return out; };

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = enc.encode(name);
    const data = enc.encode(content);
    const crc = crc32(data);
    const localHeader = concat(u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc), u32(data.length), u32(data.length), u16(nameBytes.length), u16(0), nameBytes, data);
    fileEntries.push(localHeader);
    const centralHeader = concat(u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc), u32(data.length), u32(data.length), u16(nameBytes.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nameBytes);
    central.push(centralHeader);
    offset += localHeader.length;
  }
  const centralBlob = concat(...central);
  const eocd = concat(u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length), u32(centralBlob.length), u32(offset), u16(0));
  return new Blob([concat(...fileEntries, centralBlob, eocd)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
};

const downloadXLSX = (rows, name) => {
  if (!rows.length) { showToast("Nothing to export"); return; }
  const headers = ["S.No", "Name", "Phone Number", "Country", "Country Code", "Saved", "Admin", "Business", "Source"];
  const data = [headers, ...rows.map((r, i) => [
    i + 1,
    r.name || "",
    r.phone || "",
    r.countryName || "",
    r.countryCode ? "+" + r.countryCode : "",
    r.saved ? "Yes" : "No",
    r.isAdmin ? "Yes" : "No",
    r.isBusiness ? "Yes" : "No",
    r.source || ""
  ])];
  const blob = zipFiles({
    "[Content_Types].xml":         CT_XML,
    "_rels/.rels":                 RELS_XML,
    "xl/workbook.xml":             WORKBOOK_XML,
    "xl/_rels/workbook.xml.rels":  WB_RELS_XML,
    "xl/worksheets/sheet1.xml":    buildSheetXML(data),
  });
  triggerDownload(blob, `${name}_${stamp()}.xlsx`);
  showToast(`✓ Downloaded ${rows.length} contacts (XLSX)`);
};

// ---------- Boot ----------
init();
