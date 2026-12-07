import { InvoiceInputError, renderInvoice } from "../billing/invoice.mjs";
import { json, readJson, requireSameOrigin } from "../http.mjs";
import { RequestError } from "../storage.mjs";
import { recipientCodePattern } from "./invoice-recipient.mjs";
import { fields, uuid } from "./validation.mjs";

const reservationsPath = "/api/admin/reservations";
const reservationPath = new RegExp(`^${reservationsPath}/(${uuid})(/invoices)?$`);

export async function staffReservations(req, res, url, { store, secure, siteUrl, viewer }) {
  function authorize() {
    if (!["admin", "manager"].includes(viewer().role)) {
      throw new RequestError(403, "Only admins and managers can manage reservations and issue invoices.");
    }
  }

  authorize();
  if (!store) throw new RequestError(503, "Online reservations are not configured.");
  const { method } = req;
  const { pathname, searchParams } = url;

  if (pathname === reservationsPath && method === "GET") {
    const page = searchParams.get("page") ?? "1";
    if ([...searchParams.keys()].some((name) => name !== "page") || searchParams.size > 1 || !/^[1-9]\d{0,7}$/.test(page)) {
      throw new RequestError(400, "Choose a valid page.");
    }
    return json(res, 200, store.listReservations(Number(page)));
  }

  const match = reservationPath.exec(pathname);
  if (match && searchParams.size === 0) {
    const [, id, invoicePath] = match;
    if (!invoicePath && method === "PUT") {
      requireSameOrigin(req, secure, siteUrl);
      const input = await readJson(req, 1024);
      fields(input, ["status"]);
      if (!["confirmed", "declined"].includes(input.status)) throw new RequestError(400, "Choose confirm or decline.");
      return json(res, 200, await store.updateReservation(authorize, id, input.status));
    }
    if (invoicePath && method === "POST") {
      requireSameOrigin(req, secure, siteUrl);
      const input = await readJson(req, 64 * 1024);
      fields(input, ["confirmRecipient", "recipientCode", "invoice"]);
      if (input.confirmRecipient !== true) throw new RequestError(400, "Verify the invoice recipient before publishing.");
      const code = typeof input.recipientCode === "string" ? input.recipientCode.trim().toLowerCase() : "";
      if (code.length !== 16 || !recipientCodePattern.test(code)) {
        throw new RequestError(400, "Enter the billing code from the customer’s dashboard.");
      }
      fields(input.invoice, ["number", "issuedOn", "dueOn", "issuer", "customer", "items", "tax", "paymentInstructions"]);
      if (Array.isArray(input.invoice.items)) {
        for (const item of input.invoice.items) fields(item, ["description", "quantity", "unitPrice"]);
      }
      let invoice;
      try {
        invoice = renderInvoice(input.invoice);
      } catch (error) {
        if (!(error instanceof InvoiceInputError)) throw error;
        throw new RequestError(400, error.message);
      }
      return json(res, 201, await store.publishInvoice(authorize, id, code, invoice));
    }
  }
  throw new RequestError(404, "Page not found.");
}
