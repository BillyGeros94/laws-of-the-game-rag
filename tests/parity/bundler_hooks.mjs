// Node loader hooks that import .json and .bin files the way Cloudflare's bundler does
// (default export: the parsed JSON, or an ArrayBuffer), so engine.js runs unchanged in Node.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export async function load(url, context, next) {
  if (url.startsWith("file:") && url.endsWith(".bin")) {
    const b64 = readFileSync(fileURLToPath(url)).toString("base64");
    return { format: "module", shortCircuit: true,
      source: `const b = Buffer.from("${b64}", "base64"); export default b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);` };
  }
  if (url.startsWith("file:") && url.endsWith(".json") && !context.importAttributes?.type) {
    return { format: "module", shortCircuit: true, source: `export default ${readFileSync(fileURLToPath(url), "utf-8")};` };
  }
  return next(url, context);
}
