import { randomUUID } from "node:crypto";
import { dummySecret, passwordMatches, passwordSecret } from "../passwords.mjs";
import { restaurantNow, seatingTimes } from "../reservations/seating.mjs";
import { RequestError } from "../storage.mjs";
import { encryptedCustomerFile } from "./encrypted-file.mjs";
import { matchesRecipientCode } from "./invoice-recipient.mjs";

function profile({ email, name, phone }) {
  return { email, name, phone };
}

function reservationSummary({ id, date, time, guests, status }) {
  return { id, date, time, guests, status };
}

function invoiceSummary({ id, number, issuedOn, total }) {
  return { id, number, issuedOn, total };
}

export async function openCustomerStore(directory, key) {
  const file = await encryptedCustomerFile(directory, key);
  if (!file) return null;
  let data = await file.read() ?? { accounts: [], reservations: [], invoices: [] };
  if (![data.accounts, data.reservations, data.invoices].every(Array.isArray)) {
    throw new Error("Invalid customer store. Restore a valid backup.");
  }
  let writes = Promise.resolve();

  function save(change) {
    const write = writes.then(async () => {
      const update = change(data);
      if (!update) return;
      const { collection, records, result } = update;
      const next = { ...data, [collection]: records };
      await file.write(next);
      data = next;
      return result;
    });
    writes = write.catch(() => {});
    return write;
  }

  function accountForSession(session) {
    return data.accounts.find(({ id, version }) => id === session?.id && version === session.version);
  }

  return {
    accountForSession,
    async register(contact, password) {
      const secret = await passwordSecret(password);
      return save(({ accounts }) => {
        if (accounts.some(({ email }) => email === contact.email)) return;
        const account = { ...contact, id: randomUUID(), version: randomUUID(), secret };
        return { collection: "accounts", records: [...accounts, account] };
      });
    },
    async authenticate(email, password) {
      const account = data.accounts.find((entry) => entry.email === email);
      const valid = await passwordMatches(password, account?.secret ?? dummySecret);
      return valid ? accountForSession(account) : undefined;
    },
    dashboard(account) {
      return {
        profile: profile(account),
        reservations: data.reservations.filter(({ customerId }) => customerId === account.id).map(reservationSummary).reverse(),
        invoices: data.invoices.filter(({ customerId }) => customerId === account.id).map(invoiceSummary).reverse(),
      };
    },
    updateProfile(authorize, contact) {
      return save(({ accounts }) => {
        const account = authorize();
        const updated = { ...account, ...contact };
        const records = accounts.map((entry) => entry.id === account.id ? updated : entry);
        return { collection: "accounts", records, result: profile(updated) };
      });
    },
    async changePassword(authorize, currentPassword, password) {
      const account = authorize();
      if (!await passwordMatches(currentPassword, account.secret)) {
        throw new RequestError(400, "The current password is incorrect.");
      }
      const secret = await passwordSecret(password);
      return save(({ accounts }) => {
        const current = authorize();
        const updated = { ...current, secret, version: randomUUID() };
        const records = accounts.map((entry) => entry.id === current.id ? updated : entry);
        return { collection: "accounts", records };
      });
    },
    reserve(seating, contact, authorize) {
      return save(({ reservations }) => {
        const account = authorize?.();
        const details = account ? { name: account.name, phone: account.phone, email: account.email } : contact;
        const customerId = account?.id ?? null;
        if (!seatingTimes(seating.date, restaurantNow()).includes(seating.time)) {
          throw new RequestError(400, "That seating time has passed. Choose a new time.");
        }
        const existing = reservations.find((entry) => {
          if (entry.status === "declined" || entry.date !== seating.date || entry.time !== seating.time) return false;
          if (customerId) return entry.customerId === customerId;
          return !entry.customerId && entry.contact.email === details.email && entry.contact.phone === details.phone;
        });
        if (existing) return;
        const reservation = { ...seating, contact: details, customerId, id: randomUUID(), status: "pending" };
        return { collection: "reservations", records: [...reservations, reservation] };
      });
    },
    listReservations(page) {
      const pageSize = 25;
      const end = Math.max(0, data.reservations.length - (page - 1) * pageSize);
      const start = Math.max(0, end - pageSize);
      const reservations = data.reservations.slice(start, end).reverse().map((entry) => ({
        ...reservationSummary(entry), contact: entry.contact, hasAccount: Boolean(entry.customerId),
      }));
      return { reservations, hasMore: start > 0 };
    },
    updateReservation(authorize, id, status) {
      return save(({ reservations }) => {
        authorize();
        const reservation = reservations.find((entry) => entry.id === id);
        if (!reservation) throw new RequestError(404, "Reservation not found.");
        if (reservation.status !== "pending") throw new RequestError(409, "This request has already been reviewed.");
        if (status === "confirmed" && !seatingTimes(reservation.date, restaurantNow()).includes(reservation.time)) {
          throw new RequestError(409, "This seating time has passed.");
        }
        const updated = { ...reservation, status };
        return {
          collection: "reservations", records: reservations.map((entry) => entry.id === id ? updated : entry),
          result: reservationSummary(updated),
        };
      });
    },
    publishInvoice(authorize, reservationId, code, invoice) {
      return save(({ accounts, reservations, invoices }) => {
        authorize();
        const reservation = reservations.find((entry) => entry.id === reservationId);
        if (!reservation) throw new RequestError(404, "Reservation not found.");
        if (!reservation.customerId || reservation.status !== "confirmed") {
          throw new RequestError(409, "Invoices require a confirmed reservation linked to a customer account.");
        }
        const account = accounts.find(({ id }) => id === reservation.customerId);
        if (!account || !matchesRecipientCode(account, code)) {
          throw new RequestError(400, "The billing code is invalid or expired for this account.");
        }
        if (invoices.some(({ number }) => number.toLowerCase() === invoice.number.toLowerCase())) {
          throw new RequestError(409, "This invoice number is already in use.");
        }
        const issued = { ...invoice, customerId: reservation.customerId, reservationId, id: randomUUID() };
        return { collection: "invoices", records: [...invoices, issued], result: invoiceSummary(issued) };
      });
    },
    invoiceFor(account, id) {
      const invoice = data.invoices.find((entry) => entry.id === id && entry.customerId === account.id);
      if (!invoice) throw new RequestError(404, "Invoice not found.");
      return invoice;
    },
  };
}
