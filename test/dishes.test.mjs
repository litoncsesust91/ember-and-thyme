import assert from "node:assert/strict";
import { access, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { openContentStore } from "../content-store.mjs";
import { testDirectory } from "../test-support/server.mjs";

test("dish pages include all published menus in order with durable pagination links", async (t) => {
  const files = await testDirectory(t);
  const store = await openContentStore(files.directory);
  const update = structuredClone(store.snapshot());
  const { content } = update;
  content.additionalMenus = [{ id: "brunch", name: "Brunch & Coffee" }];
  content.categories = [
    { id: "dinner-mains", name: "Mains", menuId: "" },
    { id: "brunch-mains", name: "Mains", menuId: "brunch" },
  ];
  content.dishes = Array.from({ length: 27 }, (_, index) => ({
    id: `dish-${index + 1}`, categoryId: index < 14 ? "dinner-mains" : "brunch-mains",
    name: `Test dish ${index + 1}`, price: 50 - index, featured: false,
    description: "Made with <fresh herbs> & honey. Served with crème fraîche.",
    image: index === 0 ? { src: "assets/burrata.webp", alt: "A plated dish" } : { src: "", alt: "" },
    publishDate: index === 26 ? "2090-01-01" : "",
  }));
  await store.save(update);
  const origin = await files.start("https://restaurant.example");
  const get = async (path) => {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    return response.text();
  };
  const [first, second, last] = await Promise.all([get("/dishes"), get("/dishes?page=2"), get("/dishes?page=3")]);
  const renderedNames = (html) => [...html.matchAll(/<h3>Test dish (\d+)<\/h3>/g)].map((match) => Number(match[1]));
  assert.deepEqual(renderedNames(first), Array.from({ length: 12 }, (_, index) => index + 1));
  assert.deepEqual(renderedNames(second), Array.from({ length: 12 }, (_, index) => index + 13));
  assert.deepEqual(renderedNames(last), [25, 26]);
  assert.match(first, /Showing 1–12 of 26 dishes/);
  assert.match(first, /alt="A plated dish" loading="lazy"/);
  assert.match(first, /class="catalog-placeholder" src="\/assets\/ember\.svg" alt=""/);
  assert.match(first, /Made with &lt;fresh herbs&gt; &amp; honey\./);
  assert.match(first, /<span aria-disabled="true">Previous<\/span>/);
  assert.match(first, /href="\/dishes\?page=2" rel="next"/);
  assert.match(second, /Brunch &amp; Coffee · Mains/);
  assert.match(second, /href="\/dishes" rel="prev"/);
  assert.match(second, /aria-current="page" aria-label="Page 2"/);
  assert.match(second, /rel="canonical" href="https:\/\/restaurant\.example\/dishes\?page=2"/);
  assert.match(last, /<span aria-disabled="true">Next<\/span>/);
  assert.match(await get("/"), /href="\/dishes">Browse all dishes/);
  assert.match(await get("/sitemap.xml"), /<loc>https:\/\/restaurant\.example\/dishes<\/loc>/);

  const filtered = await get("/dishes?q=creme&sort=price-asc");
  assert.deepEqual(renderedNames(filtered), Array.from({ length: 12 }, (_, index) => 26 - index));
  assert.match(filtered, /href="\/dishes\?q=creme&amp;sort=price-asc&amp;page=2" rel="next"/);
  assert.match(filtered, /value="price-asc" selected/);
  assert.match(filtered, /type="search"[^>]*value="creme"/);
  const filteredNext = await get("/dishes?q=creme&sort=price-asc&page=2");
  assert.deepEqual(renderedNames(filteredNext), Array.from({ length: 12 }, (_, index) => 14 - index));
  const brunch = await get("/dishes?menu=brunch&category=brunch-mains&sort=name-desc");
  assert.deepEqual(renderedNames(brunch), Array.from({ length: 12 }, (_, index) => 26 - index));
  assert.match(brunch, /<option value="brunch-mains" selected>/);
  assert.match(brunch, /<option value="brunch" selected>/);
  assert.match(await get("/dishes?menu=brunch&category=dinner-mains"), /No dishes match your filters/);

  for (const [path, expectedStatus, expectedLocation] of [
    ["/dishes?page=1", 302, "/dishes"], ["/dishes?page=two", 302, "/dishes"],
    ["/dishes?page=99", 302, "/dishes?page=3"], ["/dishes.html?page=2", 308, "/dishes?page=2"],
  ]) {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, expectedStatus);
    assert.equal(response.headers.get("location"), expectedLocation);
  }
});

test("a dish catalog with no published entries displays an empty state", async (t) => {
  const files = await testDirectory(t);
  const store = await openContentStore(files.directory);
  const update = structuredClone(store.snapshot());
  update.content.dishes = [];
  await store.save(update);
  const origin = await files.start();
  const html = await (await fetch(`${origin}/dishes`)).text();
  assert.match(html, /No dishes are currently listed/);
  assert.doesNotMatch(html, /class="dish-pagination"|class="catalog-card"/);
});

test("default dishes have local photos and older content receives only missing matching photos", async (t) => {
  const files = await testDirectory(t);
  const defaults = (await openContentStore(files.directory)).snapshot().content;
  assert.equal(defaults.dishes.filter(({ featured }) => featured).length, 3);
  for (const { image } of defaults.dishes) {
    assert.ok(image.alt);
    await access(new URL(`../${image.src}`, import.meta.url));
  }

  const legacy = structuredClone(defaults);
  const dish = (content, id) => content.dishes.find((entry) => entry.id === id);
  const empty = { src: "", alt: "" };
  dish(legacy, "olives").image = empty;
  dish(legacy, "carrots").image = empty;
  dish(legacy, "carrots").name = "Chef's carrots";
  const customPhoto = { src: "assets/burrata.webp", alt: "A custom photo" };
  dish(legacy, "potatoes").image = customPhoto;
  await writeFile(join(files.directory, "content.json"), JSON.stringify(legacy));

  const store = await openContentStore(files.directory);
  const update = structuredClone(store.snapshot());
  assert.equal(dish(update.content, "olives").image.src, "assets/olives.webp");
  assert.deepEqual(dish(update.content, "carrots").image, empty);
  assert.deepEqual(dish(update.content, "potatoes").image, customPhoto);
  dish(update.content, "olives").image = empty;
  await store.save(update);
  const reopened = await openContentStore(files.directory);
  assert.deepEqual(dish(reopened.snapshot().content, "olives").image, empty);
});
