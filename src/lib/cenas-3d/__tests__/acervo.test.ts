import { describe, expect, it } from "vitest";
import { caminho } from "../acervo";

describe("caminho dos arquivos de cena", () => {
  it("aceita só o contrato", () => {
    expect(caminho("livro-1", "dif-capa.bin")).toMatch(/livro-1[\\/]dif-capa\.bin$/);
    expect(caminho("livro-1", "alto-base.bin")).toMatch(/livro-1[\\/]alto[\\/]base\.bin$/);
  });
  it.each([["..", "cena.json"], ["livro-1", "../cena.json"], ["livro-1", "_prova.png"], ["livro-1/..", "cena.json"], ["livro-1", "dif-../x.bin"]])("recusa %s/%s", (id, a) => {
    expect(caminho(id, a)).toBeNull();
  });
});
