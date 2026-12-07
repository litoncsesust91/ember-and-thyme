import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { accountProfile, openAccountStore } from "./accounts.mjs";
import { openContentStore } from "./content-store.mjs";
import { renderDishCatalog } from "./dish-catalog.mjs";
import { customerRoutes } from "./customer/routes.mjs";
import { staffReservations } from "./customer/staff-routes.mjs";
import { openCustomerStore } from "./customer/store.mjs";
import { contentType, json, readBody, readJson, send } from "./http.mjs";
import { configuredSiteUrl, publicPageRedirects, publicPages, renderPublicPage, sitemap } from "./public-page.mjs";
import { RequestError } from "./storage.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT ?? 3000);
const secureCookies = process.env.SECURE_COOKIES === "1";
const siteUrl = configuredSiteUrl(process.env.SITE_URL);
const local = ["127.0.0.1", "localhost", "::1"].includes(host);
if (!local && !secureCookies) {
  throw new Error("Set SECURE_COOKIES=1 before listening beyond localhost. Serve the site through HTTPS.");
}
const directory = resolve(process.env.DATA_DIR || join(root, "data"));
const customerKey = process.env.CUSTOMER_DATA_KEY;
if (customerKey && secureCookies && siteUrl?.protocol !== "https:") {
  throw new Error("Set SITE_URL to the public HTTPS origin when enabling hosted customer accounts.");
}
const customers = await openCustomerStore(directory, customerKey);
const customerRequest = customerRoutes(customers, secureCookies, siteUrl);
const store = await openContentStore(directory);
const accounts = await openAccountStore(directory, {
  initialPassword: process.env.ADMIN_PASSWORD || undefined,
  allowTemporaryPassword: local,
});
const sessions = new Map();
const loginAttempts = new Map();
const sessionAge = 8 * 60 * 60;
const loginWindow = 10 * 60 * 1000;
const maxUploadBytes = 5 * 1024 * 1024;
const accountRequestLimit = 8192;

const staticFiles = new Map([
  ["/styles.css", "styles.css"], ["/site.js", "site.js"], ["/script.js", "script.js"],
  ["/policy.css", "policy.css"], ["/visit-map.js", "visit-map.js"],
  ["/dishes.css", "dishes.css"], ["/dish-pagination.js", "dish-pagination.js"],
  ["/restaurant.js", "restaurant.js"], ["/restaurant-markup.js", "restaurant-markup.js"],
  ["/reservation.js", "reservation.js"], ["/reservations/seating.mjs", "reservations/seating.mjs"],
  ["/account/account.css", "account/account.css"], ["/account/account.js", "account/account.js"], ["/customer/api.js", "customer/api.js"],
  ["/admin", "admin/index.html"], ["/admin/", "admin/index.html"],
  ["/admin/admin.css", "admin/admin.css"], ["/admin/admin.js", "admin/admin.js"], ["/admin/team.js", "admin/team.js"],
  ["/admin/reservations.js", "admin/reservations.js"],
]);
const privatePages = new Map([
  ["/account", "account/index.html"], ["/account/", "account/index.html"], ["/admin/reservations", "admin/reservations.html"],
]);
const types = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};

function cookie(value, age) {
  return `ember_admin=${value}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${age}${secureCookies ? "; Secure" : ""}`;
}

function sessionToken(req) {
  return /(?:^|;\s*)ember_admin=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || "")?.[1];
}

function pruneExpired(entries, now) {
  for (const [key, entry] of entries) {
    if (entry.until <= now) entries.delete(key);
  }
}

async function login(req, res) {
  const submitted = await readJson(req, accountRequestLimit);
  const now = Date.now();
  const address = req.socket.remoteAddress;
  pruneExpired(loginAttempts, now);
  const attempts = loginAttempts.get(address) || { count: 0, until: now + loginWindow };
  if (attempts.count >= 8) throw new RequestError(429, "Too many sign-in attempts. Try again in a few minutes.");
  attempts.count++;
  loginAttempts.set(address, attempts);
  const account = await accounts.authenticate(submitted?.username, submitted?.password);
  if (!account) throw new RequestError(401, "Incorrect username or password.");

  loginAttempts.delete(address);
  pruneExpired(sessions, now);
  sessions.delete(sessionToken(req));
  if (sessions.size >= 64) sessions.delete(sessions.keys().next().value);
  const token = randomBytes(32).toString("hex");
  sessions.set(token, { id: account.id, version: account.version, until: now + sessionAge * 1000 });
  json(res, 200, editorState(accountProfile(account)), { "Set-Cookie": cookie(token, sessionAge) });
}

