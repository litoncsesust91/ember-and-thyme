import { request } from "../customer/api.js";
import { formatDate, formatTime } from "../reservations/seating.mjs";

const entry = document.querySelector("#customer-entry");
const dashboard = document.querySelector("#customer-dashboard");
const status = document.querySelector("#account-status");
const signIn = document.querySelector("#customer-sign-in");
const profileForm = document.querySelector("#customer-profile");
const signOut = document.querySelector("#customer-sign-out");

function displayStatus(element, message, error = false) {
  element.textContent = message;
  element.toggleAttribute("data-error", error);
}

function record(heading, detail) {
  const item = document.createElement("li");
  const title = document.createElement("strong");
  title.textContent = heading;
  item.append(title, detail);
  return item;
}

function renderProfile(profile) {
  document.querySelector("#profile-email").textContent = profile.email;
  profileForm.elements.name.value = profile.name;
  profileForm.elements.phone.value = profile.phone;
}

function renderDashboard(data) {
  renderProfile(data.profile);
  const reservations = data.reservations.map(({ date, time, guests, status }) =>
    record(`${formatDate(date)} at ${formatTime(time)}`, `${guests} ${guests === 1 ? "guest" : "guests"} · ${status}`));
  const invoices = data.invoices.map(({ id, number, issuedOn, total }) => {
    const item = record(`Invoice ${number}`, `${formatDate(issuedOn)} · ${total} USD`);
    const link = document.createElement("a");
    link.className = "text-link";
    link.href = `/api/customer/invoices/${encodeURIComponent(id)}`;
    link.textContent = `Download invoice ${number}`;
    item.append(document.createElement("br"), link);
    return item;
  });
  document.querySelector("#customer-reservations").replaceChildren(
    ...(reservations.length ? reservations : [record("No reservations yet", "Requests made while signed in will appear here.")]),
  );
  document.querySelector("#customer-invoices").replaceChildren(
    ...(invoices.length ? invoices : [record("No invoices yet", "Invoices will appear here when the restaurant issues them.")]),
  );
}

async function loadDashboard() {
  try {
    renderDashboard(await request("/api/customer/dashboard"));
  } catch (error) {
    if (error.status !== 401) throw error;
    dashboard.hidden = true;
    entry.hidden = false;
    displayStatus(status, "");
    return;
  }
  entry.hidden = true;
  dashboard.hidden = false;
  displayStatus(status, "");
  // A profile hash may have been visited while its section was hidden.
  const section = document.getElementById(location.hash.slice(1));
  if (section && dashboard.contains(section)) section.scrollIntoView();
}

function handleForm(form, submit) {
  const button = form.querySelector("button[type=submit]");
  const message = form.querySelector("[role=status]");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    displayStatus(message, "");
    try {
      const result = await submit(Object.fromEntries(new FormData(form)));
      displayStatus(message, result ?? "");
    } catch (error) {
      displayStatus(message, error.message, true);
    } finally {
      button.disabled = false;
    }
  });
}

handleForm(signIn, async (credentials) => {
  await request("/api/customer/login", "POST", credentials);
  signIn.reset();
  await loadDashboard();
});
const signUp = document.querySelector("#customer-sign-up");
handleForm(signUp, async (contact) => {
  await request("/api/customer/register", "POST", contact);
  signUp.reset();
  signIn.elements.email.value = contact.email;
  signIn.elements.password.focus();
  return "You can now sign in. If you already had an account, use your existing password.";
});
handleForm(profileForm, async (contact) => {
  const { profile } = await request("/api/customer/profile", "PUT", contact);
  renderProfile(profile);
  return "Profile saved.";
});
const passwordForm = document.querySelector("#customer-password");
handleForm(passwordForm, async (passwords) => {
  await request("/api/customer/password", "PUT", passwords);
  location.replace("/account/");
});

signOut.addEventListener("click", async () => {
  signOut.disabled = true;
  try {
    await request("/api/customer/logout", "POST");
    location.replace("/account/");
  } catch (error) {
    displayStatus(status, error.message, true);
    signOut.disabled = false;
  }
});

const getBillingCode = document.querySelector("#get-billing-code");
const billingCode = document.querySelector("#billing-code");
getBillingCode.addEventListener("click", async () => {
  getBillingCode.disabled = true;
  try {
    const { code } = await request("/api/customer/invoice-code");
    displayStatus(billingCode, `Billing code: ${code}`);
  } catch (error) {
    displayStatus(billingCode, error.message, true);
  } finally {
    getBillingCode.disabled = false;
  }
});

addEventListener("pagehide", () => {
  dashboard.hidden = true;
  displayStatus(billingCode, "");
});
addEventListener("pageshow", (event) => { if (event.persisted) location.reload(); });
loadDashboard().catch((error) => displayStatus(status, error.message, true));
