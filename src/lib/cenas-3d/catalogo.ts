/**
 * Lado do servidor: o que existe no Release e como trazer para `data/cenas-3d`, uma cena de cada vez.
 * O app chega sem cena nenhuma; a lista e as capas (4 MB) bastam para a pessoa escolher.
 * Usado pela galeria (`/api/cenas-3d/<id>`) e pelo terminal (`npm run cenas`).
 */
import { createHash } from "crypto";
import { existsSync } from "fs";
import { mkdir, readFile, rename, rm, stat, utimes, writeFile } from "fs/promises";
import { join } from "path";
import { unzipSync } from "fflate";
import { caminho, lerCena, RAIZ } from "./acervo";
import type { Cena3D, CenaNoCatalogo } from "./tipos";

const ORIGEM = process.env.CENAS_3D_URL || "https://github.com/pedrojaques99/mockup-store/releases/download/cenas-3d-v1";
// Começa com ponto: nunca é lida como cena.
const PASTA = join(RAIZ, ".catalogo"), INDICE = join(PASTA, "cenas-3d.json");
const UMA_HORA = 3_600_000;

async function pega(arquivo: string, op: { sinal?: AbortSignal; passo?: (bytes: number) => void } = {}) {
  const r = await fetch(`${ORIGEM}/${arquivo}`, { signal: op.sinal, cache: "no-store" });
  if (!r.ok || !r.body) throw new Error(`O servidor respondeu ${r.status} para ${arquivo}.`);
  const partes: Uint8Array[] = [];
  let n = 0;
  for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) { partes.push(p); n += p.length; op.passo?.(n); }
  return Buffer.concat(partes);
}

const le = (t: string) => (JSON.parse(t) as CenaNoCatalogo[]).filter((c) => caminho(c.id, "cena.json"));

/** Lista publicada, sempre da rede. Lista nova invalida as capas guardadas. */
export async function buscaIndice(): Promise<CenaNoCatalogo[]> {
  const t = (await pega("cenas-3d.json", { sinal: AbortSignal.timeout(10_000) })).toString("utf8"), lista = le(t);
  await mkdir(PASTA, { recursive: true });
  if (existsSync(INDICE) && (await readFile(INDICE, "utf8")) === t) await utimes(INDICE, new Date(), new Date());
  else { await rm(join(PASTA, "capas"), { recursive: true, force: true }); await writeFile(INDICE, t); }
  return lista;
}

/** Lista guardada, renovada por trás a cada hora: abrir a galeria não espera a rede, e sem internet ela abre igual. */
export async function indice(): Promise<CenaNoCatalogo[]> {
  if (!existsSync(INDICE)) return buscaIndice();
  if (Date.now() - (await stat(INDICE)).mtimeMs > UMA_HORA) void buscaIndice().catch(() => { /* sem rede: fica a guardada */ });
  try { return le(await readFile(INDICE, "utf8")); } catch { return buscaIndice(); }
}

let capas: Promise<void> | null = null;
/** Capa de uma cena que ainda não foi baixada. As capas vêm todas juntas, uma vez. */
export async function capaDoCatalogo(id: string): Promise<string | null> {
  if (!caminho(id, "capa.jpg")) return null;
  const pasta = join(PASTA, "capas");
  if (!existsSync(pasta)) {
    await (capas ??= (async () => {
      const nova = join(PASTA, ".capas.baixando");
      await rm(nova, { recursive: true, force: true }); await mkdir(nova, { recursive: true });
      for (const [nome, dados] of Object.entries(unzipSync(await pega("capas.zip")))) if (nome.endsWith(".jpg") && caminho(nome.slice(0, -4), "capa.jpg")) await writeFile(join(nova, nome), dados);
      await rename(nova, pasta);
    })().finally(() => { capas = null; }));
  }
  const p = join(pasta, `${id}.jpg`);
  return existsSync(p) ? p : null;
}

/** "falta", "mudou" (há versão nova) ou "tem". Cena sem marca foi exportada do Blender aqui: é do dono, não se mexe. */
export async function situacao(c: Pick<CenaNoCatalogo, "id" | "sha256">): Promise<"falta" | "mudou" | "tem"> {
  if (!existsSync(join(RAIZ, c.id, "cena.json"))) return "falta";
  const marca = join(RAIZ, c.id, "pacote.sha256");
  return !existsSync(marca) || (await readFile(marca, "utf8")).trim() === c.sha256 ? "tem" : "mudou";
}

const emCurso = new Set<string>();
/** Baixa, confere o sha256 e só então troca a pasta: queda no meio não deixa cena pela metade. */
export async function baixaCena(c: CenaNoCatalogo, op: { sinal?: AbortSignal; passo?: (bytes: number) => void } = {}): Promise<Cena3D> {
  if (emCurso.has(c.id)) throw new Error("Esta cena já está baixando em outra janela.");
  emCurso.add(c.id);
  const nova = join(RAIZ, `.${c.id}.baixando`), pasta = join(RAIZ, c.id);
  try {
    const zip = await pega(`${c.id}.zip`, op);
    if (createHash("sha256").update(zip).digest("hex") !== c.sha256) throw new Error("O arquivo chegou diferente do publicado. Tente de novo.");
    await rm(nova, { recursive: true, force: true }); await mkdir(nova, { recursive: true });
    for (const [nome, dados] of Object.entries(unzipSync(zip))) {
      if (!caminho(c.id, nome)) throw new Error(`Arquivo inesperado no pacote (${nome}).`);
      await writeFile(join(nova, nome), dados);
    }
    await writeFile(join(nova, "pacote.sha256"), c.sha256);
    op.sinal?.throwIfAborted();
    await rm(pasta, { recursive: true, force: true }); await rename(nova, pasta);
    const cena = await lerCena(c.id);
    if (!cena) throw new Error("A cena baixou, mas não abriu.");
    return cena;
  } finally {
    emCurso.delete(c.id);
    await rm(nova, { recursive: true, force: true });
  }
}
