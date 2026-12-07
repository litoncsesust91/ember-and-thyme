# Ember & Thyme

A restaurant website with a role-based team editor. Node.js 22 or later is required; there are no dependencies to install.

## Run the site

```powershell
cd D:\IELTS\ember-and-thyme
node server.mjs
```

- Restaurant: <http://127.0.0.1:3000>
- About: <http://127.0.0.1:3000/about>
- Admin: <http://127.0.0.1:3000/admin/>

Sign in as `admin` with the initial password shown on first startup. Set `ADMIN_PASSWORD` before the first start to choose that password instead (at least 12 characters). Accounts and password changes persist across restarts; setting the environment variable again does not overwrite an existing account.

## Team access

| Role | View dashboard | Publish dishes and categories | Publish website copy, contact details, and site photos | Manage accounts |
| --- | --- | --- | --- | --- |
| Admin | Yes | Yes | Yes | Yes |
| Manager | Yes | Yes | Yes | — |
| Supervisor | Yes | Yes | — | — |
| Staff | Yes | — | — | — |

Admins can create accounts, change roles, reset passwords, and deactivate accounts under **Team accounts**. Team members can change their own passwords under **My account**. Role, password, and active-status changes invalidate the affected account’s existing sessions. At least one admin must remain active.

## Edit and publish

- **Website copy & photos:** Edit public headings, menu name, descriptions, photos, and contact details. Use **About the restaurant** to edit the homepage About section and the full About page. An address change also updates the Google Map.
- **Menu categories:** Rename or add categories. Move their dishes before removing a category.
- **Dishes:** Add, edit, and remove dishes with prices, descriptions, and photos. Check **Show in New Dishes** to feature a dish. A future publish date keeps it off the public site until that date in New York; leaving the date blank makes it available immediately.
- Select **Publish changes** to put your edits live. Photos support JPEG, PNG, and WebP up to 5 MB each.

The `data/` folder stores published content, uploaded photos, and account records. Keep it on persistent storage, restrict access to it, and back it up together. Opening `index.html` directly shows the default offline preview; use the running server to see published edits.

For a hosted site, set a strong `ADMIN_PASSWORD` before setup, use HTTPS, and set `SECURE_COOKIES=1`. If using a reverse proxy, preserve the original `Host` header. The server listens on localhost by default; `HOST`, `PORT`, and `DATA_DIR` can be configured through environment variables.

## Search and sharing

Public pages render their published content in HTML, including the homepage menu. Set `SITE_URL` to the public origin (for example, `https://www.example.com`) to add canonical URLs, social preview images, and `/sitemap.xml`. The admin dashboard is marked `noindex`.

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
