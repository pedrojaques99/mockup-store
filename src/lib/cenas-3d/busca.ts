/** Achar uma cena: dez e poucos temas no lugar dos 23 grupos do Blender (vários com uma cena só) e busca por palavra. */
import { expandTerm, foldTerm } from "@/lib/search-synonyms";

export interface Achavel { id: string; titulo: string; angulo: string; grupo: string; areas: string[] }

export const TEMAS = [
  { slug: "rua", nome: "Rua e fachada", grupos: ["Rua", "Mídia exterior", "Sinalização"] },
  { slug: "embalagem", nome: "Embalagem", grupos: ["Embalagem", "Alimento"] },
  { slug: "papelaria", nome: "Papelaria e impresso", grupos: ["Papelaria", "Impresso", "Exposição"] },
  { slug: "editorial", nome: "Livro e revista", grupos: ["Editorial"] },
  { slug: "bebida", nome: "Bebida", grupos: ["Bebida", "Cafeteria"] },
  { slug: "comida", nome: "Comida e restaurante", grupos: ["Comida", "Restaurante"] },
  { slug: "cosmetico", nome: "Cosmético", grupos: ["Cosmético"] },
  { slug: "vestuario", nome: "Roupa e acessório", grupos: ["Vestuário"] },
  { slug: "tela", nome: "Tela", grupos: ["Telas", "Digital"] },
  { slug: "musica", nome: "Música", grupos: ["Música"] },
  { slug: "brinde", nome: "Brinde e evento", grupos: ["Brinde", "Evento", "Esporte", "Praia", "Hotelaria"] },
];
const DO_GRUPO = new Map(TEMAS.flatMap((t) => t.grupos.map((g) => [g, t.slug] as const)));
/** Grupo novo, que ainda não está na lista, vira um tema com o próprio nome: cena publicada nunca some do filtro. */
export const temaDe = (grupo: string) => DO_GRUPO.get(grupo) ?? foldTerm(grupo);
export const nomeDoTema = (slug: string, grupo = slug) => TEMAS.find((t) => t.slug === slug)?.nome ?? grupo;

const VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "em", "na", "no", "com", "para", "a", "o", "um", "uma", "mockup", "mockups", "cena", "cenas", "3d", "psd"]);
const palavras = (t: string) => t.split(/[^\p{L}\p{N}]+/u).map(foldTerm).filter((p) => p && !VAZIAS.has(p));
const raiz = (p: string) => (p.length > 3 ? p.replace(/(oes|aes)$/, "ao").replace(/s$/, "") : p);

/** Toda palavra precisa bater. Nome da cena vale mais que o resto, e palavra digitada vale mais que sinônimo. */
export function procura<T extends Achavel>(cenas: T[], consulta: string): T[] {
  const q = palavras(consulta);
  if (!q.length) return cenas;
  const termos = q.map((p) => ({ dito: raiz(p), parente: expandTerm(p).map(raiz).filter((x) => x.length > 2) }));
  const nota = (c: T) => {
    const nome = palavras(c.titulo).map(raiz), resto = palavras([c.angulo, c.grupo, nomeDoTema(temaDe(c.grupo), c.grupo), c.id.replace(/-/g, " "), ...c.areas].join(" ")).map(raiz);
    let soma = 0;
    for (const { dito, parente } of termos) {
      const n = nome.some((x) => x.startsWith(dito)) ? 4 : resto.some((x) => x.startsWith(dito)) ? 3 : parente.some((p) => nome.includes(p) || resto.includes(p)) ? 1 : 0;
      if (!n) return 0;
      soma += n;
    }
    return soma;
  };
  return cenas.map((c, i) => ({ c, i, n: nota(c) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.c);
}
