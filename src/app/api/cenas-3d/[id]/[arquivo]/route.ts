/** Camadas de uma cena 3D. Os `.bin` já estão em gzip no disco: saem como estão e o navegador abre. */
import { NextRequest, NextResponse } from "next/server";
import { createReadStream, existsSync, statSync } from "fs";
import { Readable } from "stream";
import { caminho } from "@/lib/cenas-3d/acervo";
import { capaDoCatalogo } from "@/lib/cenas-3d/catalogo";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; arquivo: string }> }) {
  const { id, arquivo } = await params;
  let p = caminho(id, arquivo);
  if (!p) return NextResponse.json({ error: "Arquivo inválido." }, { status: 400 });
  // Cena ainda não baixada: a capa vem do catálogo.
  if (arquivo === "capa.jpg" && !existsSync(p)) p = (await capaDoCatalogo(id).catch(() => null)) ?? p;
  if (!existsSync(p)) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  const bin = p.endsWith(".bin");
  return new NextResponse(Readable.toWeb(createReadStream(p)) as ReadableStream, {
    headers: {
      "Content-Type": bin ? "application/octet-stream" : p.endsWith(".jpg") ? "image/jpeg" : p.endsWith(".mp4") ? "video/mp4" : "application/json",
      "Content-Length": String(statSync(p).size),
      ...(bin ? { "Content-Encoding": "gzip" } : {}),
      // A URL leva `?v=<mtime>`: cena regravada é URL nova.
      "Cache-Control": p.endsWith(".json") ? "no-store" : "private, max-age=31536000, immutable",
    },
  });
}
