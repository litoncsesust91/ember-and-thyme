import assert from "node:assert/strict";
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
    name: `Test dish ${index + 1}`, price: 15.25, featured: false,
    description: "Made with <fresh herbs> & honey.",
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
