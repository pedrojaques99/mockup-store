import { createHash } from "crypto";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const zip = zipSync({ "cena.json": strToU8('{"id":"livro-1","areas":[]}') });
const item = { id: "livro-1", bytes: zip.length, sha256: createHash("sha256").update(zip).digest("hex"), cena: "livro", titulo: "Livro", angulo: "Mesa", ordem: 1, grupo: "Editorial", areas: [] };
let raiz: string;

beforeEach(() => { raiz = mkdtempSync(join(tmpdir(), "cenas-")); vi.stubEnv("CENAS_3D", raiz); vi.resetModules(); vi.stubGlobal("fetch", vi.fn(async () => new Response(zip))); });
afterEach(() => { rmSync(raiz, { recursive: true, force: true }); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("baixar uma cena", () => {
  it("instala a cena e passa de falta para tem", async () => {
    const { baixaCena, situacao } = await import("../catalogo");
    expect(await situacao(item)).toBe("falta");
    expect((await baixaCena(item)).id).toBe("livro-1");
    expect(await situacao(item)).toBe("tem");
    expect(await situacao({ ...item, sha256: "outro" })).toBe("mudou");
  });
  it("recusa pacote diferente do publicado e não deixa resto", async () => {
    const { baixaCena } = await import("../catalogo");
    await expect(baixaCena({ ...item, sha256: "outro" })).rejects.toThrow(/diferente/);
    expect(readdirSync(raiz)).toEqual([]);
  });
  it("não troca cena exportada nesta máquina", async () => {
    const { baixaCena, situacao } = await import("../catalogo");
    await baixaCena(item); rmSync(join(raiz, "livro-1", "pacote.sha256"));
    expect(existsSync(join(raiz, "livro-1", "cena.json"))).toBe(true);
    expect(await situacao({ ...item, sha256: "outro" })).toBe("tem");
  });
});
