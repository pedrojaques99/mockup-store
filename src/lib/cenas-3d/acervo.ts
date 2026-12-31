/** Lado do servidor: lista e localiza as cenas 3D vazias em `data/cenas-3d`. */
import { readdir, readFile, stat } from "fs/promises";
import { existsSync } from "fs";
import { join } from "path";
import type { Cena3D } from "./tipos";

export const RAIZ = process.env.CENAS_3D || join(process.cwd(), "data", "cenas-3d");
// O nome da cena pode ter hífen (`vinil-aparador-1`); o ângulo é sempre o número do fim.
const ID = /^[a-z0-9_]+(-[a-z0-9_]+)*-\d+$/;
const ARQUIVO = /^(alto-)?(cena\.json|capa\.jpg|clipe\.(json|mp4)|base\.bin|lut\.bin|mascara\.bin|(dif|uv)-[a-z0-9_]+\.bin)$/;

/** Caminho do arquivo, ou null quando o pedido não é de um arquivo do contrato. */
export function caminho(id: string, arquivo: string): string | null {
  if (!ID.test(id) || !ARQUIVO.test(arquivo)) return null;
  return arquivo.startsWith("alto-") ? join(RAIZ, id, "alto", arquivo.slice(5)) : join(RAIZ, id, arquivo);
}

export async function lerCena(id: string): Promise<Cena3D | null> {
  const p = caminho(id, "cena.json");
  if (!p || !existsSync(p)) return null;
  try {
    const c = JSON.parse(await readFile(p, "utf8")) as Cena3D;
    const filme = await Promise.all(["clipe.json", "clipe.mp4"].map((a) => stat(join(RAIZ, id, a)))).then((s) => Math.round(Math.max(...s.map((x) => x.mtimeMs))), () => undefined);
    return { ...c, v: Math.round((await stat(p)).mtimeMs), alto: existsSync(join(RAIZ, id, "alto", "cena.json")), clipe: filme };
  } catch {
    return null; // json pela metade: o Blender está gravando esta cena agora
  }
}

export async function listarCenas(): Promise<Cena3D[]> {
  if (!existsSync(RAIZ)) return [];
  const ids = (await readdir(RAIZ)).filter((d) => ID.test(d));
  const cenas = (await Promise.all(ids.map(lerCena))).filter((c): c is Cena3D => !!c);
  return cenas.sort((a, b) => a.grupo.localeCompare(b.grupo) || a.titulo.localeCompare(b.titulo) || a.ordem - b.ordem);
}
