/**
 * Empacota `data/cenas-3d` para o Release: um .zip por cena, as capas juntas e o índice.
 *   npx tsx scripts/cenas-empacotar.ts <pasta de saída>
 * Suba os .zip primeiro e o `cenas-3d.json` por último: índice novo não pode apontar para pacote que ainda não subiu.
 */
import { createHash } from "crypto";
import { mkdir, readdir, readFile, writeFile } from "fs/promises";
import { join } from "path";
import { zipSync } from "fflate";
import { caminho, listarCenas, RAIZ } from "../src/lib/cenas-3d/acervo";
import { ehIsca } from "../src/lib/cenas-3d/isca";
import { ehArte, type CenaNoCatalogo } from "../src/lib/cenas-3d/tipos";

const FIXO = { level: 0, mtime: new Date("2026-01-01T12:00:00") } as const;

async function main() {
  const saida = process.argv[2];
  if (!saida) throw new Error("Diga a pasta de saída.");
  await mkdir(saida, { recursive: true });
  const indice: CenaNoCatalogo[] = [], capas: Record<string, Uint8Array> = {};
  for (const c of await listarCenas()) {
    const arquivos: Record<string, Uint8Array> = {};
    for (const n of (await readdir(join(RAIZ, c.id))).sort()) if (caminho(c.id, n) && (!n.startsWith("clipe.") || ehIsca(c.id))) arquivos[n] = await readFile(join(RAIZ, c.id, n));
    // mtime fixo: mesmo conteúdo dá o mesmo sha256, e quem já tem a cena não baixa de novo.
    const zip = zipSync(arquivos, FIXO);
    await writeFile(join(saida, `${c.id}.zip`), zip);
    indice.push({ id: c.id, bytes: zip.length, sha256: createHash("sha256").update(zip).digest("hex"), cena: c.cena, titulo: c.titulo, angulo: c.angulo, ordem: c.ordem, grupo: c.grupo, areas: c.areas.filter((a) => ehArte(a) && !a.some).map((a) => a.nome) });
    // No catálogo a cena aparece com a arte de exemplo (`vitrine.jpg`, fora do .zip); baixada, ela chega vazia.
    const vitrine = await readFile(join(RAIZ, c.id, "vitrine.jpg")).catch(() => arquivos["capa.jpg"]);
    if (vitrine) capas[`${c.id}.jpg`] = vitrine;
  }
  await writeFile(join(saida, "capas.zip"), zipSync(capas, FIXO));
  await writeFile(join(saida, "cenas-3d.json"), JSON.stringify(indice, null, 1));
  console.log(`${indice.length} cenas, ${Math.round(indice.reduce((s, c) => s + c.bytes, 0) / 1e6)} MB em ${saida}`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
