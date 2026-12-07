import { seatingTimes } from "../reservations/seating.mjs";
import { RequestError } from "../storage.mjs";

export const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";

export function fields(input, allowed) {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || Object.keys(input).some((name) => !allowed.includes(name))) {
    throw new RequestError(400, "Send only the requested fields.");
  }
}

export function emailAddress(input) {
  const email = typeof input === "string" ? input.trim().toLowerCase() : "";
  const [local] = email.split("@");
  if (email.length > 254 || local.length > 64
    || !/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(email)) {
    throw new RequestError(400, "Enter a valid email address.");
  }
  return email;
}

export function profileFields({ name: inputName, phone: inputPhone }) {
  const name = typeof inputName === "string" ? inputName.trim().normalize("NFC") : "";
  if (!name || name.length > 100 || !/\p{L}/u.test(name) || !/^[\p{L}\p{M} .,'’\-]+$/u.test(name)) {
    throw new RequestError(400, "Enter a name up to 100 characters using letters and name punctuation.");
  }
  const phone = typeof inputPhone === "string" ? inputPhone.trim() : "";
  const digits = phone.replace(/[ ().-]/g, "");
  if (phone.length > 30 || !/^\+?[\d(][\d ().-]*\d$/.test(phone)
    || !/^(?:\+1[2-9]\d{9}|\+[2-9]\d{6,14}|[2-9]\d{9})$/.test(digits)) {
    throw new RequestError(400, "Enter a US phone number or an international number with + and country code.");
  }
  return { name, phone: digits.startsWith("+") ? digits : `+1${digits}` };
}

export function reservationFields({ date, time, guests }, now) {
  if (!seatingTimes(date, now).includes(time)) {
    throw new RequestError(400, "Choose an upcoming seating time within restaurant hours.");
  }
  if (!Number.isInteger(guests) || guests < 1 || guests > 6) {
    throw new RequestError(400, "Choose between 1 and 6 guests.");
  }
  return { date, time, guests };
}
