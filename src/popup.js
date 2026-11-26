const form = document.getElementById("leadForm");
const message = document.getElementById("message");
const searchMessage = document.getElementById("searchMessage");
const keyword = document.getElementById("keyword");
const locationInput = document.getElementById("location");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function setMessage(el, text, isError) {
  el.textContent = text;
  el.classList.toggle("err", !!isError);
}

document.getElementById("startBtn").addEventListener("click", () => {
  const term = keyword.value.trim();
  if (!term) {
    setMessage(searchMessage, "Enter a keyword to search.", true);
    keyword.focus();
    return;
  }
  const params = new URLSearchParams({ keywords: term, origin: "GLOBAL_SEARCH_HEADER" });
  const where = locationInput.value.trim();
  if (where) params.set("location", where);
  chrome.tabs.create({ url: `https://www.linkedin.com/search/results/people/?${params.toString()}` });
  setMessage(searchMessage, "Search opened in a new tab.");
});

document.getElementById("captureBtn").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https:\/\/[a-z.]*linkedin\.com\/in\//i.test(tab.url || "")) {
    setMessage(searchMessage, "Open a LinkedIn profile first, then try again.", true);
    return;
  }
  try {
    const reply = await chrome.tabs.sendMessage(tab.id, { type: "lf-capture" });
    if (reply && reply.ok === false) {
      setMessage(searchMessage, "That tab is not a LinkedIn profile.", true);
      return;
    }
    setMessage(searchMessage, "Capture card opened on the page.");
  } catch {
    setMessage(searchMessage, "Reload the LinkedIn tab once, then try again.", true);
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  const email = data.email.trim().toLowerCase();
  const url = data.url.trim();
  if (email && !EMAIL_RE.test(email)) {
    setMessage(message, "Enter a valid email address.", true);
    return;
  }
  if (!email && !data.name.trim() && !url) {
    setMessage(message, "Add at least an email, a name, or a profile URL.", true);
    return;
  }
  const { leads = [] } = await chrome.storage.local.get("leads");
  const list = Array.isArray(leads) ? leads : [];
  const duplicate = list.some(lead =>
    (email && (lead.email || "").toLowerCase() === email) ||
    (url && (lead.url || "").replace(/\/+$/, "") === url.replace(/\/+$/, ""))
  );
  if (duplicate) {
    setMessage(message, "That lead is already saved.", true);
    return;
  }
  list.unshift({
    id: crypto.randomUUID(),
    name: data.name.trim(),
    email,
    company: data.company.trim(),
    title: data.title.trim(),
    url,
    notes: data.notes.trim(),
    source: "manual",
    createdAt: new Date().toISOString()
  });
  await chrome.storage.local.set({ leads: list });
  form.reset();
  setMessage(message, "Lead saved successfully.");
});
