import { request } from "../customer/api.js";
import { formatDate, formatTime } from "../reservations/seating.mjs";

const endpoint = "/api/admin/reservations";
const status = document.querySelector("#staff-reservation-status");
const workspace = document.querySelector("#staff-reservations");
const list = document.querySelector("#staff-reservation-list");
const invoicePanel = document.querySelector("#publish-invoice");
const invoiceForm = document.querySelector("#publish-invoice-form");
const publish = invoiceForm.querySelector("button[type=submit]");
const cancel = document.querySelector("#cancel-invoice");
const previous = document.querySelector("#previous-reservations");
const next = document.querySelector("#next-reservations");
let page = 1;
let hasMore = false;
let recipient;

function displayStatus(message, error = false) {
  status.textContent = message;
  status.toggleAttribute("data-error", error);
}

function closeInvoice() {
  recipient = undefined;
  invoiceForm.reset();
  invoicePanel.hidden = true;
  document.querySelector("#invoice-recipient").textContent = "";
}

function reportError(error) {
  if (error.status === 401 || error.status === 403 || error.status === 503) {
    closeInvoice();
    list.replaceChildren();
    workspace.hidden = true;
  }
  displayStatus(error.message, true);
}

function action(title, listener, primary = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `button ${primary ? "button-primary" : "customer-secondary"}`;
  button.textContent = title;
  button.addEventListener("click", listener);
  return button;
}

function textNode(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function renderReservation(reservation) {
  const { id, date, time, guests, status: decision, contact, hasAccount } = reservation;
  const item = document.createElement("li");
  item.append(
    textNode("strong", `${formatDate(date)} at ${formatTime(time)} ET · ${guests} ${guests === 1 ? "guest" : "guests"}`),
    textNode("p", `${contact.name} · ${contact.email} · ${contact.phone}`),
    textNode("p", `${decision} · ${hasAccount ? "Customer account" : "Guest"}`),
  );
  const actions = document.createElement("div");
  actions.className = "customer-actions";
  if (decision === "pending") {
    const update = async (newStatus) => {
      confirm.disabled = decline.disabled = true;
      try {
        await request(`${endpoint}/${id}`, "PUT", { status: newStatus });
        await loadReservations(page);
        displayStatus(`Request ${newStatus}.`);
      } catch (error) {
        reportError(error);
      } finally {
        confirm.disabled = decline.disabled = false;
      }
    };
    const confirm = action("Confirm", () => update("confirmed"), true);
    const decline = action("Decline", () => update("declined"));
    actions.append(confirm, decline);
  } else if (decision === "confirmed" && hasAccount) {
    actions.append(action("Issue invoice", () => {
      if (publish.disabled) return;
      closeInvoice();
      recipient = id;
      document.querySelector("#invoice-recipient").textContent = `Account: ${contact.name} · ${contact.email}`;
      invoicePanel.hidden = false;
      invoiceForm.elements.invoice.focus();
    }, true));
  }
  if (actions.childElementCount) item.append(actions);
  return item;
}

async function loadReservations(nextPage) {
  previous.disabled = next.disabled = true;
  try {
    const data = await request(`${endpoint}?page=${nextPage}`);
    page = nextPage;
    hasMore = data.hasMore;
    closeInvoice();
    const rows = data.reservations.map(renderReservation);
    list.replaceChildren(...(rows.length ? rows : [textNode("li", "No requests on this page.")]));
    workspace.hidden = false;
    displayStatus("");
  } finally {
    previous.disabled = page === 1;
    next.disabled = !hasMore;
  }
}

previous.addEventListener("click", () => loadReservations(page - 1).catch(reportError));
next.addEventListener("click", () => loadReservations(page + 1).catch(reportError));
cancel.addEventListener("click", closeInvoice);
invoiceForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (publish.disabled || !recipient) return;
  const { invoice, confirmRecipient, recipientCode } = invoiceForm.elements;
  let data;
  try {
    data = JSON.parse(invoice.value);
  } catch {
    displayStatus("Enter valid invoice JSON.", true);
    return;
  }
  publish.disabled = cancel.disabled = true;
  try {
    const published = await request(`${endpoint}/${recipient}/invoices`, "POST", {
      confirmRecipient: confirmRecipient.checked, recipientCode: recipientCode.value, invoice: data,
    });
    closeInvoice();
    displayStatus(`Invoice ${published.number} was published.`);
  } catch (error) {
    reportError(error);
  } finally {
    publish.disabled = cancel.disabled = false;
  }
});

addEventListener("pagehide", () => { workspace.hidden = true; });
addEventListener("pageshow", (event) => { if (event.persisted) location.reload(); });
loadReservations(1).catch(reportError);
