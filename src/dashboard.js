const rows = document.getElementById("rows");
const search = document.getElementById("search");
const notice = document.getElementById("notice");
const autoCaptureBox = document.getElementById("autoCapture");
const hunterKeyInput = document.getElementById("hunterKey");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const validEmail = email => EMAIL_RE.test(email || "");

let allLeads = [];
let settings = { autoCapture: true, hunterApiKey: "" };

const esc = value => String(value || "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));

function safeHref(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? esc(url.href) : "";
  } catch {
    return "";
  }
}

function hostFrom(value) {
  try {
    const host = new URL(value).hostname.replace(/^www\./i, "");
    return /linkedin\.com$/i.test(host) ? "" : host;
  } catch {
    return "";
  }
}

function setNotice(text) {
  notice.textContent = text;
}

async function load() {
  const result = await chrome.storage.local.get(["leads", "settings"]);
  allLeads = Array.isArray(result.leads) ? result.leads : [];
  settings = { autoCapture: true, hunterApiKey: "", ...(result.settings || {}) };
  autoCaptureBox.checked = settings.autoCapture !== false;
  hunterKeyInput.value = settings.hunterApiKey || "";
  render();
}

async function persist() {
  await chrome.storage.local.set({ leads: allLeads });
}

function render() {
  const query = search.value.trim().toLowerCase();
  const filtered = allLeads.filter(lead =>
    [lead.name, lead.email, lead.company, lead.title, lead.url, lead.notes].some(value =>
      (value || "").toLowerCase().includes(query)
    )
  );
  const emails = allLeads.map(lead => (lead.email || "").toLowerCase()).filter(Boolean);
  document.getElementById("total").textContent = allLeads.length;
  document.getElementById("unique").textContent = new Set(emails).size;
  document.getElementById("valid").textContent = allLeads.filter(lead => validEmail(lead.email)).length;

  rows.innerHTML = filtered.map(lead => {
    const source = lead.source === "linkedin"
      ? '<span class="badge">LinkedIn</span>'
      : lead.source === "manual" ? "" : "";
    const email = lead.email ? esc(lead.email) : '<span class="soft">—</span>';
    const enriched = lead.emailMeta && lead.emailMeta.provider
      ? `<span class="badge" title="Found via ${esc(lead.emailMeta.provider)}">${esc(lead.emailMeta.provider)}</span>`
      : "";
    const href = safeHref(lead.url);
    const findButton = lead.email
      ? ""
      : `<button class="find" data-find="${esc(lead.id)}">Find email</button>`;
    return `<tr>
      <td>${esc(lead.name)}${source}</td>
      <td>${email}${enriched}</td>
      <td>${esc(lead.company)}</td>
      <td>${esc(lead.title)}</td>
      <td>${href ? `<a href="${href}" target="_blank" rel="noreferrer">Open ↗</a>` : "—"}</td>
      <td>${lead.createdAt ? new Date(lead.createdAt).toLocaleDateString() : "—"}</td>
      <td class="row-actions">${findButton}<button class="delete" data-id="${esc(lead.id)}" aria-label="Delete lead">Delete</button></td>
    </tr>`;
  }).join("");
  document.getElementById("empty").hidden = filtered.length > 0;
}

search.addEventListener("input", render);

function splitName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { first: "", last: "" };
  return {
    first: parts[0],
    last: parts.length > 1 ? parts[parts.length - 1] : ""
  };
}

