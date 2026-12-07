import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { renderInvoice } from "../../../billing/invoice.mjs";

try {
  const [inputPath, outputPath] = process.argv.slice(2);
  if (!inputPath || !outputPath || !outputPath.toLowerCase().endsWith(".html")) {
    throw new Error("Usage: node render.mjs <invoice.json> <invoice.html>");
  }
  const input = await readFile(inputPath, "utf8");
  const invoice = renderInvoice(JSON.parse(input.replace(/^\uFEFF/, "")));
  await mkdir(dirname(outputPath), { recursive: true, mode: 0o700 });
  await writeFile(outputPath, invoice.html, { flag: "wx", mode: 0o600 });
  console.log(`Invoice saved to ${outputPath} — total ${invoice.total} USD.`);
} catch (error) {
  console.error(error.code === "EEXIST" ? "The output already exists. Choose a new output path." : error.message);
  process.exitCode = 1;
}
