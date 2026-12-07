import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import markup from "../../../restaurant-markup.js";

const { escapeHtml } = markup;

function text(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${label} is required.`);
  }
  return value.trim();
}

function date(value, label) {
  const parsed = typeof value === "string" ? new Date(`${value}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`${label} must be a valid YYYY-MM-DD date.`);
  }
  return value;
}

function cents(value, label) {
  if (typeof value !== "string" || !/^\d+\.\d{2}$/.test(value) || value !== value.trim()) {
    throw new Error(`${label} must be a nonnegative USD amount such as "75.00".`);
  }
  return BigInt(value.replace(".", ""));
}

function usd(amount) {
  const dollars = (amount / 100n).toLocaleString("en-US");
  const pennies = String(amount % 100n).padStart(2, "0");
  return `$${dollars}.${pennies}`;
}

function renderInvoice(invoice) {
  if (!Array.isArray(invoice?.items) || !invoice.items.length) {
    throw new Error("Add at least one line item.");
  }
  const number = escapeHtml(text(invoice.number, "Invoice number"));
  const issuedOn = date(invoice.issuedOn, "Issue date");
  const dueOn = invoice.dueOn === undefined ? "" : date(invoice.dueOn, "Due date");
  if (dueOn && dueOn < issuedOn) throw new Error("Due date cannot be before the issue date.");
  const issuer = escapeHtml(text(invoice.issuer, "Issuer"));
  const customer = escapeHtml(text(invoice.customer, "Customer"));
  const tax = cents(invoice.tax, "Sales tax");
  const items = invoice.items.map((item, index) => {
    const label = `Line item ${index + 1}`;
    const description = escapeHtml(text(item?.description, `${label} description`));
    const { quantity } = item;
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw new Error(`${label} quantity must be a positive whole number.`);
    }
    const unitPrice = cents(item.unitPrice, `${label} unit price`);
    return { description, quantity, unitPrice, total: unitPrice * BigInt(quantity) };
  });
  const subtotal = items.reduce((sum, item) => sum + item.total, 0n);
  const total = subtotal + tax;
  const payment = invoice.paymentInstructions === undefined ? ""
    : escapeHtml(text(invoice.paymentInstructions, "Payment instructions"));

  const rows = items.map(({ description, quantity, unitPrice, total: lineTotal }) => `
      <tr><td>${description}</td><td>${quantity}</td><td>${usd(unitPrice)}</td><td>${usd(lineTotal)}</td></tr>`).join("");
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Invoice ${number} | Ember &amp; Thyme</title>
  <style>
    :root { color: #2d231e; font-family: system-ui, sans-serif; line-height: 1.5; }
    body { max-width: 48rem; margin: 3rem auto; padding: 0 1rem; overflow-wrap: anywhere; }
    h1, h2, p { margin: 0; }
    h1 { color: #873d29; font-family: Georgia, serif; font-size: 2.5rem; }
    h2 { font-size: 1rem; }
    header { border-bottom: 2px solid #873d29; padding-bottom: 1rem; }
    section { margin: 1.5rem 0; }
    .parties { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
    .multiline { white-space: pre-wrap; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: .5rem; border-bottom: 1px solid #d8cec6; text-align: right; vertical-align: top; }
    th:first-child, td:first-child { text-align: left; }
    td:first-child { white-space: pre-wrap; }
    dl { margin-left: auto; max-width: 16rem; }
    dl div { display: flex; gap: 1rem; justify-content: space-between; padding: .3rem .5rem; }
    dd { margin: 0; text-align: right; }
    .total { border-top: 2px solid #873d29; font-weight: bold; }
    @page { margin: 15mm; }
    @media print {
      body { max-width: none; margin: 0; padding: 0; }
      tr, dl { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <header>
    <p>Ember &amp; Thyme</p>
    <h1>Invoice ${number}</h1>
    <p>Issued: ${issuedOn}${dueOn ? ` · Due: ${dueOn}` : ""}</p>
  </header>
  <main>
    <section class="parties" aria-label="Billing details">
      <div><h2>From</h2><p class="multiline">${issuer}</p></div>
      <div><h2>Bill to</h2><p class="multiline">${customer}</p></div>
    </section>
    <table aria-label="Invoice line items in USD">
      <thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Unit price</th><th scope="col">Amount</th></tr></thead>
      <tbody>${rows}
      </tbody>
    </table>
    <dl>
      <div><dt>Subtotal</dt><dd>${usd(subtotal)}</dd></div>
      <div><dt>Sales tax</dt><dd>${usd(tax)}</dd></div>
      <div class="total"><dt>Total (USD)</dt><dd>${usd(total)}</dd></div>
    </dl>${payment ? `
    <section><h2>Payment instructions</h2><p class="multiline">${payment}</p></section>` : ""}
  </main>
</body>
</html>
`;
  return { html, total: usd(total) };
}

try {
  const [inputPath, outputPath] = process.argv.slice(2);
  if (!inputPath || !outputPath || !outputPath.toLowerCase().endsWith(".html")) {
    throw new Error("Usage: node render.mjs <invoice.json> <invoice.html>");
  }
  const input = await readFile(inputPath, "utf8");
  const invoice = renderInvoice(JSON.parse(input.replace(/^\uFEFF/, "")));
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, invoice.html, { flag: "wx" });
  console.log(`Invoice saved to ${outputPath} — total ${invoice.total} USD.`);
} catch (error) {
  console.error(error.code === "EEXIST" ? "The output already exists. Choose a new output path." : error.message);
  process.exitCode = 1;
}