function askDomain(lead) {
  const fromUrl = hostFrom(lead.url);
  if (fromUrl) return fromUrl;

  const company = String(lead.company || "").trim().toLowerCase();
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(company)) return company.replace(/^www\./i, "");

  const answer = prompt(`Company domain for ${lead.name || "this contact"} (e.g. acme.com):`, "");
  if (!answer) return "";
  return answer.trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .split(/[/?#]/)[0]
    .toLowerCase();
}

async function findEmail(id) {
  const lead = allLeads.find(item => item.id === id);
  if (!lead) return;
  if (!settings.hunterApiKey) {
    setNotice("Add a Hunter.io API key under Settings first.");
    return;
  }
  const { first, last } = splitName(lead.name);
  if (!first) {
    setNotice("Add a full name before searching for an email.");
    return;
  }
  const domain = askDomain(lead);
  if (!domain) {
    setNotice("A company domain is required for the lookup.");
    return;
  }

  setNotice("Searching Hunter.io…");
  try {
    const params = new URLSearchParams({
      domain,
      first_name: first,
      api_key: settings.hunterApiKey
    });
    if (last) params.set("last_name", last);
    const response = await fetch(`https://api.hunter.io/v2/email-finder?${params.toString()}`);
    const json = await response.json().catch(() => ({}));
    if (!response.ok || (json.errors && json.errors.length)) {
      throw new Error((json.errors && json.errors[0] && json.errors[0].details) || `Hunter returned ${response.status}`);
    }
    const data = json.data || {};
    if (!data.email) throw new Error("Hunter found no email for this contact.");

    lead.email = String(data.email).toLowerCase();
    lead.emailMeta = {
      provider: "hunter",
      score: typeof data.score === "number" ? data.score : null,
      status: (data.verification && data.verification.status) || "",
      at: new Date().toISOString()
    };
    await persist();
    render();
    setNotice(`Email found for ${lead.name || lead.email}.`);
  } catch (error) {
    setNotice(`Email lookup failed: ${error.message}`);
  }
}

rows.addEventListener("click", async event => {
  const findTarget = event.target.closest("[data-find]");
  if (findTarget) {
    await findEmail(findTarget.dataset.find);
    return;
  }
  const deleteTarget = event.target.closest("[data-id]");
  if (!deleteTarget) return;
  const id = deleteTarget.dataset.id;
  allLeads = allLeads.filter(lead => lead.id !== id);
  await persist();
  render();
  setNotice("Lead deleted.");
});

document.getElementById("exportBtn").addEventListener("click", () => {
  if (!allLeads.length) return setNotice("There are no leads to export.");
  const columns = ["name", "email", "company", "title", "url", "notes", "source", "createdAt"];
  const csv = [columns.join(","), ...allLeads.map(lead => columns.map(key =>
    `"${String(lead[key] || "").replace(/"/g, '""')}"`
  ).join(","))].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "leads.csv";
  link.click();
  URL.revokeObjectURL(url);
  setNotice("CSV export created.");
});

document.getElementById("copyBtn").addEventListener("click", async () => {
  const emails = [...new Set(allLeads.map(lead => lead.email).filter(Boolean))].join("\n");
  if (!emails) return setNotice("No email addresses to copy.");
  await navigator.clipboard.writeText(emails);
  setNotice("Email addresses copied.");
});

document.getElementById("clearBtn").addEventListener("click", async () => {
  if (!allLeads.length) return;
  if (!confirm("Permanently delete all locally saved leads?")) return;
  allLeads = [];
  await persist();
  render();
  setNotice("All leads deleted.");
});

document.getElementById("saveSettings").addEventListener("click", async () => {
  settings = {
    ...settings,
    autoCapture: autoCaptureBox.checked,
    hunterApiKey: hunterKeyInput.value.trim()
  };
  await chrome.storage.local.set({ settings });
  setNotice("Settings saved.");
});

document.getElementById("clearKey").addEventListener("click", async () => {
  hunterKeyInput.value = "";
  settings = { ...settings, hunterApiKey: "" };
  await chrome.storage.local.set({ settings });
  setNotice("API key removed.");
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.leads) {
    allLeads = Array.isArray(changes.leads.newValue) ? changes.leads.newValue : [];
    render();
  }
  if (changes.settings) {
    settings = { autoCapture: true, hunterApiKey: "", ...(changes.settings.newValue || {}) };
    autoCaptureBox.checked = settings.autoCapture !== false;
    hunterKeyInput.value = settings.hunterApiKey || "";
  }
});

load();
