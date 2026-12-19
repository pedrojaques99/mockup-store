/** Várias cenas num .zip. Sem compressão: PNG e JPG já vêm comprimidos. */
import { zip } from "fflate";
import { fotografa } from "./aplica";
import type { Cena3D } from "./tipos";

export async function compactaCenas(cenas: Cena3D[], tipo: "png" | "jpg", passo: (i: number) => void): Promise<Blob> {
  const arquivos: Record<string, Uint8Array> = {};
  for (const [i, c] of cenas.entries()) {
    passo(i + 1);
    arquivos[`${c.id}.${tipo}`] = new Uint8Array(await (await fotografa(c, { tipo })).arrayBuffer());
  }
  return new Promise((ok, ruim) => zip(arquivos, { level: 0 }, (e, d) => (e ? ruim(e) : ok(new Blob([d as BlobPart], { type: "application/zip" })))));
}
