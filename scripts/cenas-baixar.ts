/**
 * Baixa cenas 3D pelo terminal. Na galeria (`/cenas-3d`) dá para escolher uma a uma.
 *
 *   npm run cenas              todas as que faltam ou mudaram
 *   npm run cenas -- livro     só as que começam com "livro"
 */
import { baixaCena, buscaIndice, situacao } from "../src/lib/cenas-3d/catalogo";
import { RAIZ } from "../src/lib/cenas-3d/acervo";
import type { CenaNoCatalogo } from "../src/lib/cenas-3d/tipos";

const mb = (b: number) => `${Math.round(b / 1e6)} MB`;

async function main() {
  const filtro = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const lista = (await buscaIndice()).filter((c) => !filtro.length || filtro.some((f) => c.id.startsWith(f)));
  if (!lista.length) throw new Error(`Nenhuma cena com esse nome: ${filtro.join(", ")}`);
  const faltam: CenaNoCatalogo[] = [];
  for (const c of lista) if ((await situacao(c)) !== "tem") faltam.push(c);
  if (!faltam.length) return console.log(`Tudo em dia: ${lista.length} cenas em ${RAIZ}`);
  console.log(`${faltam.length} cenas para baixar, ${mb(faltam.reduce((s, c) => s + c.bytes, 0))}`);
  for (const [i, c] of faltam.entries()) {
    await baixaCena(c).catch((e) => { throw new Error(`${c.id}: ${e instanceof Error ? e.message : e}`); });
    console.log(`  ${i + 1}/${faltam.length}  ${c.id}  ${mb(c.bytes)}`);
  }
  console.log("Pronto. Abra http://localhost:3000/cenas-3d");
}

main().catch((e) => { console.error(`Não deu para baixar as cenas. ${e instanceof Error ? e.message : e}`); process.exit(1); });
