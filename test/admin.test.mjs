import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { openContentStore } from "../content-store.mjs";

const serverFile = fileURLToPath(new URL("../server.mjs", import.meta.url));
const password = "local-test-password";

async function testDirectory(t) {
  const harnessTemp = join(tmpdir(), "opencode");
  const parent = existsSync(harnessTemp) ? harnessTemp : tmpdir();
  const directory = await mkdtemp(join(parent, "ember-test-"));
  let running;
  t.after(async () => {
    await running?.stop();
    await rm(directory, { recursive: true, force: true });
  });
  return {
    directory,
    async start(siteUrl = "") {
      await running?.stop();
      running = await startServer(directory, siteUrl);
      return running.origin;
    },
  };
}

async function startServer(directory, siteUrl) {
  const child = spawn(process.execPath, [serverFile], {
    env: { ...process.env, DATA_DIR: directory, HOST: "127.0.0.1", PORT: "0", ADMIN_PASSWORD: password, SECURE_COOKIES: "0", SITE_URL: siteUrl },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const closed = once(child, "close");
  let output = "";
  child.stderr.on("data", (chunk) => { output += chunk; });
  async function stop() {
    child.kill();
    await closed;
  }
  try {
    const origin = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Server failed to start: ${output}`)), 5000);
      child.stdout.on("data", (chunk) => {
        output += chunk;
        const url = /Restaurant: (http:\/\/127\.0\.0\.1:\d+)/.exec(output)?.[1];
        if (url) {
          clearTimeout(timer);
          resolve(url);
        }
      });
      child.once("error", reject);
      child.once("close", () => {
        clearTimeout(timer);
        reject(new Error(`Server stopped: ${output}`));
      });
    });
    return { origin, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

function submit(method, data, cookie, origin) {
  return {
    method,
    headers: { "Content-Type": "application/json", ...(cookie && { Cookie: cookie }), ...(origin && { Origin: origin }) },
    body: JSON.stringify(data),
  };
}

function trySignIn(origin, username, accountPassword) {
  return fetch(`${origin}/api/admin/login`, submit("POST", { username, password: accountPassword }, "", origin));
}

async function signIn(origin, username = "admin", accountPassword = password) {
  const response = await trySignIn(origin, username, accountPassword);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
  return { cookie: response.headers.get("set-cookie").split(";")[0], state: await response.json() };
}

test("editing requires a valid session and same-origin writes", async (t) => {
  const files = await testDirectory(t);
  const origin = await files.start();
  const content = `${origin}/api/admin/content`;
  assert.equal((await fetch(`${origin}/admin/`)).status, 200);
  assert.equal((await fetch(content)).status, 401);
  assert.equal((await fetch(content, submit("PUT", {}))).status, 401);
  assert.equal((await trySignIn(origin, "admin", "wrong")).status, 401);

  const { cookie, state } = await signIn(origin);
  assert.equal((await fetch(content, submit("PUT", state, cookie, "https://example.com"))).status, 403);
  assert.equal((await fetch(`${origin}/api/admin/logout`, { method: "POST", headers: { Cookie: cookie, Origin: origin } })).status, 200);
  assert.equal((await fetch(content, { headers: { Cookie: cookie } })).status, 401);
});

async function createUser(origin, cookie, username, role, accountPassword = password) {
  const response = await fetch(`${origin}/api/admin/users`, submit("POST", { username, role, password: accountPassword }, cookie, origin));
  assert.equal(response.status, 201);
  return response.json();
}

test("each role has server-enforced permissions for content, uploads, and accounts", async (t) => {
  const files = await testDirectory(t);
  const origin = await files.start();
  const admin = await signIn(origin);
  const endpoint = `${origin}/api/admin`;
  assert.equal(admin.state.viewer.role, "admin");
  assert.equal(admin.state.viewer.permissions.manageTeam, true);
  const photo = await readFile(new URL("../assets/burrata.webp", import.meta.url));
  const roles = [
    { role: "staff", website: false, menu: false },
    { role: "supervisor", website: false, menu: true },
    { role: "manager", website: true, menu: true },
  ];
  for (const { role, website, menu } of roles) {
    const user = await createUser(origin, admin.cookie, role, role);
    assert.equal(user.role, role);
    const { cookie, state } = await signIn(origin, role);
    assert.deepEqual(state.viewer.permissions, { editWebsite: website, editMenu: menu, manageTeam: false });
    assert.equal((await fetch(`${endpoint}/content`, { headers: { Cookie: cookie } })).status, 200);
    assert.equal((await fetch(`${endpoint}/users`, { headers: { Cookie: cookie } })).status, 403);
    assert.equal((await fetch(`${endpoint}/users`, submit("POST", { username: "unapproved", role: "admin", password }, cookie, origin))).status, 403);
    assert.equal((await fetch(`${endpoint}/users/${user.id}`, submit("PUT", { ...user, role: "admin" }, cookie, origin))).status, 403);
    const upload = await fetch(`${endpoint}/images`, {
      method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "image/webp" }, body: photo,
    });
    assert.equal(upload.status, menu ? 201 : 403);

    if (role === "supervisor") {
      const changes = [
        (content) => { content.copy.heroHeading = "Restricted heading"; },
        (content) => { content.contact.street = "123 Restricted Avenue"; },
        (content) => { content.images.hero.alt = "Restricted photo description"; },
      ];
      for (const change of changes) {
        const update = structuredClone(state);
        change(update.content);
        update.content.dishes[0].price = 20;
        assert.equal((await fetch(`${endpoint}/content`, submit("PUT", update, cookie, origin))).status, 403);
      }
    }
    if (website) state.content.copy.heroHeading = "Manager's heading";
    state.content.categories[0].name = `${role} category`;
    state.content.dishes[0].name = `${role} dish`;
    assert.equal((await fetch(`${endpoint}/content`, submit("PUT", state, cookie, origin))).status, menu ? 200 : 403);
  }
  const publicContent = await (await fetch(`${origin}/content.js`)).text();
  assert.match(publicContent, /Manager's heading/);
  assert.match(publicContent, /manager dish/);
  assert.doesNotMatch(publicContent, /Restricted heading|Restricted Avenue|Restricted photo description|staff dish/);
});

test("account changes revoke sessions, prevent lockout, and persist", async (t) => {
  const files = await testDirectory(t);
  let origin = await files.start();
  const admin = await signIn(origin);
  const user = await createUser(origin, admin.cookie, "KitchenLead", "manager");
  assert.equal((await fetch(`${origin}/api/admin/users`, submit("POST", {
    username: "KITCHENLEAD", role: "staff", password,
  }, admin.cookie, origin))).status, 409);
  const { users } = await (await fetch(`${origin}/api/admin/users`, { headers: { Cookie: admin.cookie } })).json();
  const owner = users.find((account) => account.role === "admin");
  assert.ok(users.every((account) => !("secret" in account)));
  assert.equal((await fetch(`${origin}/api/admin/users/${owner.id}`, submit("PUT", { ...owner, active: false }, admin.cookie, origin))).status, 409);
  assert.equal((await fetch(`${origin}/api/admin/users/${owner.id}`, submit("PUT", { ...owner, role: "staff" }, admin.cookie, origin))).status, 409);

  const manager = await signIn(origin, "KitchenLead");
  const updateUser = (change) => fetch(`${origin}/api/admin/users/${user.id}`, submit("PUT", change, admin.cookie, origin));
  const downgraded = await updateUser({ ...user, role: "staff" });
  assert.equal(downgraded.status, 200);
  assert.equal((await fetch(`${origin}/api/admin/content`, { headers: { Cookie: manager.cookie } })).status, 401);
  assert.equal((await updateUser({ ...user, active: false })).status, 409);
  const disabled = await updateUser({ ...await downgraded.json(), active: false });
  assert.equal(disabled.status, 200);
  assert.equal((await trySignIn(origin, "kitchenlead", password)).status, 401);

  const newPassword = "local-reset-password";
  assert.equal((await updateUser({ ...await disabled.json(), active: true, password: newPassword })).status, 200);
  assert.equal((await trySignIn(origin, "kitchenlead", password)).status, 401);
  const staff = await signIn(origin, "kitchenlead", newPassword);
  const privatePassword = "local-private-password";
  const changePassword = (currentPassword) => fetch(`${origin}/api/admin/password`, submit("POST", {
    currentPassword, password: privatePassword,
  }, staff.cookie, origin));
  assert.equal((await changePassword("wrong")).status, 400);
  assert.equal((await changePassword(newPassword)).status, 200);
  assert.equal((await fetch(`${origin}/api/admin/content`, { headers: { Cookie: staff.cookie } })).status, 401);

  origin = await files.start();
  assert.equal((await signIn(origin, "kitchenlead", privatePassword)).state.viewer.role, "staff");
  assert.equal((await trySignIn(origin, "kitchenlead", newPassword)).status, 401);
  const accountData = await readFile(join(files.directory, "accounts.json"), "utf8");
  for (const plaintext of [password, newPassword, privatePassword]) assert.ok(!accountData.includes(plaintext));
  assert.equal((await fetch(`${origin}/data/accounts.json`)).status, 404);
});

test("uploads and publishes edits atomically and retains them after restart", async (t) => {
  const files = await testDirectory(t);
  let origin = await files.start();
  const { cookie, state } = await signIn(origin);
  const endpoint = `${origin}/api/admin/images`;
  const headers = { Cookie: cookie, Origin: origin, "Content-Type": "image/webp" };
  assert.equal((await fetch(endpoint, { method: "POST", headers, body: "<svg />" })).status, 415);
  const photo = await readFile(new URL("../assets/burrata.webp", import.meta.url));
  const upload = await fetch(endpoint, { method: "POST", headers, body: photo });
  assert.equal(upload.status, 201);
  const image = await upload.json();
  const served = await fetch(`${origin}${image.src}`);
  assert.equal(served.headers.get("content-type"), "image/webp");
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), photo);

  state.content.copy.menuLabel = "Winter Supper";
  state.content.categories[0].name = "To Share";
  state.content.dishes[0].name = "Winter Burrata";
  state.content.dishes[0].image = { ...image, alt: "Winter burrata" };
  state.content.dishes.push({
    ...state.content.dishes[0], id: "scheduled-dish", name: "Scheduled test dish", publishDate: "2090-12-01",
  });
  const contentUrl = `${origin}/api/admin/content`;
  const publish = () => fetch(contentUrl, submit("PUT", state, cookie, origin));
  assert.deepEqual((await Promise.all([publish(), publish()])).map((response) => response.status).sort(), [200, 409]);

  origin = await files.start();
  const content = await (await fetch(`${origin}/content.js`)).text();
  assert.match(content, /Winter Supper/);
  assert.match(content, /To Share/);
  assert.match(content, /Winter Burrata/);
  assert.ok(content.includes(image.src));
  assert.doesNotMatch(content, /Scheduled test dish/);
  assert.equal((await fetch(`${origin}${image.src}`)).status, 200);
  assert.equal((await fetch(`${origin}/data/content.json`)).status, 404);
});

test("scheduled dishes go live at midnight in New York", async (t) => {
  const { directory } = await testDirectory(t);
  const store = await openContentStore(directory);
  const state = structuredClone(store.snapshot());
  state.content.dishes[0].publishDate = "2026-12-08";
  await store.save(state);
  const isOnMenu = (date) => store.publicContent(new Date(date)).dishes.some((dish) => dish.id === "burrata");
  assert.equal(isOnMenu("2026-12-08T04:59:59Z"), false);
  assert.equal(isOnMenu("2026-12-08T05:00:00Z"), true);
});

test("public pages render published content in HTML and have distinct search metadata", async (t) => {
  const files = await testDirectory(t);
  const store = await openContentStore(files.directory);
  const legacy = structuredClone(store.snapshot().content);
  for (const group of [legacy.copy, legacy.images]) {
    for (const key of Object.keys(group).filter((key) => key.startsWith("about"))) delete group[key];
  }
  legacy.copy.heroHeading = "Original restaurant headline";
  await writeFile(join(files.directory, "content.json"), JSON.stringify(legacy));

  const site = "https://restaurant.example";
  const origin = await files.start(site);
  const { cookie, state } = await signIn(origin);
  assert.equal(state.content.copy.heroHeading, "Original restaurant headline");
  assert.equal(state.content.images.aboutTable.src, "assets/about-table.webp");
  assert.equal(state.content.images.aboutHero.src, "assets/about-hero.webp");
  state.content.copy.aboutIntro = 'Dinner & stories <worth sharing>.';
  state.content.dishes[0].name = "Seasonal <Burrata>";
  state.content.dishes.push({ ...state.content.dishes[0], id: "future", name: "Future dish", publishDate: "2090-12-01" });
  assert.equal((await fetch(`${origin}/api/admin/content`, submit("PUT", state, cookie, origin))).status, 200);

  const home = await (await fetch(`${origin}/`)).text();
  const about = await (await fetch(`${origin}/about`)).text();
  for (const html of [home, about]) {
    assert.match(html, /<meta name="description" content="[^"]+"/);
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
    assert.match(html, /Dinner &amp; stories &lt;worth sharing&gt;\./);
    assert.doesNotMatch(html, /data-offline|<worth sharing>/);
  }
  assert.match(home, /<link rel="canonical" href="https:\/\/restaurant\.example\/">/);
  assert.match(home, /href="\/about">Read our story/);
  assert.match(home, /<img src="assets\/about-table\.webp" data-image="aboutTable"/);
  assert.doesNotMatch(home, /assets\/about-hero\.webp/);
  assert.match(home, /<h4>Seasonal &lt;Burrata&gt;<\/h4>/);
  assert.doesNotMatch(home, /Future dish/);
  assert.match(about, /<title>About Ember &amp; Thyme \| Williamsburg, Brooklyn<\/title>/);
  assert.match(about, /<link rel="canonical" href="https:\/\/restaurant\.example\/about">/);
  assert.match(about, /<meta property="og:image" content="https:\/\/restaurant\.example\/assets\/about-hero\.webp">/);
  assert.match(about, /<img src="assets\/about-hero\.webp" data-image="aboutHero"/);
  assert.doesNotMatch(about, /assets\/about-table\.webp/);
  assert.match(about, /href="\/#menu"/);
  const redirect = await fetch(`${origin}/about.html`, { redirect: "manual" });
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get("location"), "/about");
  const robots = await (await fetch(`${origin}/robots.txt`)).text();
  assert.match(robots, /Sitemap: https:\/\/restaurant\.example\/sitemap\.xml/);
  const sitemap = await (await fetch(`${origin}/sitemap.xml`)).text();
  assert.match(sitemap, /<loc>https:\/\/restaurant\.example\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/restaurant\.example\/about<\/loc>/);
  assert.doesNotMatch(sitemap, /\/admin|about\.html/);
});
