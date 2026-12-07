const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const dateLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

// Opening and closing times in minutes after midnight, starting with Sunday.
const serviceHours = [[960, 1260], null, [1020, 1320], [1020, 1320], [1020, 1320], [1020, 1380], [1020, 1380]];
export const advanceDays = 90;

export function restaurantNow(instant = new Date()) {
  const parts = Object.fromEntries(clock.formatToParts(instant).map(({ type, value }) => [type, value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export function addDays(date, days) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export function seatingTimes(date, now) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || date < now.date || date > addDays(now.date, advanceDays)) return [];
  const day = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return [];
  const hours = serviceHours[day.getUTCDay()];
  if (!hours) return [];
  const [opening, closing] = hours;
  const times = [];
  for (let time = opening; time <= closing - 60; time += 30) {
    if (date > now.date || time > now.minutes) times.push(time);
  }
  return times;
}

export function formatTime(minutes) {
  const hour = Math.floor(minutes / 60);
  const minute = String(minutes % 60).padStart(2, "0");
  return `${hour % 12 || 12}:${minute} ${hour < 12 ? "AM" : "PM"}`;
}

export function formatDate(date) {
  return dateLabel.format(new Date(`${date}T00:00:00Z`));
}
