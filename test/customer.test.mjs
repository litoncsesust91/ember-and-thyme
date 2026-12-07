import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { encryptedCustomerFile } from "../customer/encrypted-file.mjs";
import { addDays, restaurantNow, seatingTimes } from "../reservations/seating.mjs";
import { adminPassword, testDirectory } from "../test-support/server.mjs";

const customer = { name: "Mía O’Neill", email: "mia@example.com", phone: "(718) 555-0164" };
const password = "an-initial-customer-password";
const updatedPassword = "a-different-customer-password";
const accountApi = "/api/customer";
const staffApi = "/api/admin/reservations";

function client(address, defaultOrigin = address) {
  return (path, { method = "GET", body, cookie, origin = defaultOrigin } = {}) => fetch(address + path, {
    method,
    headers: {
      ...(method !== "GET" && origin ? { Origin: origin } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function seating() {
  const { date: today } = restaurantNow();
  let date = addDays(today, 1);
  if (new Date(`${date}T00:00Z`).getUTCDay() === 1) date = addDays(date, 1);
  return { date, time: 1020, guests: 2 };
}

async function signIn(request, path, credentials) {
  const response = await request(path, { method: "POST", body: credentials });
  assert.equal(response.status, 200);
  const setCookie = response.headers.get("set-cookie");
  assert.match(setCookie, /HttpOnly; SameSite=Strict/);
  return { cookie: setCookie.split(";")[0], setCookie };
}

async function dashboard(request, cookie) {
  const response = await request(`${accountApi}/dashboard`, { cookie });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  return response.json();
}

test("seating follows New York service hours, including same-day and invalid dates", () => {
  const sunday = restaurantNow(new Date("2026-03-08T21:00:00Z"));
  assert.deepEqual(sunday, { date: "2026-03-08", minutes: 1020 });
  assert.deepEqual(seatingTimes("2026-03-08", sunday), [1050, 1080, 1110, 1140, 1170, 1200]);
  assert.deepEqual(seatingTimes("2026-03-09", sunday), []);
  assert.deepEqual(seatingTimes("2026-04-31", sunday), []);
  assert.deepEqual(seatingTimes("2026-06-07", sunday), []);
});

test("online booking stays disabled without an encryption key", async (t) => {
  const files = await testDirectory(t);
  const request = client(await files.start());
  assert.equal((await request("/")).status, 200);
  assert.equal((await request(`${accountApi}/session`)).status, 503);
  const response = await request(`${accountApi}/reservations`, {
    method: "POST", body: { ...seating(), contact: customer },
  });
  assert.equal(response.status, 503);
  await assert.rejects(readFile(join(files.directory, "customers.enc")), { code: "ENOENT" });
});

test("customer profile and credentials stay private, survive restart, and revoke old sessions", async (t) => {
  const files = await testDirectory(t);
  const key = randomBytes(32).toString("base64");
  const settings = { CUSTOMER_DATA_KEY: key };
  const publicOrigin = "https://restaurant.example";
  let origin = await files.start(publicOrigin, { ...settings, SECURE_COOKIES: "1" });
  let request = client(origin, publicOrigin);
  const register = (body, origin) => request(`${accountApi}/register`, { method: "POST", body, origin });
  const login = { email: customer.email, password };
  const state = await request("/account/");
  assert.equal(state.headers.get("cache-control"), "no-store");
  assert.match(state.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.ok(state.headers.has("strict-transport-security"));
  assert.equal((await request(`${accountApi}/dashboard`)).status, 401);
  assert.equal((await register({ ...customer, password }, "")).status, 403);
  assert.equal((await register({ ...customer, password }, origin)).status, 403);
  for (const invalid of [
    { name: "<script>" }, { email: "mia@@example.com" }, { phone: "1234" },
    { password: "too short" }, { creditCardNumber: "test-card-data" },
  ]) {
    assert.equal((await register({ ...customer, password, ...invalid })).status, 400);
  }
  assert.equal((await register({ ...customer, email: "MIA@example.com", password })).status, 202);
  assert.equal((await register({ ...customer, password: updatedPassword })).status, 202);
  assert.equal((await request(`${accountApi}/login`, { method: "POST", body: { ...login, password: updatedPassword } })).status, 401);

  const first = await signIn(request, `${accountApi}/login`, login);
  const second = await signIn(request, `${accountApi}/login`, login);
  assert.match(first.setCookie, /^__Host-ember_customer=[a-f0-9]{64}; Path=\/;.*; Secure$/);
  assert.notEqual(first.cookie, second.cookie);
  const { cookie } = first;
  assert.deepEqual(await dashboard(request, cookie), {
    profile: { ...customer, phone: "+17185550164" }, reservations: [], invoices: [],
  });
  const profile = { name: "Mía Rivers", phone: "+44 20 7946 0958" };
  const updateProfile = (body) => request(`${accountApi}/profile`, { method: "PUT", cookie, body });
  assert.equal((await updateProfile({ ...profile, email: "new@example.com" })).status, 400);
  assert.equal((await updateProfile(profile)).status, 200);
  const passwordChange = (currentPassword) => request(`${accountApi}/password`, {
    method: "PUT", cookie, body: { currentPassword, password: updatedPassword },
  });
  assert.equal((await passwordChange("wrong-password")).status, 400);
  assert.equal((await passwordChange(password)).status, 200);
  for (const session of [cookie, second.cookie]) {
    assert.equal((await request(`${accountApi}/dashboard`, { cookie: session })).status, 401);
  }

  const customerFile = join(files.directory, "customers.enc");
  const original = await readFile(customerFile, "utf8");
  for (const sensitive of [customer.email, profile.name, profile.phone, password, updatedPassword]) {
    assert.ok(!original.includes(sensitive));
  }
  const encrypted = await encryptedCustomerFile(files.directory, key);
  const data = await encrypted.read();
  assert.equal(data.accounts.length, 1);
  assert.match(data.accounts[0].secret.salt, /^[0-9a-f]{32}$/);
  assert.match(data.accounts[0].secret.key, /^[0-9a-f]{128}$/);
  assert.ok(!JSON.stringify(data).includes(updatedPassword));

  await assert.rejects(files.start(), /Set CUSTOMER_DATA_KEY to open the existing customer store/);
  await assert.rejects(files.start("", { CUSTOMER_DATA_KEY: randomBytes(32).toString("base64") }), /Cannot decrypt the customer store/);
  assert.equal(await readFile(customerFile, "utf8"), original);
  const envelope = JSON.parse(original);
  const bytes = Buffer.from(envelope.ciphertext, "base64");
  bytes[0] ^= 1;
  await writeFile(customerFile, JSON.stringify({ ...envelope, ciphertext: bytes.toString("base64") }));
  await assert.rejects(files.start("", settings), /Cannot decrypt the customer store/);
  await writeFile(customerFile, original);

  origin = await files.start("", settings);
  request = client(origin);
  const resumed = await signIn(request, `${accountApi}/login`, { email: customer.email, password: updatedPassword });
  assert.deepEqual((await dashboard(request, resumed.cookie)).profile, {
    email: customer.email, name: profile.name, phone: "+442079460958",
  });
  const logout = await request(`${accountApi}/logout`, { method: "POST", cookie: resumed.cookie });
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal((await request(`${accountApi}/dashboard`, { cookie: resumed.cookie })).status, 401);
  for (let attempt = 0; attempt <= 8; attempt++) {
    const response = await request(`${accountApi}/login`, {
      method: "POST", body: { email: "unknown@example.com", password },
    });
    assert.equal(response.status, attempt < 8 ? 401 : 429);
  }
  for (const path of ["/data/customers.enc", "/customer/encrypted-file.mjs", "/billing/invoice.mjs"]) {
    assert.equal((await request(path)).status, 404);
  }
});

test("guests and signed-in bookings stay separate; staff can issue invoices only to the verified account", async (t) => {
  const files = await testDirectory(t);
  const key = randomBytes(32).toString("base64");
  const config = { CUSTOMER_DATA_KEY: key };
  let request = client(await files.start("", config));
  const post = (path, body, cookie) => request(path, { method: "POST", body, cookie });
  const slot = seating();
  const reserve = (body, cookie) => post(`${accountApi}/reservations`, body, cookie);
  const guestBooking = { ...slot, contact: customer };
  assert.equal((await reserve(slot)).status, 401);
  for (const invalid of [
    { guests: 7 }, { guests: "2" }, { time: "1020" }, { time: 1021 },
    { date: "2026-02-30" }, { date: addDays(restaurantNow().date, -1) },
    { contact: { ...customer, creditCard: "test-card-data" } },
  ]) {
    assert.equal((await reserve({ ...guestBooking, ...invalid })).status, 400);
  }
  for (const response of await Promise.all([reserve(guestBooking), reserve(guestBooking)])) {
    assert.equal(response.status, 202);
    assert.deepEqual(await response.json(), {});
  }

  const other = { ...customer, name: "Other Guest", email: "other@example.com" };
  for (const contact of [customer, other]) {
    assert.equal((await post(`${accountApi}/register`, { ...contact, password })).status, 202);
  }
  const owner = await signIn(request, `${accountApi}/login`, { email: customer.email, password });
  const outsider = await signIn(request, `${accountApi}/login`, { email: other.email, password });
  assert.deepEqual((await dashboard(request, owner.cookie)).reservations, []);
  assert.deepEqual(await (await request(`${accountApi}/session`, { cookie: owner.cookie })).json(), { signedIn: true });
  assert.equal((await reserve(guestBooking, owner.cookie)).status, 409);
  assert.equal((await reserve(slot, owner.cookie)).status, 202);
  assert.equal((await reserve(slot, owner.cookie)).status, 202);
  const pending = (await dashboard(request, owner.cookie)).reservations;
  assert.deepEqual(pending, [{ id: pending[0].id, ...slot, status: "pending" }]);
  assert.deepEqual((await dashboard(request, outsider.cookie)).reservations, []);

  const admin = await signIn(request, "/api/admin/login", { username: "admin", password: adminPassword });
  assert.equal((await request(staffApi, { cookie: owner.cookie })).status, 401);
  for (const role of ["staff", "manager"]) {
    const team = await post("/api/admin/users", { username: role, role, password: adminPassword }, admin.cookie);
    assert.equal(team.status, 201);
  }
  const staff = await signIn(request, "/api/admin/login", { username: "staff", password: adminPassword });
  assert.equal((await request(staffApi, { cookie: staff.cookie })).status, 403);
  const manager = await signIn(request, "/api/admin/login", { username: "manager", password: adminPassword });
  assert.equal((await request(`${staffApi}?page=0`, { cookie: manager.cookie })).status, 400);
  const { reservations } = await (await request(staffApi, { cookie: manager.cookie })).json();
  assert.equal(reservations.length, 2);
  const [accountBooking, guest] = reservations;
  assert.equal(accountBooking.id, pending[0].id);
  assert.equal(accountBooking.hasAccount, true);
  assert.equal(guest.hasAccount, false);
  assert.equal(guest.contact.email, customer.email);

  const { code } = await (await request(`${accountApi}/invoice-code`, { cookie: owner.cookie })).json();
  const { code: otherCode } = await (await request(`${accountApi}/invoice-code`, { cookie: outsider.cookie })).json();
  const invoice = JSON.parse(await readFile(new URL("../.opencode/skills/generate-invoice/example.json", import.meta.url), "utf8"));
  invoice.customer = "Mía O’Neill\nmia@example.com";
  const invoiceBody = { invoice, recipientCode: code, confirmRecipient: true };
  const publish = (id, body, cookie = manager.cookie) => post(`${staffApi}/${id}/invoices`, body, cookie);
  assert.equal((await publish(accountBooking.id, invoiceBody)).status, 409);
  const confirm = (id, origin) => request(`${staffApi}/${id}`, {
    method: "PUT", cookie: manager.cookie, body: { status: "confirmed" }, origin,
  });
  assert.equal((await confirm(accountBooking.id, "https://unrelated.example")).status, 403);
  assert.equal((await confirm(accountBooking.id)).status, 200);
  assert.equal((await confirm(accountBooking.id)).status, 409);
  assert.equal((await confirm(guest.id)).status, 200);
  assert.equal((await publish(guest.id, invoiceBody)).status, 409);
  assert.equal((await publish(accountBooking.id, invoiceBody, staff.cookie)).status, 403);
  assert.equal((await publish(accountBooking.id, { ...invoiceBody, recipientCode: otherCode })).status, 400);
  assert.equal((await publish(accountBooking.id, { ...invoiceBody, confirmRecipient: false })).status, 400);
  assert.equal((await publish(accountBooking.id, { ...invoiceBody, invoice: { ...invoice, cardNumber: "test-card-data" } })).status, 400);
  const published = await publish(accountBooking.id, invoiceBody);
  assert.equal(published.status, 201);
  const issued = await published.json();
  assert.equal(issued.total, "$1,020.00");
  assert.equal((await publish(accountBooking.id, invoiceBody)).status, 409);
  assert.deepEqual((await dashboard(request, owner.cookie)).invoices, [issued]);
  assert.equal((await dashboard(request, owner.cookie)).reservations[0].status, "confirmed");
  assert.deepEqual((await dashboard(request, outsider.cookie)).invoices, []);

  const download = `${accountApi}/invoices/${issued.id}`;
  assert.equal((await request(download)).status, 401);
  assert.equal((await request(download, { cookie: outsider.cookie })).status, 404);
  assert.equal((await request(download, { cookie: admin.cookie })).status, 401);
  const content = await request(download, { cookie: owner.cookie });
  assert.match(content.headers.get("content-disposition"), /^attachment;/);
  assert.equal(content.headers.get("cache-control"), "no-store");
  assert.match(await content.text(), /mia@example\.com/);
  const storage = await readFile(join(files.directory, "customers.enc"), "utf8");
  assert.ok(!storage.includes(customer.email) && !storage.includes(invoice.number));
  request = client(await files.start("", config));
  const restarted = await signIn(request, `${accountApi}/login`, { email: customer.email, password });
  assert.equal((await request(download, { cookie: restarted.cookie })).status, 200);
});
