import { describe, expect, it } from "vitest";
import { procura, temaDe, TEMAS } from "../busca";

const c = (id: string, titulo: string, grupo: string, areas: string[] = ["Frente"]) => ({ id, titulo, grupo, areas, angulo: "De frente" });
const cenas = [c("cracha-1", "Crachá com cordão", "Evento"), c("garrafa-1", "Garrafa na pedra", "Bebida", ["Rótulo"]), c("lata-1", "Latas no gelo", "Bebida"), c("cartao-1", "Cartões de visita", "Papelaria")];
const ids = (q: string) => procura(cenas, q).map((x) => x.id);

describe("busca das cenas", () => {
  it("ignora acento, caixa e plural", () => { expect(ids("CRACHAS")).toEqual(["cracha-1"]); expect(ids("cartão de visita")).toEqual(["cartao-1"]); });
  it("a palavra digitada vem antes do sinônimo", () => expect(ids("garrafa")[0]).toBe("garrafa-1"));
  it("acha pela área da arte e pelo tema", () => { expect(ids("rotulo")).toEqual(["garrafa-1"]); expect(ids("evento")).toEqual(["cracha-1"]); });
  it("toda palavra precisa bater", () => expect(ids("garrafa praia")).toEqual([]));
  it("'mockup' sozinho mostra tudo", () => expect(ids("mockup")).toHaveLength(4));
  it("nenhum grupo em dois temas, e grupo novo não some", () => { const g = TEMAS.flatMap((t) => t.grupos); expect(new Set(g).size).toBe(g.length); expect(temaDe("Náutica")).toBe("nautica"); });
});
