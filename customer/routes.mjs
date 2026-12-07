import { json, readJson, requireSameOrigin, send } from "../http.mjs";
import { isLoginPassword } from "../passwords.mjs";
import { restaurantNow } from "../reservations/seating.mjs";
import { RequestError } from "../storage.mjs";
import { recipientCode } from "./invoice-recipient.mjs";
import { customerSessions } from "./sessions.mjs";
import { customerThrottle } from "./throttle.mjs";
import { emailAddress, fields, profileFields, reservationFields, uuid } from "./validation.mjs";

const invoicePath = new RegExp(`^/api/customer/invoices/(${uuid})$`);
const requestLimit = 4096;

export function customerRoutes(store, secure, siteUrl) {
  const sessions = store && customerSessions(store, secure);
  const throttle = customerThrottle();

  return async (req, res, { pathname, search }) => {
    if (!store) throw new RequestError(503, "Online accounts and reservations are unavailable. Please call the restaurant.");
    if (search) throw new RequestError(400, "Unexpected query parameters.");
    const { method } = req;
    if (method !== "GET") requireSameOrigin(req, secure, siteUrl);
    const authorize = () => sessions.require(req);
    const address = req.socket.remoteAddress;

    if (pathname === "/api/customer/session" && method === "GET") {
      return json(res, 200, { signedIn: Boolean(sessions.get(req)) });
    }
    if (pathname === "/api/customer/register" && method === "POST") {
      throttle.check(`register:${address}`, 20);
      const input = await readJson(req, requestLimit);
      fields(input, ["name", "email", "phone", "password"]);
      const contact = { ...profileFields(input), email: emailAddress(input.email) };
      await throttle.authenticate(() => store.register(contact, input.password));
      return json(res, 202, {});
    }
    if (pathname === "/api/customer/login" && method === "POST") {
      throttle.check(`login:${address}`, 40);
      const input = await readJson(req, requestLimit);
      fields(input, ["email", "password"]);
      const email = emailAddress(input.email);
      if (!isLoginPassword(input.password)) throw new RequestError(400, "Enter your password.");
      throttle.check(`login-address:${email}`, 8);
      const account = await throttle.authenticate(() => store.authenticate(email, input.password));
      if (!account) throw new RequestError(401, "Incorrect email or password.");
      return json(res, 200, {}, { "Set-Cookie": sessions.start(req, account) });
    }
    if (pathname === "/api/customer/logout" && method === "POST") {
      return json(res, 200, {}, { "Set-Cookie": sessions.end(req) });
    }
    if (pathname === "/api/customer/reservations" && method === "POST") {
      throttle.check(`reserve:${address}`, 40);
      const input = await readJson(req, requestLimit);
      fields(input, ["date", "time", "guests", "contact"]);
      const seating = reservationFields(input, restaurantNow());
      if (input.contact === undefined) {
        const account = authorize();
        throttle.check(`reserve-account:${account.id}`, 12);
        await store.reserve(seating, undefined, authorize);
      } else {
        if (sessions.get(req)) throw new RequestError(409, "You’re signed in. Reload the page to request a table with your account.");
        fields(input.contact, ["name", "email", "phone"]);
        const details = { ...profileFields(input.contact), email: emailAddress(input.contact.email) };
        await store.reserve(seating, details);
      }
      return json(res, 202, {});
    }
    if (pathname === "/api/customer/dashboard" && method === "GET") {
      return json(res, 200, store.dashboard(authorize()));
    }
    if (pathname === "/api/customer/invoice-code" && method === "GET") {
      return json(res, 200, { code: recipientCode(authorize()) });
    }
    if (pathname === "/api/customer/profile" && method === "PUT") {
      const account = authorize();
      throttle.check(`profile:${account.id}`, 20);
      const input = await readJson(req, requestLimit);
      fields(input, ["name", "phone"]);
      return json(res, 200, { profile: await store.updateProfile(authorize, profileFields(input)) });
    }
    if (pathname === "/api/customer/password" && method === "PUT") {
      const account = authorize();
      throttle.check(`password:${address}`, 30);
      throttle.check(`password-account:${account.id}`, 8);
      const input = await readJson(req, requestLimit);
      fields(input, ["currentPassword", "password"]);
      if (!isLoginPassword(input.currentPassword)) throw new RequestError(400, "Enter your current password.");
      await throttle.authenticate(() => store.changePassword(authorize, input.currentPassword, input.password));
      return json(res, 200, {}, { "Set-Cookie": sessions.end(req) });
    }
    const invoiceId = invoicePath.exec(pathname)?.[1];
    if (invoiceId && method === "GET") {
      const invoice = store.invoiceFor(authorize(), invoiceId);
      return send(res, 200, invoice.html, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `attachment; filename="invoice-${invoiceId}.html"`,
        "Cache-Control": "no-store",
        "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        "Referrer-Policy": "no-referrer",
      });
    }
    throw new RequestError(404, "Page not found.");
  };
}
