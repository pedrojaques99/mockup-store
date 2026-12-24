import { describe, expect, it } from "vitest";
import { podeChamarApi } from "../requisicao-local";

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
  it("outro aparelho da rede só com MOCKUP_STORE_REDE=1", () => {
    const daRede = h({ host: "192.168.0.5:3000", "x-forwarded-for": "192.168.0.9" });
    expect(podeChamarApi("/api/config", daRede, false)).toBe(false);
    expect(podeChamarApi("/api/config", daRede, true)).toBe(true);
  });
  it("a API de agente segue por conta da chave dela", () => {
    expect(podeChamarApi("/api/agent/v1/render", h({ host: "render.example" }), false)).toBe(true);
  });
});
