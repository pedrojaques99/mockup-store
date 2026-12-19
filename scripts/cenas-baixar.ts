/**
 * Baixa as cenas 3D vazias para `data/cenas-3d`.
 *
 *   npm run cenas              todas as que faltam ou mudaram
 *   npm run cenas -- livro     só as que começam com "livro"
 *
 * As cenas ficam num Release do GitHub, não no git: são dezenas de MB de camadas
 * de luz cada uma. Cada pacote é conferido por sha256 antes de tocar no disco.
 */
import { createHash } from "crypto";
import { existsSync } from "fs";
import { mkdir, readFile, rename, rm, writeFile } from "fs/promises";
import { join } from "path";
import { unzipSync } from "fflate";
import { caminho, RAIZ } from "../src/lib/cenas-3d/acervo";

const ORIGEM = process.env.CENAS_3D_URL || "https://github.com/pedrojaques99/mockup-store/releases/download/cenas-3d-v1";
interface Item { id: string; bytes: number; sha256: string }
const mb = (b: number) => `${Math.round(b / 1e6)} MB`;

async function pega(arquivo: string) {
  const r = await fetch(`${ORIGEM}/${arquivo}`);
  if (!r.ok) throw new Error(`${arquivo}: o servidor respondeu ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

async function main() {
  const filtro = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const indice = (JSON.parse((await pega("cenas-3d.json")).toString("utf8")) as Item[]).filter((c) => caminho(c.id, "cena.json") && (!filtro.length || filtro.some((f) => c.id.startsWith(f))));
  if (!indice.length) throw new Error(`Nenhuma cena com esse nome: ${filtro.join(", ")}`);
  const faltam: Item[] = [];
  for (const c of indice) {
    const marca = join(RAIZ, c.id, "pacote.sha256"), tem = existsSync(join(RAIZ, c.id, "cena.json"));
    // Cena sem marca foi exportada do Blender nesta máquina: é do dono, não se mexe.
    if (tem && !existsSync(marca)) continue;
    if (!tem || (await readFile(marca, "utf8")).trim() !== c.sha256) faltam.push(c);
  }
  if (!faltam.length) return console.log(`Tudo em dia: ${indice.length} cenas em ${RAIZ}`);
  console.log(`${faltam.length} cenas para baixar, ${mb(faltam.reduce((s, c) => s + c.bytes, 0))}`);
  for (const [i, c] of faltam.entries()) {
    const zip = await pega(`${c.id}.zip`);
    if (createHash("sha256").update(zip).digest("hex") !== c.sha256) throw new Error(`${c.id}: o arquivo chegou diferente do publicado. Rode de novo.`);
    // Monta ao lado e só troca no fim: queda no meio não deixa cena pela metade.
    const nova = join(RAIZ, `.${c.id}.baixando`), pasta = join(RAIZ, c.id);
    await rm(nova, { recursive: true, force: true }); await mkdir(nova, { recursive: true });
    for (const [nome, dados] of Object.entries(unzipSync(zip))) {
      if (!caminho(c.id, nome)) throw new Error(`${c.id}: arquivo inesperado no pacote (${nome})`);
      await writeFile(join(nova, nome), dados);
    }
    await writeFile(join(nova, "pacote.sha256"), c.sha256);
    await rm(pasta, { recursive: true, force: true }); await rename(nova, pasta);
    console.log(`  ${i + 1}/${faltam.length}  ${c.id}  ${mb(c.bytes)}`);
  }
  console.log("Pronto. Abra http://localhost:3000/cenas-3d");
}

main().catch((e) => { console.error(`Não deu para baixar as cenas. ${e instanceof Error ? e.message : e}`); process.exit(1); });
