import { describe, expect, it } from "vitest";
import { caminhoDeRedeSuspeito, podeChamarApi } from "../requisicao-local";

const h = (o: Record<string, string>) => new Headers(o);

describe("quem pode chamar /api", () => {
  it("a tela do próprio app", () => {
    expect(podeChamarApi("/api/psds", h({ host: "localhost:3000" }), false)).toBe(true);
    expect(podeChamarApi("/api/config", h({ host: "127.0.0.1:4100", origin: "http://127.0.0.1:4100", "x-forwarded-for": "127.0.0.1" }), false)).toBe(true);
  });
  it.each(["https://outro.example", "http://localhost:5173", "null"])("site de fora (%s) não, nem com a rede ligada", (origin) => {
    expect(podeChamarApi("/api/open-file", h({ host: "localhost:3000", origin }), false)).toBe(false);
    expect(podeChamarApi("/api/open-file", h({ host: "localhost:3000", origin }), true)).toBe(false);
  });
  it("imagem ou link de outro site, que não leva Origin", () => {
    const daqui = { host: "localhost:3000", "x-forwarded-for": "127.0.0.1" };
    expect(podeChamarApi("/api/local-image", h({ ...daqui, "sec-fetch-site": "cross-site" }), false)).toBe(false);
    expect(podeChamarApi("/api/local-image", h({ ...daqui, "sec-fetch-site": "same-origin" }), false)).toBe(true);
    expect(podeChamarApi("/api/auth/visant/callback", h({ ...daqui, "sec-fetch-site": "cross-site" }), false)).toBe(true);
  });
  it("domínio de fora apontado para cá não entra nem com a rede ligada", () => {
    expect(podeChamarApi("/api/config", h({ host: "evil.com:3000" }), true)).toBe(false);
    expect(podeChamarApi("/api/config", h({ host: "estudio.local:3000" }), true)).toBe(true);
  });
  it("pasta de rede só pela tela do app", () => {
    const unc = new URLSearchParams({ path: "\\\\servidor\\pasta" });
    expect(caminhoDeRedeSuspeito(unc, h({}))).toBe(true);
    expect(caminhoDeRedeSuspeito(new URLSearchParams({ dir: "//servidor/x" }), h({}))).toBe(true);
    expect(caminhoDeRedeSuspeito(unc, h({ "sec-fetch-site": "same-origin" }))).toBe(false);
    expect(caminhoDeRedeSuspeito(new URLSearchParams({ path: "C:/mockups" }), h({}))).toBe(false);
  });
  it("outro aparelho da rede só com MOCKUP_STORE_REDE=1", () => {
    const daRede = h({ host: "192.168.0.5:3000", "x-forwarded-for": "192.168.0.9" });
    expect(podeChamarApi("/api/config", daRede, false)).toBe(false);
    expect(podeChamarApi("/api/config", daRede, true)).toBe(true);
  });
  it("a API de agente segue por conta da chave dela", () => {
    expect(podeChamarApi("/api/agent/v1/render", h({ host: "render.example" }), false)).toBe(true);
  });
});