function editorState(viewer) {
  return { ...store.snapshot(), viewer };
}

function requireViewer(token) {
  const session = sessions.get(token);
  const account = accounts.accountForSession(session);
  if (!account || session.until <= Date.now()) {
    sessions.delete(token);
    throw new RequestError(401, "Sign in again to continue.");
  }
  return accountProfile(account);
}

function requirePermission(viewer, permission, message) {
  if (!viewer.permissions[permission]) throw new RequestError(403, message);
}

async function adminRequest(req, res, path) {
  const { method } = req;
  const origin = req.headers.origin;
  const currentOrigin = `${secureCookies ? "https" : "http"}://${req.headers.host}`;
  if (method !== "GET" && origin && origin !== currentOrigin) {
    throw new RequestError(403, "Submit changes from the admin panel.");
  }
  if (path === "/api/admin/login" && method === "POST") return login(req, res);

  const token = sessionToken(req);
  if (path === "/api/admin/logout" && method === "POST") {
    sessions.delete(token);
    return json(res, 200, {}, { "Set-Cookie": cookie("", 0) });
  }
  const viewer = requireViewer(token);
  const session = sessions.get(token);
  if (path === "/api/admin/password" && method === "POST") {
    await accounts.changePassword(session, await readJson(req, accountRequestLimit));
    sessions.delete(token);
    return json(res, 200, {}, { "Set-Cookie": cookie("", 0) });
  }
  const accountId = /^\/api\/admin\/users\/([0-9a-f-]{36})$/.exec(path)?.[1];
  if (path === "/api/admin/users" || accountId) {
    requirePermission(viewer, "manageTeam", "Only admins can manage team accounts.");
    if (path === "/api/admin/users" && method === "GET") return json(res, 200, { users: accounts.list(session) });
    if (path === "/api/admin/users" && method === "POST") {
      return json(res, 201, await accounts.create(session, await readJson(req, accountRequestLimit)));
    }
    if (accountId && method === "PUT") {
      return json(res, 200, await accounts.update(session, accountId, await readJson(req, accountRequestLimit)));
    }
  }
  if (path === "/api/admin/content") {
    if (method === "GET") return json(res, 200, editorState(viewer));
    if (method === "PUT") {
      requirePermission(viewer, "editMenu", "Your account has read-only access.");
      const update = await readJson(req);
      const published = await store.save(update, (next, previous) => {
        const current = requireViewer(token);
        requirePermission(current, "editMenu", "Your account has read-only access.");
        if (!current.permissions.editWebsite && ["copy", "contact", "images"].some((key) => !isDeepStrictEqual(next[key], previous[key]))) {
          throw new RequestError(403, "Supervisors can publish menus, categories, and dishes only.");
        }
        if (current.role !== "admin" && !isDeepStrictEqual(next.returnPolicy, previous.returnPolicy)) {
          throw new RequestError(403, "Only admins can publish the return policy.");
        }
      });
      return json(res, 200, published);
    }
  }
  if (path === "/api/admin/images" && method === "POST") {
    requirePermission(viewer, "editMenu", "Your account has read-only access.");
    const type = contentType(req);
    if (!["image/jpeg", "image/png", "image/webp"].includes(type)) {
      throw new RequestError(415, "Upload a JPEG, PNG, or WebP image.");
    }
    const bytes = await readBody(req, maxUploadBytes);
    requirePermission(requireViewer(token), "editMenu", "Your account has read-only access.");
    return json(res, 201, { src: await store.upload(bytes, type) });
  }
  throw new RequestError(404, "Page not found.");
}

