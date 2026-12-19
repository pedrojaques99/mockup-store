import { NextResponse } from "next/server";
import { listarCenas } from "@/lib/cenas-3d/acervo";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ cenas: await listarCenas() }, { headers: { "Cache-Control": "no-store" } });
}
