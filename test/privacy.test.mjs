import assert from "node:assert/strict";
import test from "node:test";
import { openContentStore } from "../content-store.mjs";
import { testDirectory } from "../test-support/server.mjs";

test("privacy notice uses published contact details and is linked from collection forms", async (t) => {
  const files = await testDirectory(t);
  const store = await openContentStore(files.directory);
  const update = structuredClone(store.snapshot());
  update.content.contact.street = "12 Example Avenue";
  update.content.contact.email = "privacy+requests@restaurant.example";
  await store.save(update);

  const origin = await files.start("https://restaurant.example");
  const response = await fetch(`${origin}/privacy`);
  assert.equal(response.status, 200);
  const policy = await response.text();
  assert.match(policy, /<title>GDPR &amp; Privacy Policy/);
  assert.match(policy, /rel="canonical" href="https:\/\/restaurant\.example\/privacy"/);
  assert.match(policy, /data-contact="street">12 Example Avenue</);
  assert.match(policy, /href="mailto:privacy%2Brequests@restaurant\.example" data-contact="email">privacy\+requests@restaurant\.example</);
  assert.doesNotMatch(policy, /hello@emberandthyme\.example|data-offline/);

  for (const alias of ["/privacy.html", "/privacy/"]) {
    const redirect = await fetch(`${origin}${alias}`, { redirect: "manual" });
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.get("location"), "/privacy");
  }
  const [home, about, account, sitemap] = await Promise.all(
    ["/", "/about", "/account/", "/sitemap.xml"].map(async (path) => (await fetch(origin + path)).text()),
  );
  assert.match(home, /id="reservation-privacy"[^>]*>[^<]+<a[^>]+href="\/privacy"/);
  assert.match(about, /href="\/privacy">Privacy Policy/);
  assert.match(account, /id="signup-privacy"[^>]*>[^<]+<a[^>]+href="\/privacy"/);
  assert.match(sitemap, /<loc>https:\/\/restaurant\.example\/privacy<\/loc>/);

  assert.doesNotMatch(home, /<iframe\b/);
  assert.match(home, /data-map-src="https:\/\/maps\.google\.com\/maps\?q=12%20Example%20Avenue/);
  assert.match(home, /href="\/privacy#cookies"/);
});
