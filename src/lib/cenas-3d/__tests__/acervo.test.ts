import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { caminho } from "../acervo";

describe("caminho dos arquivos de cena", () => {
  it("aceita só o contrato", () => {
    expect(caminho("livro-1", "dif-capa.bin")).toMatch(/livro-1[\\/]dif-capa\.bin$/);
    expect(caminho("livro-1", "alto-base.bin")).toMatch(/livro-1[\\/]alto[\\/]base\.bin$/);
  });
  it("aceita nome de cena com hífen", () => {
    expect(caminho("vinil-aparador-1", "dif-capa.bin")).toMatch(/vinil-aparador-1[\\/]dif-capa\.bin$/);
    for (const id of ["-livro-1", "livro--1", "livro-", "Livro-1"]) expect(caminho(id, "cena.json")).toBeNull();
  });
  it.each([["..", "cena.json"], ["livro-1", "../cena.json"], ["livro-1", "_prova.png"], ["livro-1/..", "cena.json"], ["livro-1", "dif-../x.bin"]])("recusa %s/%s", (id, a) => {
    expect(caminho(id, a)).toBeNull();
  });
});

describe("câmera 3D da cena", () => {
  const raiz = mkdtempSync(join(tmpdir(), "cenas-")), casa = join(raiz, "livro-1");
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); rmSync(raiz, { recursive: true, force: true }); });
  it("trocar só o filme muda a versão dele, e filme pela metade não aparece", async () => {
    vi.stubEnv("CENAS_3D", raiz); vi.resetModules(); mkdirSync(casa);
    const { lerCena } = await import("../acervo"), grava = (a: string, s: number) => { writeFileSync(join(casa, a), "{}"); utimesSync(join(casa, a), s, s); };
    grava("cena.json", 1000); grava("clipe.json", 2000);
    expect((await lerCena("livro-1"))?.clipe).toBeUndefined();
    grava("clipe.mp4", 3000);
    expect(await lerCena("livro-1")).toMatchObject({ v: 1_000_000, clipe: 3_000_000 });
    grava("clipe.mp4", 4000);
    expect(await lerCena("livro-1")).toMatchObject({ v: 1_000_000, clipe: 4_000_000 });
  });
});
