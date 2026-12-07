const header = document.querySelector(".site-header");
const nav = document.querySelector("#site-nav");
const navToggle = document.querySelector(".nav-toggle");
const mobileNav = matchMedia("(max-width: 740px)");

function setNavOpen(open) {
  nav.classList.toggle("is-open", open);
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
}

function updateNavLayout() {
  setNavOpen(false);
  navToggle.hidden = !mobileNav.matches;
}

header.classList.add("nav-ready");
updateNavLayout();
mobileNav.addEventListener("change", updateNavLayout);
navToggle.addEventListener("click", () => setNavOpen(!nav.classList.contains("is-open")));
document.addEventListener("click", (event) => {
  if (event.target.closest(".site-nav a") || !event.target.closest(".site-nav, .nav-toggle")) {
    setNavOpen(false);
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && nav.classList.contains("is-open")) {
    setNavOpen(false);
    navToggle.focus();
  }
});

const tabList = document.querySelector(".menu-tabs");
const tabs = Array.from(tabList.querySelectorAll("[role='tab']"));
const panels = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls")));

function activateMenuTab(activeIndex) {
  tabs.forEach((tab, index) => {
    const active = index === activeIndex;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    panels[index].hidden = !active;
  });
}

tabs.forEach((tab, index) => {
  panels[index].setAttribute("role", "tabpanel");
  panels[index].setAttribute("aria-labelledby", tab.id);
  panels[index].tabIndex = 0;
  tab.addEventListener("click", () => activateMenuTab(index));
});

tabList.addEventListener("keydown", (event) => {
  const currentIndex = tabs.indexOf(event.target);
  const nextIndexes = {
    ArrowLeft: (currentIndex - 1 + tabs.length) % tabs.length,
    ArrowRight: (currentIndex + 1) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  };
  const nextIndex = nextIndexes[event.key];
  if (typeof nextIndex !== "number" || currentIndex === -1) return;

  event.preventDefault();
  activateMenuTab(nextIndex);
  tabs[nextIndex].focus();
});

activateMenuTab(0);
tabList.hidden = false;

const form = document.querySelector(".reservation-form");
const fields = document.querySelector("#reservation-fields");
const dateInput = document.querySelector("#date");
const timeSelect = document.querySelector("#time");
const guests = document.querySelector("#guests");
const submit = document.querySelector(".reserve-submit");
const slotNote = document.querySelector("#slot-note");
const result = document.querySelector("#reservation-result");
const restaurantClock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const dateLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });
// Opening and closing times in minutes after midnight, starting with Sunday.
const serviceHours = [[960, 1260], null, [1020, 1320], [1020, 1320], [1020, 1320], [1020, 1380], [1020, 1380]];

function getRestaurantNow() {
  const parts = Object.fromEntries(restaurantClock.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function getService(date) {
  return serviceHours[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

function getSeatingTimes(date, now) {
  const hours = getService(date);
  if (!hours || date < now.date) return [];

  const [opening, closing] = hours;
  const times = [];
  // Last seating is an hour before close.
  for (let time = opening; time <= closing - 60; time += 30) {
    if (date > now.date || time > now.minutes) times.push(time);
  }
  return times;
}

function formatTime(minutes) {
  const hour = Math.floor(minutes / 60);
  const minute = String(minutes % 60).padStart(2, "0");
  return `${hour % 12 || 12}:${minute} ${hour < 12 ? "AM" : "PM"}`;
}

function refreshTimes(now) {
  const date = dateInput.value;
  const previousTime = timeSelect.value;
  const times = getSeatingTimes(date, now);
  const choices = times.map((time) => new Option(formatTime(time), String(time)));
  if (!choices.length) choices.push(new Option("No times", ""));

  timeSelect.replaceChildren(...choices);
  if (times.includes(Number(previousTime))) timeSelect.value = previousTime;
  timeSelect.disabled = submit.disabled = !times.length;

  slotNote.textContent = "";
  if (!date || date < now.date) {
    slotNote.textContent = "Choose today or a future date.";
  } else if (!getService(date)) {
    slotNote.textContent = "We’re closed on Mondays. Choose another day.";
  } else if (!times.length) {
    slotNote.textContent = "There are no more seatings today. Choose another date.";
  }
}

const now = getRestaurantNow();
const nextService = new Date(`${now.date}T00:00:00Z`);
let firstDate = now.date;
while (!getSeatingTimes(firstDate, now).length) {
  nextService.setUTCDate(nextService.getUTCDate() + 1);
  firstDate = nextService.toISOString().slice(0, 10);
}
dateInput.min = now.date;
dateInput.value = firstDate;
fields.disabled = false;
refreshTimes(now);

dateInput.addEventListener("change", () => refreshTimes(getRestaurantNow()));
form.addEventListener("change", () => { result.textContent = ""; });
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const current = getRestaurantNow();
  const selectedTime = Number(timeSelect.value);
  dateInput.min = current.date;

  if (!getSeatingTimes(dateInput.value, current).includes(selectedTime)) {
    refreshTimes(current);
    result.textContent = "That seating time has passed. Please choose a new time.";
    return;
  }

  const day = dateLabel.format(new Date(`${dateInput.value}T00:00:00Z`));
  result.textContent = `Preview: table for ${guests.value} · ${day} at ${formatTime(selectedTime)} ET.`;
});

document.querySelector("#year").textContent = new Date().getFullYear();