async function route(req, res) {
  const url = new URL(req.url, "http://localhost");
  const { pathname: path, search } = url;
  if (path.startsWith("/api/customer/")) return customerRequest(req, res, url);
  if (path === "/api/admin/reservations" || path.startsWith("/api/admin/reservations/")) {
    return staffReservations(req, res, url, {
      store: customers, secure: secureCookies, siteUrl, viewer: () => requireViewer(sessionToken(req)),
    });
  }
  if (path.startsWith("/api/admin/")) return adminRequest(req, res, path);
  if (req.method !== "GET" && req.method !== "HEAD") throw new RequestError(405, "Method not allowed.");
  const head = req.method === "HEAD";
  const redirect = publicPageRedirects.get(path);
  if (redirect) return send(res, 308, undefined, { Location: `${redirect}${search}` });
  if (publicPages.has(path)) {
    const content = store.publicContent();
    const catalog = path === "/dishes" ? renderDishCatalog(content, url.searchParams) : null;
    if (catalog?.redirect) return send(res, 302, undefined, { Location: catalog.href, "Cache-Control": "no-store" });
    const template = await readFile(join(root, publicPages.get(path)), "utf8");
    let html = renderPublicPage(template, catalog?.href ?? path, content, siteUrl);
    if (catalog) html = html.replace("<!-- dish results -->", () => catalog.html);
    return send(res, 200, head ? undefined : html, {
      "Content-Type": types[".html"],
      "Content-Length": Buffer.byteLength(html),
      "Cache-Control": "no-cache",
    });
  }
  if (path === "/robots.txt") {
    const lines = ["User-agent: *", "Disallow: /api/admin/", "Disallow: /api/customer/"];
    if (siteUrl) lines.push(`Sitemap: ${new URL("/sitemap.xml", siteUrl)}`);
    return send(res, 200, head ? undefined : `${lines.join("\n")}\n`, { "Content-Type": types[".txt"] });
  }
  if (path === "/sitemap.xml" && siteUrl) {
    return send(res, 200, head ? undefined : sitemap(siteUrl), { "Content-Type": "application/xml; charset=utf-8" });
  }
  if (path === "/content.js") {
    return send(res, 200, head ? undefined : `const restaurantContent = ${JSON.stringify(store.publicContent())};\n`, {
      "Content-Type": types[".js"],
      "Cache-Control": "no-store",
    });
  }
  if (path.startsWith("/uploads/")) {
    const { bytes, type } = await store.readImage(path.slice(9));
    return send(res, 200, head ? undefined : bytes, {
      "Content-Type": type,
      "Content-Length": bytes.length,
      "Cache-Control": "public, max-age=31536000, immutable",
    });
  }

  const asset = /^\/(assets\/[a-z0-9.-]+\.(?:webp|svg|woff2|txt))$/.exec(path)?.[1];
  const privatePage = privatePages.get(path);
  const filename = privatePage || staticFiles.get(path) || asset;
  if (!filename) throw new RequestError(404, "Page not found.");
  const bytes = await readFile(join(root, filename));
  return send(res, 200, head ? undefined : bytes, {
    "Content-Type": types[extname(filename)],
    "Content-Length": bytes.length,
    "Cache-Control": privatePage ? "no-store" : "no-cache",
    ...(filename === "admin/index.html" && { "Content-Security-Policy": "frame-ancestors 'none'" }),
    ...(privatePage && {
      "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; font-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
      "Referrer-Policy": "no-referrer",
    }),
  });
}

const server = createServer(async (req, res) => {
  if (secureCookies) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  try {
    await route(req, res);
  } catch (error) {
    if (error instanceof RequestError) {
      json(res, error.status, { error: error.message });
    } else if (error.code === "ENOENT") {
      json(res, 404, { error: "File not found." });
    } else {
      if (req.url.includes("/api/customer/") || req.url.includes("/api/admin/reservations")) {
        console.error("A customer data request failed.", error.code || error.name);
      } else {
        console.error(error);
      }
      json(res, 500, { error: "The server could not complete this request." });
    }
  }
});

server.listen(port, host, () => {
  const authority = host.includes(":") ? `[${host}]` : host;
  const url = `http://${authority}:${server.address().port}`;
  console.log(`Restaurant: ${url}\nAdmin:      ${url}/admin/`);
  if (accounts.temporaryPassword) {
    console.log(`Initial account: admin\nInitial admin password: ${accounts.temporaryPassword}`);
  }
});
