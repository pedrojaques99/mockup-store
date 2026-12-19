/**
 * Empacota `data/cenas-3d` para o Release: um .zip por cena e o índice com sha256.
 *   npx tsx scripts/cenas-empacotar.ts <pasta de saída>
 *   gh release upload cenas-3d-v1 <pasta de saída>/* --clobber
 */
import { createHash } from "crypto";
import { mkdir, readdir, readFile, writeFile } from "fs/promises";
import { join } from "path";
import { zipSync } from "fflate";
import { caminho, listarCenas, RAIZ } from "../src/lib/cenas-3d/acervo";

async function main() {
  const saida = process.argv[2];
  if (!saida) throw new Error("Diga a pasta de saída.");
  await mkdir(saida, { recursive: true });
  const indice = [];
  for (const c of await listarCenas()) {
    const arquivos: Record<string, Uint8Array> = {};
    for (const n of (await readdir(join(RAIZ, c.id))).sort()) if (caminho(c.id, n)) arquivos[n] = await readFile(join(RAIZ, c.id, n));
    // mtime fixo: mesmo conteúdo dá o mesmo sha256, e quem já tem a cena não baixa de novo.
    const zip = zipSync(arquivos, { level: 0, mtime: new Date("2026-01-01T12:00:00") });
    await writeFile(join(saida, `${c.id}.zip`), zip);
    indice.push({ id: c.id, bytes: zip.length, sha256: createHash("sha256").update(zip).digest("hex") });
  }
  await writeFile(join(saida, "cenas-3d.json"), JSON.stringify(indice, null, 1));
  console.log(`${indice.length} cenas, ${Math.round(indice.reduce((s, c) => s + c.bytes, 0) / 1e6)} MB em ${saida}`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
