import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { openContentStore } from "../content-store.mjs";
import { adminPassword, testDirectory } from "../test-support/server.mjs";

async function send(origin, path, method, body, cookie) {
  return fetch(origin + path, {
    method,
    headers: { Origin: origin, "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) },
    body: JSON.stringify(body),
  });
}

async function signIn(origin, username) {
  const response = await send(origin, "/api/admin/login", "POST", { username, password: adminPassword });
  assert.equal(response.status, 200);
  return { cookie: response.headers.get("set-cookie").split(";")[0], state: await response.json() };
}

test("admins publish validated return terms while legacy updates preserve the published policy", async (t) => {
  const files = await testDirectory(t);
  const store = await openContentStore(files.directory);
  const legacy = structuredClone(store.snapshot().content);
  delete legacy.returnPolicy;
  await writeFile(join(files.directory, "content.json"), JSON.stringify(legacy));
  let origin = await files.start("https://restaurant.example");
  const endpoint = "/api/admin/content";
  const policyPage = "/return-policy";
  const page = await fetch(origin + policyPage);
  assert.equal(page.status, 200);
  const defaultPolicy = await page.text();
  assert.match(defaultPolicy, /need to change or cancel a reservation/);
  assert.match(defaultPolicy, /rel="canonical" href="https:\/\/restaurant\.example\/return-policy"/);
  for (const path of ["/", "/about", "/account/"]) {
    const html = await (await fetch(origin + path)).text();
    assert.match(html, /href="\/return-policy">Return Policy/);
  }
  const dashboard = await (await fetch(`${origin}/admin/`)).text();
  assert.match(dashboard, /href="#return-policy">Return policy/);
  assert.equal((await send(origin, endpoint, "PUT", {})).status, 401);

  const admin = await signIn(origin, "admin");
  const update = structuredClone(admin.state);
  for (const invalid of [" \n ", "x".repeat(2001), "Text\0with a control character"]) {
    update.content.returnPolicy.refunds = invalid;
    assert.equal((await send(origin, endpoint, "PUT", update, admin.cookie)).status, 400);
  }
  update.content.returnPolicy.refunds = "Contact us for deposits & refunds.\r\n\r\nBring a copy of your <invoice>.";
  const publish = await send(origin, endpoint, "PUT", update, admin.cookie);
  assert.equal(publish.status, 200);
  const published = /Contact us for deposits &amp; refunds\.\n\nBring a copy of your &lt;invoice&gt;\./;
  assert.match(await (await fetch(origin + policyPage)).text(), published);
  assert.equal((await send(origin, endpoint, "PUT", admin.state, admin.cookie)).status, 409);

  const created = await send(origin, "/api/admin/users", "POST", {
    username: "manager", role: "manager", password: adminPassword,
  }, admin.cookie);
  assert.equal(created.status, 201);
  const manager = await signIn(origin, "manager");
  manager.state.content.returnPolicy.refunds = "Replacement terms.";
  assert.equal((await send(origin, endpoint, "PUT", manager.state, manager.cookie)).status, 403);

  delete manager.state.content.returnPolicy;
  manager.state.content.copy.visitHeading = "Come visit";
  assert.equal((await send(origin, endpoint, "PUT", manager.state, manager.cookie)).status, 200);
  assert.match(await (await fetch(origin)).text(), /Come visit/);

  origin = await files.start();
  assert.match(await (await fetch(origin + policyPage)).text(), published);
});
