import { readFile } from "node:fs/promises";
import path from "node:path";
import checksums from "@/commercial/snapshot-checksums.json";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  if (!Object.hasOwn(checksums, asset)) return new Response(null, { status: 404 });
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  try {
    const bytes = await readFile(path.join(process.cwd(), "menu-snapshot", asset));
    return new Response(new Uint8Array(bytes), { headers: {
      ...headers, "Content-Type": asset === "manifest.json" ? "application/json" : "application/gzip"
    } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
