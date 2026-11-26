const form = document.getElementById("leadForm");
const message = document.getElementById("message");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  const email = data.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    message.textContent = "Enter a valid email address.";
    return;
  }
  const { leads = [] } = await chrome.storage.local.get("leads");
  if (leads.some(lead => lead.email.toLowerCase() === email)) {
    message.textContent = "That email is already saved.";
    return;
  }
  leads.unshift({
    id: crypto.randomUUID(),
    name: data.name.trim(),
    email,
    company: data.company.trim(),
    title: data.title.trim(),
    url: data.url.trim(),
    notes: data.notes.trim(),
    createdAt: new Date().toISOString()
  });
  await chrome.storage.local.set({ leads });
  form.reset();
  message.textContent = "Lead saved successfully.";
});