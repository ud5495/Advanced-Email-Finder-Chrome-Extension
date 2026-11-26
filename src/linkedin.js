// LeadFinder LinkedIn profile capture.
// Human-paced: reads the profile page you are already viewing and offers to
// save it. No crawling, no automatic navigation, no background requests.
(() => {
  "use strict";
  if (window.__leadfinderReady) return;
  window.__leadfinderReady = true;

  const HOST_ID = "leadfinder-capture-host";
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const MAX_WAIT_TRIES = 12;
  const WAIT_MS = 400;
  const POLL_MS = 900;

  let settings = { autoCapture: true };
  let ui = null;
  let profileCache = null;
  let lastHref = "";
  let shownFor = "";

  const clean = value => String(value || "").replace(/\s+/g, " ").trim();
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

  function normalizeProfileUrl(href) {
    try {
      const url = new URL(href || location.href);
      if (!/(^|\.)linkedin\.com$/i.test(url.hostname)) return "";
      const match = url.pathname.match(/^\/in\/([^/?#]+)/i);
      return match ? `https://www.linkedin.com/in/${match[1].toLowerCase()}` : "";
    } catch {
      return "";
    }
  }

  function firstText(selectors) {
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      const text = clean(el && (el.innerText || el.textContent));
      if (text) return text;
    }
    return "";
  }

  function metaContent(name) {
    const el = document.querySelector(`meta[property="${name}"], meta[name="${name}"]`);
    return el ? clean(el.content) : "";
  }

  function readVisibleEmail() {
    const link = document.querySelector('a[href^="mailto:"]');
    if (!link) return "";
    const href = link.getAttribute("href") || "";
    return clean(decodeURIComponent(href.replace(/^mailto:/i, "").split("?")[0]));
  }

  function readProfile() {
    const url = normalizeProfileUrl();
    if (!url) return null;

    let name = firstText([
      "main h1",
      "h1.text-heading-xlarge",
      ".pv-text-details__left-panel h1",
      ".ph5 h1"
    ]);
    let headline = firstText([
      ".pv-text-details__left-panel .text-body-medium.break-words",
      ".text-body-medium.break-words",
      "main .text-body-medium"
    ]);

    const ogTitle = metaContent("og:title").replace(/\s*\|\s*LinkedIn\s*$/i, "");
    const parts = ogTitle.split(/\s+[|–-]\s+/).map(clean).filter(Boolean);
    if (!name && parts.length) name = parts[0];
    if (!headline && parts.length > 1) headline = parts[1];

    let company = firstText([
      "#experience .pvs-list__paged-list-item:first-child .t-bold span[aria-hidden='true']",
      "section[data-section='experience'] li:first-child .t-bold span[aria-hidden='true']",
      "#experience li:first-child .t-bold span[aria-hidden='true']",
      ".pv-text-details__right-panel .hoverable-link-text"
    ]);
    if (!company) {
      const match = headline.match(/\bat\s+(.+?)(?:\s*[·|]|$)/i);
      if (match) company = clean(match[1]);
    }
    company = clean(company.split(/\s*[·|]\s*/)[0]);

    return {
      name,
      title: headline,
      company,
      email: readVisibleEmail(),
      url
    };
  }

  function buildUI() {
    if (ui) return ui;

    const host = document.createElement("div");
    host.id = HOST_ID;
    host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        * { box-sizing: border-box; }
        .lf-card, .lf-pill { font: 13px/1.4 Arial, Helvetica, sans-serif; color: #172033; }
        .lf-card[hidden], .lf-pill[hidden] { display: none !important; }
        .lf-card { width: 330px; background: #fff; border: 1px solid #dbe2ef; border-radius: 12px;
          box-shadow: 0 12px 32px rgba(16, 28, 56, .18); padding: 12px; text-align: left; }
        .lf-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
        .lf-head strong { font-size: 14px; color: #2457d6; }
        .lf-x { border: 0; background: transparent; font-size: 18px; line-height: 1; color: #6b7486; cursor: pointer; }
        .lf-card label { display: block; font-size: 11px; font-weight: 700; color: #5b6478; margin: 8px 0 0; }
        .lf-card input { width: 100%; margin-top: 3px; border: 1px solid #d9dfeb; border-radius: 7px;
          padding: 7px 8px; font: inherit; color: #172033; background: #fff; }
        .lf-card input:focus { outline: 2px solid #c7d4f8; outline-offset: 0; }
        .lf-actions { display: flex; gap: 8px; margin-top: 12px; }
        .lf-actions button { border: 0; border-radius: 7px; padding: 8px 11px; font: inherit; font-weight: 700; cursor: pointer; }
        .lf-save { background: #2457d6; color: #fff; flex: 1; }
        .lf-save:disabled { background: #b9c4dd; cursor: default; }
        .lf-dismiss { background: #e8edfb; color: #244db2; }
        .lf-msg { margin: 8px 0 0; min-height: 16px; font-size: 12px; color: #176b43; }
        .lf-msg.err { color: #b42318; }
        .lf-pill { border: 0; border-radius: 999px; padding: 10px 14px; background: #2457d6; color: #fff;
          font-weight: 700; cursor: pointer; box-shadow: 0 8px 24px rgba(16, 28, 56, .22); }
        .lf-pill:hover { filter: brightness(.96); }
      </style>
      <div class="lf-card" hidden>
        <div class="lf-head"><strong>✉ LeadFinder</strong><button class="lf-x" type="button" aria-label="Close">×</button></div>
        <label>Name<input data-f="name"></label>
        <label>Job title<input data-f="title"></label>
        <label>Company<input data-f="company"></label>
        <label>Email<input data-f="email" type="email" placeholder="Not visible — paste if known"></label>
        <label>Profile URL<input data-f="url"></label>
        <div class="lf-actions">
          <button class="lf-save" type="button">Save lead</button>
          <button class="lf-dismiss" type="button">Dismiss</button>
        </div>
        <p class="lf-msg" role="status"></p>
      </div>
      <button class="lf-pill" type="button" hidden>＋ Save this profile</button>
    `;
    document.body.appendChild(host);

    const pill = root.querySelector(".lf-pill");
    pill.addEventListener("click", async () => {
      if (profileCache) await showCard(profileCache);
    });
    root.querySelectorAll(".lf-x, .lf-dismiss").forEach(button =>
      button.addEventListener("click", hideUI)
    );
    root.querySelector(".lf-save").addEventListener("click", saveCurrent);

    ui = { host, root };
    return ui;
  }

  function setMessage(text, isError) {
    if (!ui) return;
    const msg = ui.root.querySelector(".lf-msg");
    msg.textContent = text || "";
    msg.classList.toggle("err", !!isError);
  }

  function hideUI() {
    if (!ui) return;
    ui.root.querySelector(".lf-card").hidden = true;
    ui.root.querySelector(".lf-pill").hidden = true;
  }

  async function alreadySaved(profile) {
    const { leads = [] } = await chrome.storage.local.get("leads");
    const list = Array.isArray(leads) ? leads : [];
    return list.some(lead =>
      (profile.url && normalizeProfileUrl(lead.url) === profile.url) ||
      (profile.email && clean(lead.email).toLowerCase() === profile.email.toLowerCase())
    );
  }

  async function showCard(profile) {
    buildUI();
    profileCache = profile;
    hideUI();
    const card = ui.root.querySelector(".lf-card");
    const saveBtn = ui.root.querySelector(".lf-save");
    card.hidden = false;
    setMessage("");
    ui.root.querySelectorAll("[data-f]").forEach(input => {
      input.value = profile[input.dataset.f] || "";
    });
    saveBtn.disabled = false;
    try {
      if (await alreadySaved(profile)) {
        saveBtn.disabled = true;
        setMessage("This profile is already in your leads.");
      }
    } catch {
      /* storage unavailable — leave the card usable */
    }
  }

  function showPill() {
    buildUI();
    const pill = ui.root.querySelector(".lf-pill");
    pill.textContent = "＋ Save this profile";
    pill.disabled = false;
    pill.style.background = "";
    pill.style.color = "";
    pill.hidden = false;
  }

  function showSavedPill() {
    buildUI();
    const pill = ui.root.querySelector(".lf-pill");
    pill.textContent = "✓ Already saved";
    pill.disabled = true;
    pill.style.background = "#e8edfb";
    pill.style.color = "#244db2";
    pill.hidden = false;
  }

  async function saveCurrent() {
    if (!ui) return;
    const value = field => clean(ui.root.querySelector(`[data-f="${field}"]`).value);
    const lead = {
      name: value("name"),
      title: value("title"),
      company: value("company"),
      email: value("email"),
      url: value("url")
    };
    if (!lead.email && !lead.name && !lead.url) {
      setMessage("Add a name, email, or profile URL.", true);
      return;
    }
    if (lead.email && !EMAIL_RE.test(lead.email)) {
      setMessage("Enter a valid email or leave it empty.", true);
      return;
    }
    try {
      const { leads = [] } = await chrome.storage.local.get("leads");
      const list = Array.isArray(leads) ? leads : [];
      const duplicate = list.some(existing =>
        (lead.url && normalizeProfileUrl(existing.url) === normalizeProfileUrl(lead.url)) ||
        (lead.email && clean(existing.email).toLowerCase() === lead.email.toLowerCase())
      );
      if (duplicate) {
        setMessage("Already saved.", true);
        ui.root.querySelector(".lf-save").disabled = true;
        return;
      }
      list.unshift({
        id: crypto.randomUUID(),
        name: lead.name,
        email: lead.email.toLowerCase(),
        company: lead.company,
        title: lead.title,
        url: lead.url,
        notes: "",
        source: "linkedin",
        createdAt: new Date().toISOString()
      });
      await chrome.storage.local.set({ leads: list });
      setMessage("Saved to LeadFinder.");
      ui.root.querySelector(".lf-save").disabled = true;
      setTimeout(hideUI, 1200);
    } catch (error) {
      setMessage(`Could not save: ${error.message}`, true);
    }
  }

  async function waitForProfile() {
    for (let i = 0; i < MAX_WAIT_TRIES; i++) {
      const profile = readProfile();
      if (profile && (profile.name || profile.title)) return profile;
      await delay(WAIT_MS);
    }
    return readProfile();
  }

  async function loadSettings() {
    try {
      const { settings: saved } = await chrome.storage.local.get("settings");
      settings = { autoCapture: true, ...(saved || {}) };
    } catch {
      settings = { autoCapture: true };
    }
  }

  async function onNavigate() {
    const slug = normalizeProfileUrl();
    if (!slug) {
      hideUI();
      profileCache = null;
      shownFor = "";
      return;
    }
    if (slug === shownFor) return;
    shownFor = slug;
    hideUI();
    const profile = await waitForProfile();
    if (!profile) {
      shownFor = "";
      return;
    }
    profileCache = profile;
    await loadSettings();
    if (settings.autoCapture) {
      if (await alreadySaved(profile).catch(() => false)) showSavedPill();
      else await showCard(profile);
    } else {
      showPill();
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== "lf-capture") return false;
    (async () => {
      const profile = readProfile();
      if (!profile) {
        sendResponse({ ok: false, reason: "not-a-profile" });
        return;
      }
      profileCache = profile;
      await showCard(profile);
      sendResponse({ ok: true });
    })();
    return true;
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.settings) return;
    settings = { autoCapture: true, ...(changes.settings.newValue || {}) };
  });

  lastHref = location.href;
  setInterval(() => {
    if (location.href === lastHref) return;
    lastHref = location.href;
    onNavigate();
  }, POLL_MS);

  loadSettings().then(onNavigate);
})();
