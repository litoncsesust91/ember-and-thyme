---
name: generate-invoice
description: Generate a printable USD invoice for Ember & Thyme catering, private dining, or other customer orders.
---

## Workflow

1. Collect the invoice number, issue date, issuer and customer billing details, line items (description, quantity, unit price), and confirmed sales tax amount. Ask for missing required details. Include a due date or payment instructions only if supplied. Use confirmed billing details and agreed prices; the public site's contact details and menu prices are not billing records.
2. Use `example.json` beside this file as the input schema. Use dates in `YYYY-MM-DD` format, positive whole-number quantities, and USD amounts as strings with two decimal places. Use `"0.00"` for tax only when the user confirms that no tax applies.
3. Save the input under `data/invoices/` in the repository (Git ignores `data/`). From the repository root, run the renderer with the input and output paths:

   ```powershell
   node .opencode/skills/generate-invoice/render.mjs data/invoices/INV-001.json data/invoices/INV-001.html
   ```

4. Return the invoice path and the calculated total. Open the HTML in a browser and choose **Print → Save as PDF** when a PDF is needed. Keep customer details in local invoice files, and send an invoice only when explicitly requested.

The renderer calculates line totals, subtotal, and total from the input. It does not assign invoice numbers or replace an existing output file.

To publish to a customer account instead, prepare the invoice JSON for an admin or manager to enter in **Reservations & invoices**. The staff member must choose a confirmed account reservation and verify the billing code provided by the customer. Do not include card details. Keep any offline invoice files private; the standalone renderer creates a readable HTML export.
