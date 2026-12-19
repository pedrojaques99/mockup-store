/** Camadas de uma cena 3D. Os `.bin` já estão em gzip no disco: saem como estão e o navegador abre. */
import { NextRequest, NextResponse } from "next/server";
import { createReadStream, existsSync, statSync } from "fs";
import { Readable } from "stream";
import { caminho } from "@/lib/cenas-3d/acervo";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; arquivo: string }> }) {
  const { id, arquivo } = await params;
  const p = caminho(id, arquivo);
  if (!p) return NextResponse.json({ error: "Arquivo inválido." }, { status: 400 });
  if (!existsSync(p)) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  const bin = p.endsWith(".bin");
  return new NextResponse(Readable.toWeb(createReadStream(p)) as ReadableStream, {
    headers: {
      "Content-Type": bin ? "application/octet-stream" : p.endsWith(".jpg") ? "image/jpeg" : "application/json",
      "Content-Length": String(statSync(p).size),
      ...(bin ? { "Content-Encoding": "gzip" } : {}),
      // A URL leva `?v=<mtime>`: cena regravada é URL nova.
      "Cache-Control": p.endsWith(".json") ? "no-store" : "private, max-age=31536000, immutable",
    },
  });
}
