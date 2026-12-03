import { createHash, sign } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "tailwindcss";

const driveFile = "1gEUwp096MIxShiZDhc9eVUdXmH3Q4-sV";
const tokenUrl = "https://oauth2.googleapis.com/token";
const checksums = JSON.parse(await readFile(new URL("../commercial/snapshot-checksums.json", import.meta.url)));
const snapshotDir = new URL("../menu-snapshot/", import.meta.url);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

async function downloadSnapshot() {
  const account = JSON.parse(process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON);
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: account.client_email, aud: tokenUrl, iat: now, exp: now + 300,
    scope: "https://www.googleapis.com/auth/drive.readonly" };
  const payload = encode({ alg: "RS256", typ: "JWT" }) + "." + encode(claims);
  const assertion = payload + "." + sign("RSA-SHA256", Buffer.from(payload), account.private_key).toString("base64url");
  const auth = await fetch(tokenUrl, { method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!auth.ok) throw new Error("Google reader authentication failed (" + auth.status + ")");
  const { access_token } = await auth.json();
  const data = await fetch("https://www.googleapis.com/drive/v3/files/" + driveFile + "?alt=media",
    { redirect: "error", headers: { Authorization: "Bearer " + access_token }, signal: AbortSignal.timeout(90000) });
  if (!data.ok) throw new Error("Private menu snapshot download failed (" + data.status + ")");
  return JSON.parse(gunzipSync(Buffer.from(await data.arrayBuffer()), { maxOutputLength: 32 * 1024 * 1024 }));
}

async function prepareSnapshot() {
  const entries = Object.entries(checksums);
  const valid = await Promise.all(entries.map(async ([name, expected]) => {
    try { return hash(await readFile(new URL(name, snapshotDir))) === expected; } catch { return false; }
  }));
  if (valid.every(Boolean)) return;
  if (!process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON) {
    if (process.env.VERCEL_ENV === "production") throw new Error("Missing BI reader for the menu snapshot");
    return;
  }
  const pack = await downloadSnapshot();
  await mkdir(snapshotDir, { recursive: true });
  for (const [name, expected] of entries) {
    const bytes = Buffer.from(pack[name], "base64");
    if (hash(bytes) !== expected) throw new Error("Invalid menu snapshot: " + name);
    await writeFile(new URL(name, snapshotDir), bytes);
  }
  console.log("Commercial menu: verified catalogue and 11 monthly snapshots.");
}

export async function prepareMenu() {
  const css = await readFile("commercial/menu.css", "utf8");
  const result = await postcss([tailwind({ content: ["./commercial/**/*.{tsx,ts}"] })])
    .process(css, { from: "commercial/menu.css", map: false });
  await writeFile("commercial/menu.generated.css", result.css);
  await build({ entryPoints: ["commercial/lib/commercial.worker.ts"], bundle: true, minify: true,
    platform: "browser", outfile: "public/commercial-worker.js" });
  await prepareSnapshot();
}
