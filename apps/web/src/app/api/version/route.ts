import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** La versión publicada: cambia con cada build. En desarrollo no hay. */
export async function GET() {
  const version = await readFile(join(process.cwd(), ".next", "BUILD_ID"), "utf8").then((t) => t.trim(), () => null);
  return NextResponse.json({ version: process.env.NODE_ENV === "production" ? version : null }, { headers: { "Cache-Control": "no-store" } });
}
