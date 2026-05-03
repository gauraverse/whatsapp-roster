// Minimal MV3 service worker. Kept tiny — most logic lives in content.js / popup.js.
// We only handle install events for first-run UX.

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.tabs.create({ url: "https://web.whatsapp.com" });
  }
});
