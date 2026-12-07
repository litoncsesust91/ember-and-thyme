import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const skillDirectory = new URL("../.opencode/skills/generate-invoice/", import.meta.url);
const renderer = fileURLToPath(new URL("render.mjs", skillDirectory));
const run = promisify(execFile);

test("invoice renderer calculates exact totals, escapes billing details, and protects existing invoices", async (t) => {
  const harnessTemp = join(tmpdir(), "opencode");
  const parent = existsSync(harnessTemp) ? harnessTemp : tmpdir();
  const directory = await mkdtemp(join(parent, "ember-invoice-"));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const input = join(directory, "invoice.json");
  const output = join(directory, "invoices", "invoice.html");
  const invoice = JSON.parse(await readFile(new URL("example.json", skillDirectory), "utf8"));
  invoice.customer = "A & B <Events>";
  invoice.items = [
    { description: "Tasting", quantity: 3, unitPrice: "19.99" },
    { description: "Add-on", quantity: 2, unitPrice: "0.10" },
  ];
  invoice.tax = "3.12";
  await writeFile(input, JSON.stringify(invoice));

  const { stdout } = await run(process.execPath, [renderer, input, output]);
  assert.match(stdout, /total \$63\.29 USD/);
  const html = await readFile(output, "utf8");
  assert.match(html, /A &amp; B &lt;Events&gt;/);
  assert.match(html, /<td>\$59\.97<\/td>/);
  assert.match(html, /<dt>Subtotal<\/dt><dd>\$60\.17<\/dd>/);
  assert.match(html, /<dt>Sales tax<\/dt><dd>\$3\.12<\/dd>/);
  assert.match(html, /<dt>Total \(USD\)<\/dt><dd>\$63\.29<\/dd>/);

  await assert.rejects(run(process.execPath, [renderer, input, output]), { stderr: /already exists/ });
  assert.equal(await readFile(output, "utf8"), html);

  invoice.tax = 0;
  await writeFile(input, JSON.stringify(invoice));
  const invalidOutput = join(directory, "invalid.html");
  await assert.rejects(run(process.execPath, [renderer, input, invalidOutput]), { stderr: /Sales tax must be/ });
  assert.equal(existsSync(invalidOutput), false);
});
