# Ember & Thyme

A restaurant website with a role-based team editor. Node.js 22 or later is required; there are no dependencies to install.

## Run the site

```powershell
cd D:\IELTS\ember-and-thyme
node server.mjs
```

- Restaurant: <http://127.0.0.1:3000>
- About: <http://127.0.0.1:3000/about>
- Customer account: <http://127.0.0.1:3000/account/>
- Admin: <http://127.0.0.1:3000/admin/>

Sign in as `admin` with the initial password shown on first startup. Set `ADMIN_PASSWORD` before the first start to choose that password instead (at least 12 characters). Accounts and password changes persist across restarts; setting the environment variable again does not overwrite an existing account.

## Team access

| Role | View dashboard | Publish menus, categories, and dishes | Publish website copy, contact details, and site photos | Manage accounts |
| --- | --- | --- | --- | --- |
| Admin | Yes | Yes | Yes | Yes |
| Manager | Yes | Yes | Yes | — |
| Supervisor | Yes | Yes | — | — |
| Staff | Yes | — | — | — |

Admins can create accounts, change roles, reset passwords, and deactivate accounts under **Team accounts**. Team members can change their own passwords under **My account**. Role, password, and active-status changes invalidate the affected account’s existing sessions. At least one admin must remain active.

## Edit and publish

- **Website copy & photos:** Edit public headings, menu name, descriptions, photos, and contact details. Use **About the restaurant** to edit the homepage About section and the full About page. An address change also updates the Google Map.
- **Menus:** Add a named menu and optional introduction. Assign categories to it under **Menu categories**, then publish. Guests can switch between menus on the homepage.
- **Menu categories:** Rename, add, or move categories between menus. Dishes follow their category. Move the dishes before removing a category, and move the categories before removing a menu.
- **Dishes:** Add, edit, and remove dishes with prices, descriptions, and photos. Check **Show in New Dishes** to feature a dish. A future publish date keeps it off the public site until that date in New York; leaving the date blank makes it available immediately.
- **Return policy:** An admin can edit reservation changes, deposits and refunds, and order issues. Select **Publish changes** to update `/return-policy` for guests.
- Select **Publish changes** to put your edits live. Photos support JPEG, PNG, and WebP up to 5 MB each.

The `data/` folder stores published content, uploaded photos, and account records. Keep it on persistent storage, restrict access to it, and back it up together. Opening `index.html` directly shows the default offline preview; use the running server to see published edits.

For a hosted site, set a strong `ADMIN_PASSWORD` before setup, use HTTPS, and set `SECURE_COOKIES=1`. If using a reverse proxy, preserve the original `Host` header. The server listens on localhost by default; `HOST`, `PORT`, and `DATA_DIR` can be configured through environment variables.

## Enable customer accounts and reservations

Set `CUSTOMER_DATA_KEY` to a base64-encoded 32-byte secret before starting the server. Generate it once and store it in a password manager or deployment secret store. For the first local run in PowerShell:

```powershell
$env:CUSTOMER_DATA_KEY = node -p "require('node:crypto').randomBytes(32).toString('base64')"
node server.mjs
```

Reuse the same key across restarts. The server encrypts profiles, reservations, and invoice records in `DATA_DIR/customers.enc` with AES-256-GCM and stores salted scrypt password hashes. Keep `DATA_DIR` private, run one server process per data directory, and back up the encrypted file and key separately. A fresh site without a key offers phone booking instead of accepting customer data; an existing encrypted store requires its original key to start.

For production, set `SITE_URL` to the exact public HTTPS origin, set `SECURE_COOKIES=1`, and keep the Node listener accessible only through the HTTPS proxy. Keep request bodies and cookies out of proxy logs, and apply edge rate limits for sign-in and booking. The site does not accept card payments or collect card numbers.

### Reservations and customer invoices

- Guests give their name, email, and phone when requesting a table. Signed-in customers use their profile details and see their requests in **My Account**. Guest requests stay separate from accounts even if the email matches.
- Admins and managers open **Reservations & invoices** from `/admin/`. Check table availability, then confirm or decline the request and contact the guest directly. The site does not send confirmation emails.
- To publish an invoice, choose a confirmed reservation linked to an account. Verify the recipient directly and ask for the temporary billing code from **My Account → Invoices**. Paste the invoice JSON and enter the code. Only that signed-in account can download the published invoice. Customer email addresses are not verified automatically.

## Search and sharing

Public pages render their published content in HTML, including the homepage menu. Set `SITE_URL` to the public origin (for example, `https://www.example.com`) to add canonical URLs, social preview images, and `/sitemap.xml`. The admin dashboard is marked `noindex`.

`/dishes` lists current dishes from all menus, 12 per page. Guests can search names and descriptions, filter by menu or category, and sort by name or price. The URL preserves the selections and works without JavaScript.

## Privacy notice

`/privacy` describes the website’s data handling and EU GDPR rights. It uses the published restaurant contact details. Before going live, replace the example address and email in the editor with the operator’s real contact details. In `privacy.html`, confirm the legal controller name, add any required EU representative or data protection officer contact, and verify that the provider, international transfer, and retention disclosures match the deployment and the operator’s procedures for handling privacy requests.

## Generate an invoice

Open this repository in OpenCode and ask: `@generate-invoice Create an invoice for a private dinner.` The skill collects the billing details and creates a printable USD invoice. Open the result in a browser to print it or save it as a PDF.

To try the renderer directly with sample data:

```powershell
node .opencode/skills/generate-invoice/render.mjs .opencode/skills/generate-invoice/example.json data/invoices/SAMPLE-001.html
```

## Test

```powershell
node --test
```
