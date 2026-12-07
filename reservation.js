import { request } from "./customer/api.js";
import { addDays, advanceDays, formatTime, restaurantNow, seatingTimes } from "./reservations/seating.mjs";

const form = document.querySelector(".reservation-form");
const fields = document.querySelector("#reservation-fields");
const guestContact = document.querySelector("#guest-contact");
const accountContact = document.querySelector("#account-contact");
const submit = form.querySelector("button[type=submit]");
const dateInput = form.elements.date;
const timeSelect = form.elements.time;
const slotNote = document.querySelector("#slot-note");
const note = document.querySelector("#reservation-note");
const result = document.querySelector("#reservation-result");
let signedIn = false;

function refreshTimes(now = restaurantNow()) {
  dateInput.min = now.date;
  dateInput.max = addDays(now.date, advanceDays);
  const prior = timeSelect.value;
  const times = seatingTimes(dateInput.value, now);
  const choices = times.map((time) => new Option(formatTime(time), String(time)));
  timeSelect.replaceChildren(...(choices.length ? choices : [new Option("No times", "")]));
  if (times.includes(Number(prior))) timeSelect.value = prior;
  timeSelect.disabled = submit.disabled = !times.length;
  slotNote.textContent = times.length ? "" : "No seatings available for that date. Choose another day.";
}

async function loadSession() {
  fields.disabled = true;
  const session = await request("/api/customer/session");
  signedIn = session.signedIn;
  guestContact.hidden = guestContact.disabled = signedIn;
  accountContact.hidden = !signedIn;
  fields.disabled = false;
  note.textContent = "Requests are subject to confirmation. No payment is taken.";
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = {
    date: dateInput.value, time: Number(timeSelect.value), guests: Number(form.elements.guests.value),
  };
  if (!seatingTimes(input.date, restaurantNow()).includes(input.time)) {
    refreshTimes();
    result.textContent = "Choose a new seating time.";
    return;
  }
  if (!signedIn) {
    const data = new FormData(form);
    input.contact = { name: data.get("name"), email: data.get("email"), phone: data.get("phone") };
  }
  fields.disabled = true;
  result.textContent = "Sending your request…";
  try {
    await request("/api/customer/reservations", "POST", input);
    for (const field of guestContact.querySelectorAll("input")) field.value = "";
    result.textContent = signedIn
      ? "Request received. Check your account for updates."
      : "Request received. We’ll contact you to confirm availability.";
  } catch (error) {
    result.textContent = error.status === 401 ? "Your session expired. Sign in again or reload to book as a guest." : error.message;
  } finally {
    fields.disabled = false;
    refreshTimes();
  }
});

dateInput.addEventListener("change", () => refreshTimes());
form.addEventListener("change", () => { result.textContent = ""; });
addEventListener("pageshow", (event) => {
  if (event.persisted) loadSession().catch((error) => { result.textContent = error.message; });
});

const now = restaurantNow();
let firstDate = now.date;
while (!seatingTimes(firstDate, now).length) firstDate = addDays(firstDate, 1);
if (!dateInput.value) dateInput.value = firstDate;
refreshTimes(now);
loadSession().catch((error) => { result.textContent = error.message; });
