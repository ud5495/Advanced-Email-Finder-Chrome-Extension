const rows = document.getElementById("rows");
const search = document.getElementById("search");
const notice = document.getElementById("notice");
let allLeads = [];

const validEmail = email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "");
const esc = value => String(value || "").replace(/[&<>"']/g, c => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));

async function load() {
  const result = await chrome.storage.local.get("leads");
  allLeads = result.leads || [];
  render();
}
function render() {
  const q = search.value.trim().toLowerCase();
  const filtered = allLeads.filter(l =>
    [l.name,l.email,l.company,l.title,l.url].some(v => (v || "").toLowerCase().includes(q))
  );
  document.getElementById("total").textContent = allLeads.length;
  document.getElementById("unique").textContent = new Set(allLeads.map(l => l.email.toLowerCase())).size;
  document.getElementById("valid").textContent = allLeads.filter(l => validEmail(l.email)).length;
  rows.innerHTML = filtered.map(l => `<tr>
    <td>${esc(l.name)}</td><td>${esc(l.email)}</td><td>${esc(l.company)}</td><td>${esc(l.title)}</td>
    <td>${l.url ? `<a href="${esc(l.url)}" target="_blank" rel="noreferrer">Open ↗</a>` : "—"}</td>
    <td>${l.createdAt ? new Date(l.createdAt).toLocaleDateString() : "—"}</td>
    <td><button class="delete" data-id="${esc(l.id)}" aria-label="Delete lead">Delete</button></td>
  </tr>`).join("");
  document.getElementById("empty").hidden = filtered.length > 0;
}
search.addEventListener("input", render);
rows.addEventListener("click", async e => {
  const id = e.target.dataset.id;
  if (!id) return;
  allLeads = allLeads.filter(l => l.id !== id);
  await chrome.storage.local.set({ leads: allLeads });
  render();
  notice.textContent = "Lead deleted.";
});
document.getElementById("exportBtn").addEventListener("click", () => {
  if (!allLeads.length) return notice.textContent = "There are no leads to export.";
  const columns = ["name","email","company","title","url","notes","createdAt"];
  const csv = [columns.join(","), ...allLeads.map(l => columns.map(k =>
    `"${String(l[k] || "").replace(/"/g, '""')}"`
  ).join(","))].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], {type:"text/csv;charset=utf-8"}));
  const a = document.createElement("a"); a.href = url; a.download = "leads.csv"; a.click();
  URL.revokeObjectURL(url);
  notice.textContent = "CSV export created.";
});
document.getElementById("copyBtn").addEventListener("click", async () => {
  const emails = [...new Set(allLeads.map(l => l.email).filter(Boolean))].join("\n");
  if (!emails) return notice.textContent = "No email addresses to copy.";
  await navigator.clipboard.writeText(emails);
  notice.textContent = "Email addresses copied.";
});
document.getElementById("clearBtn").addEventListener("click", async () => {
  if (!allLeads.length) return;
  if (!confirm("Permanently delete all locally saved leads?")) return;
  allLeads = [];
  await chrome.storage.local.set({leads: []});
  render();
  notice.textContent = "All leads deleted.";
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.leads) {
    allLeads = changes.leads.newValue || [];
    render();
  }
});
load();