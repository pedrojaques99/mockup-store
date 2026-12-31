import { afterEach, describe, expect, it, vi } from "vitest";
import { pegaClipe, type ClipeInfo } from "../clipe";
import type { Motor } from "../motor";
import type { Cena3D } from "../tipos";
import { preparaClipe } from "../video";

const cena = (clipe: number) => ({ id: "livro-1", cena: "livro", v: 1, clipe, areas: [] }) as unknown as Cena3D;
const resposta = () => new Response("{}");
describe("filme da câmera 3D", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("a prévia e o MP4 dividem o mesmo filme, e filme trocado baixa de novo", async () => {
    const pede = vi.fn<(url: string) => Promise<Response>>(async () => resposta()); vi.stubGlobal("fetch", pede);
    expect(await pegaClipe(cena(10))).toBe(await pegaClipe(cena(10)));
    expect(pede).toHaveBeenCalledTimes(2);
    await pegaClipe(cena(11));
    expect(pede).toHaveBeenCalledTimes(4); expect(pede.mock.calls[3][0]).toBe("/api/cenas-3d/livro-1/clipe.mp4?v=11");
  });
  it("queda de rede vira recado em português e não fica guardada", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(pegaClipe(cena(20))).rejects.toThrow("Não consegui baixar a câmera 3D");
    vi.stubGlobal("fetch", vi.fn(async () => resposta()));
    await expect(pegaClipe(cena(20))).resolves.toBeTruthy();
  });
  it("filme de uma área que a cena não tem avisa em vez de quebrar", () => {
    expect(() => preparaClipe({ cena: cena(1) } as Motor, { area: "sumiu", quadros: [] } as unknown as ClipeInfo)).toThrow("não combina");
  });
});
