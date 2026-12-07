import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { openContentStore } from "../content-store.mjs";
import { adminPassword, testDirectory } from "../test-support/server.mjs";

test("published menus group categories and dishes, preserve legacy edits, and protect assigned categories", async (t) => {
  const files = await testDirectory(t);
  const store = await openContentStore(files.directory);
  const legacy = structuredClone(store.snapshot().content);
  delete legacy.additionalMenus;
  for (const category of legacy.categories) delete category.menuId;
  await writeFile(join(files.directory, "content.json"), JSON.stringify(legacy));

  let origin = await files.start();
  let cookie;
  async function admin(path, method, body) {
    return fetch(`${origin}/api/admin/${path}`, {
      method, headers: { "Content-Type": "application/json", Origin: origin, ...(cookie && { Cookie: cookie }) },
      body: JSON.stringify(body),
    });
  }
  async function login(username) {
    const response = await admin("login", "POST", { username, password: adminPassword });
    assert.equal(response.status, 200);
    cookie = response.headers.get("set-cookie").split(";")[0];
    return response.json();
  }

  const homepage = () => fetch(origin).then((response) => response.text());
  assert.doesNotMatch(await homepage(), /aria-label="Restaurant menus"/);
  await login("admin");
  assert.equal((await admin("users", "POST", { username: "supervisor", password: adminPassword, role: "supervisor" })).status, 201);
  const editor = await login("supervisor");
  assert.deepEqual(editor.content.additionalMenus, []);
  assert.ok(editor.content.categories.every(({ menuId }) => menuId === ""));
  editor.content.additionalMenus.push({ id: "brunch", name: "Weekend Brunch", description: "Coffee & pastries <fresh daily>." });
  editor.content.categories.push({ id: "pastries", name: "Pastries", menuId: "brunch" });
  const dish = { ...editor.content.dishes[0], categoryId: "pastries", featured: false, image: { src: "", alt: "" } };
  editor.content.dishes.push(
    { ...dish, id: "croissant", name: "Almond Croissant" },
    { ...dish, id: "future-pastry", name: "Future pastry", publishDate: "2090-01-01" },
  );

  const duplicate = structuredClone(editor);
  duplicate.content.additionalMenus.push({ id: "different-id", name: "weekend brunch" });
  assert.equal((await admin("content", "PUT", duplicate)).status, 400);
  const orphaned = structuredClone(editor);
  orphaned.content.additionalMenus = [];
  assert.equal((await admin("content", "PUT", orphaned)).status, 400);
  const result = await admin("content", "PUT", editor);
  assert.equal(result.status, 200);

  const html = await homepage();
  assert.match(html, /aria-label="Restaurant menus"/);
  const [primary, brunch] = html.split('id="restaurant-menu-extra-brunch"');
  assert.match(primary, /<h5>Burrata &amp; Blistered Tomatoes<\/h5>/);
  assert.doesNotMatch(primary, /Almond Croissant/);
  assert.match(brunch, /Coffee &amp; pastries &lt;fresh daily&gt;\./);
  assert.match(brunch, /<h5>Almond Croissant<\/h5>/);
  assert.doesNotMatch(brunch, /Future pastry|Burrata/);

  const legacyEdit = await result.json();
  delete legacyEdit.content.additionalMenus;
  for (const category of legacyEdit.content.categories) delete category.menuId;
  legacyEdit.content.categories.find(({ id }) => id === "pastries").name = "Baked goods";
  assert.equal((await admin("content", "PUT", legacyEdit)).status, 200);
  origin = await files.start();
  const afterRestart = await homepage();
  assert.match(afterRestart, /id="restaurant-menu-extra-brunch"[\s\S]*Baked goods[\s\S]*Almond Croissant/);

  const current = await login("supervisor");
  current.content.categories.find(({ id }) => id === "pastries").menuId = "";
  current.content.additionalMenus = [];
  assert.equal((await admin("content", "PUT", current)).status, 200);
  const consolidated = await homepage();
  assert.doesNotMatch(consolidated, /aria-label="Restaurant menus"/);
  assert.match(consolidated, /<h4>Almond Croissant<\/h4>/);
});
