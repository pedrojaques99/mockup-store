import { describe, expect, it } from "vitest";
import { arteEm, instante, MOVIMENTO, quantos, recorte, SAIDA, type Camera, type Formato } from "../movimento";

const cena = { w: 1920, h: 1080 };
describe("mockup em movimento", () => {
  it("o recorte nunca sai da cena nem deforma, em toda câmera e formato", () => {
    for (const camera of ["parada", "chega", "afasta", "passa"] as Camera[]) for (const formato of Object.keys(SAIDA) as Formato[]) for (const lado of [-1, 0, 1]) for (const cx of [0, 0.5, 1]) for (let t = 0; t <= 1; t += 0.1) {
      const r = recorte({ ...MOVIMENTO, camera, formato, lado }, t, cena, [cx, 0.5]), [w, h] = SAIDA[formato];
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9); expect(r.y + r.h).toBeLessThanOrEqual(1 + 1e-9);
      expect((r.w * cena.w) / (r.h * cena.h)).toBeCloseTo(w / h, 5);
    }
  });
  it("a arte começa fora, termina inteira e fica inteira no resto", () => {
    expect(arteEm(MOVIMENTO, 0).entra).toBe(0); expect(arteEm(MOVIMENTO, 0.5).entra).toBe(1); expect(arteEm({ ...MOVIMENTO, arte: "parada" }, 0).entra).toBe(1);
  });
  it("o último quadro fecha o movimento, e correndo ele não repete o primeiro", () => {
    const m = { ...MOVIMENTO, segundos: 3 }, n = quantos(m);
    expect(n).toBe(90); expect(instante(m, 0)).toBe(0); expect(instante(m, n - 1)).toBe(1);
    expect(instante({ ...m, arte: "corre" }, n - 1)).toBeCloseTo(89 / 90, 9);
  });
  it("correndo, dá uma volta inteira", () => { const m = { ...MOVIMENTO, arte: "corre" as const }; expect(arteEm(m, 0).corre).toBe(0); expect(arteEm(m, 1).corre).toBe(1); });
});
