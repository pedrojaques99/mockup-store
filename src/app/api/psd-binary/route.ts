import { NextRequest, NextResponse } from "next/server";
import { readFile, stat } from "fs/promises";
import { existsSync } from "fs";

export async function GET(req: NextRequest) {
  const filePath = req.nextUrl.searchParams.get("path");
  // Só PSD: aceitando qualquer arquivo, dava para ler o `.env.local`.
  if (!filePath || filePath.includes("..") || /^[\\/]{2}/.test(filePath) || !/\.ps[db]$/i.test(filePath)) {
    return NextResponse.json({ error: "invalid path" }, { status: 400 });
  }

  if (!existsSync(filePath)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  // ETag barato (tamanho+mtime, sem abrir o arquivo — mesmo sinal que
  // `psd-presence` já usa pra confiar em metadata sem ler o PSD). Com ele, uma
  // recarga de página depois dos 5 min de `max-age` manda `If-None-Match` e
  // recebe 304 — sem retransmitir os 100-200MB de novo. Sem isto, o worker
  // ganhou cache/dedupe/LRU em memória, mas cada reload de página zera esse
  // cache e paga o download inteiro outra vez, mesmo com o arquivo intacto.
  const stats = await stat(filePath);
  const etag = `"${stats.size}-${stats.mtimeMs}"`;
  if (req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, { status: 304, headers: { ETag: etag } });
  }

  const buf = await readFile(filePath);

  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Cache-Control": "private, max-age=300, must-revalidate",
      ETag: etag,
    },
  });
}
