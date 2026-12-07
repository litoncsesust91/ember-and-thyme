import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { accountProfile, openAccountStore } from "./accounts.mjs";
import { openContentStore } from "./content-store.mjs";
import { configuredSiteUrl, publicPages, renderPublicPage, sitemap } from "./public-page.mjs";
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
const jsonLimit = 2 * 1024 * 1024;
const accountRequestLimit = 8192;

const staticFiles = new Map([
  ["/styles.css", "styles.css"], ["/site.js", "site.js"], ["/script.js", "script.js"],
  ["/restaurant.js", "restaurant.js"], ["/restaurant-markup.js", "restaurant-markup.js"],
  ["/admin", "admin/index.html"], ["/admin/", "admin/index.html"],
  ["/admin/admin.css", "admin/admin.css"], ["/admin/admin.js", "admin/admin.js"], ["/admin/team.js", "admin/team.js"],
]);
const types = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "X-Content-Type-Options": "nosniff", ...headers });
  res.end(body);
}

function json(res, status, body, headers = {}) {
  send(res, status, JSON.stringify(body), {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers,
  });
}

function cookie(value, age) {
  return `ember_admin=${value}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${age}${secureCookies ? "; Secure" : ""}`;
}

function sessionToken(req) {
  return /(?:^|;\s*)ember_admin=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || "")?.[1];
}

async function readBody(req, limit) {
  if (Number(req.headers["content-length"]) > limit) {
    req.resume();
    throw new RequestError(413, "Request is too large.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw new RequestError(413, "Request is too large.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function contentType(req) {
  return req.headers["content-type"]?.split(";")[0].trim().toLowerCase();
}

async function readJson(req, limit = jsonLimit) {
  if (contentType(req) !== "application/json") throw new RequestError(415, "Send a JSON request.");
  const body = await readBody(req, limit);
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw new RequestError(400, "Invalid JSON.");
  }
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
          throw new RequestError(403, "Supervisors can publish menu categories and dishes only.");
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
  const { pathname: path, search } = new URL(req.url, "http://localhost");
  if (path.startsWith("/api/admin/")) return adminRequest(req, res, path);
  if (req.method !== "GET" && req.method !== "HEAD") throw new RequestError(405, "Method not allowed.");
  const head = req.method === "HEAD";
  if (path === "/index.html" || path === "/about.html" || path === "/about/") {
    const canonicalPath = path === "/index.html" ? "/" : "/about";
    return send(res, 308, undefined, { Location: `${canonicalPath}${search}` });
  }
  if (publicPages.has(path)) {
    const template = await readFile(join(root, publicPages.get(path)), "utf8");
    const html = renderPublicPage(template, path, store.publicContent(), siteUrl);
    return send(res, 200, head ? undefined : html, {
      "Content-Type": types[".html"],
      "Content-Length": Buffer.byteLength(html),
      "Cache-Control": "no-cache",
    });
  }
  if (path === "/robots.txt") {
    const lines = ["User-agent: *", "Disallow: /api/admin/"];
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
  const filename = staticFiles.get(path) || asset;
  if (!filename) throw new RequestError(404, "Page not found.");
  const bytes = await readFile(join(root, filename));
  return send(res, 200, head ? undefined : bytes, {
    "Content-Type": types[extname(filename)],
    "Content-Length": bytes.length,
    "Cache-Control": "no-cache",
    ...(filename === "admin/index.html" && { "Content-Security-Policy": "frame-ancestors 'none'" }),
  });
}

const server = createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (error) {
    if (error instanceof RequestError) {
      json(res, error.status, { error: error.message });
    } else if (error.code === "ENOENT") {
      json(res, 404, { error: "File not found." });
    } else {
      console.error(error);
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
