/**
 * Câmera 3D filmada uma vez no Blender, com a arte de quem usa.
 *
 * O `clipe.mp4` traz, lado a lado, a cena com a peça preta e a luz que a peça branca soma.
 * Cada quadro tem a sua homografia, então a arte acompanha a câmera:
 *   pixel = preta + soma · arte
 * As duas metades vão numa curva que cabe em 8 bits (`k`), e aqui voltam a ser luz.
 */
import { FIEL_N, SobeQuadro, type Motor } from "./motor";
import type { Cena3D } from "./tipos";

export interface QuadroClipe { h: number[]; /** Desfoque da peça, em pixels. */ coc: number }
/** Um quadro por quadro do vídeo. O vídeo vai e volta, então emenda nele mesmo. */
export interface ClipeInfo { area: string; w: number; h: number; fps: number; k: number; quadros: QuadroClipe[] }

const VERT = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`;
const FRAG = `#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler2D filme, arte; uniform sampler3D lut, fiel; uniform vec2 tam; uniform vec3 curva; uniform float k, coc, compensa, branco, grao; uniform mat3 h; uniform vec4 entra; out vec4 saida;
vec3 srgb(vec3 v){ v=clamp(v,0.,1.); return mix(12.92*v, 1.055*pow(v,vec3(1./2.4))-.055, step(.0031308,v)); }
vec3 cubo(sampler3D t, vec3 v, float n){ return texture(t, v*(n-1.)/n+.5/n).rgb; }
vec3 luz(vec2 q, float lado){ vec3 e=texelFetch(filme, ivec2(int(q.x)+int(tam.x*lado), int(q.y)), 0).rgb; e=pow(e, vec3(2.2)); return k*e/max(1.-e, vec3(1e-4)); }
vec2 uv(vec2 q){ vec3 r=h*vec3(q/tam,1.); return r.xy/r.z; }
float acaso(vec2 v){ vec3 a=fract(vec3(v.xyx)*.1031); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
vec3 le(vec2 q){
  vec2 o=uv(q), gx=clamp(uv(q+vec2(1,0))-o,-.03,.03), gy=clamp(uv(q+vec2(0,1))-o,-.03,.03); float r=coc*.5; vec3 s=vec3(0);
  if(r<.6) s=textureGrad(arte, vec2(o.x,1.-o.y), gx*vec2(1,-1), gy*vec2(1,-1)).rgb;
  else { for(int i=0;i<32;i++){ float t=float(i)+.5, d=r*sqrt(t/32.), an=t*2.39996; vec2 w=o+gx*d*cos(an)+gy*d*sin(an); float g=max(1.,r*.3); s+=textureGrad(arte, vec2(w.x,1.-w.y), gx*g*vec2(1,-1), gy*g*vec2(1,-1)).rgb; } s/=32.; }
  s=mix(entra.rgb, s, smoothstep(-.05,.05, entra.a*1.2-.1-clamp(o.x*.85+(1.-o.y)*.15,0.,1.)));
  return mix(s, cubo(fiel, srgb(s), ${FIEL_N}.)/branco, compensa);
}
void main(){
  vec2 q=vec2(gl_FragCoord.x, tam.y-gl_FragCoord.y);
  vec3 l=luz(q,0.)+luz(q,1.)*le(q), v=clamp((log2(max(l,exp2(curva.y)))-curva.y)/(curva.z-curva.y),0.,1.);
  v=cubo(lut,v,curva.x); float g=acaso(q)+acaso(q+71.3)+acaso(q*1.7+13.1)-1.5;
  v+= grao>0. ? vec3(g*grao*.075*(.35+.65*(1.-abs(2.*dot(v,vec3(.3,.6,.1))-1.)))) : vec3((acaso(q)-.5)/255.);
  saida=vec4(clamp(v,0.,1.),1);
}`;

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

let guardado: { chave: string; filme: Promise<{ info: ClipeInfo; filme: Blob }> } | undefined;
/** Baixa a câmera 3D inteira de uma vez, e guarda a última: a prévia e o MP4 dividem o mesmo filme. */
export function pegaClipe(c: Cena3D) {
  const chave = `${c.id}?v=${c.clipe ?? 0}`;
  if (guardado?.chave === chave) return guardado.filme;
  const filme = (async () => {
    try {
      const [i, f] = await Promise.all(["clipe.json", "clipe.mp4"].map((a) => fetch(`/api/cenas-3d/${c.id}/${a}?v=${c.clipe ?? 0}`)));
      if (!i.ok || !f.ok) throw 0;
      return { info: (await i.json()) as ClipeInfo, filme: await f.blob() };
    } catch {
      // Erro não fica guardado: tentar de novo baixa de novo.
      if (guardado?.chave === chave) guardado = undefined;
      throw new Error("Não consegui baixar a câmera 3D desta cena. Confira a conexão e tente de novo.");
    }
  })();
  guardado = { chave, filme };
  return filme;
}

export class Clipe {
  readonly tela = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private p: WebGLProgram;
  private t: Record<string, WebGLTexture> = {};
  private quadro?: SobeQuadro;
  constructor(readonly info: ClipeInfo, m: Motor) {
    this.tela.width = info.w; this.tela.height = info.h;
    const gl = this.tela.getContext("webgl2", { antialias: false, preserveDrawingBuffer: true, alpha: false });
    if (!gl) throw new Error("Este navegador não tem WebGL2, que a câmera 3D precisa.");
    this.gl = gl; this.p = gl.createProgram()!;
    for (const [tipo, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const o = gl.createShader(tipo)!; gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(this.p, o); }
    gl.linkProgram(this.p);
    if (!gl.getProgramParameter(this.p, gl.LINK_STATUS)) throw new Error("Shader da câmera 3D: " + gl.getProgramInfoLog(this.p));
    gl.useProgram(this.p); gl.bindVertexArray(gl.createVertexArray());
    ["filme", "arte", "lut", "fiel"].forEach((n, i) => { this.t[n] = gl.createTexture()!; gl.uniform1i(this.u(n), i); });
    const { lut, fiel, n, lo, hi, branco } = m.curvas(info.area);
    this.liga("lut", gl.TEXTURE_3D); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, lut); this.filtra(gl.TEXTURE_3D, gl.LINEAR);
    this.liga("fiel", gl.TEXTURE_3D); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, FIEL_N, FIEL_N, FIEL_N, 0, gl.RGBA, gl.FLOAT, fiel); this.filtra(gl.TEXTURE_3D, gl.LINEAR);
    gl.uniform2f(this.u("tam"), info.w, info.h); gl.uniform3f(this.u("curva"), n, lo, hi); gl.uniform1f(this.u("k"), info.k); gl.uniform1f(this.u("branco"), branco);
  }
  private u(n: string) { return this.gl.getUniformLocation(this.p, n); }
  private liga(n: string, tipo: number) { this.gl.activeTexture(this.gl.TEXTURE0 + ["filme", "arte", "lut", "fiel"].indexOf(n)); this.gl.bindTexture(tipo, this.t[n]); }
  private filtra(tipo: number, min: number) {
    const { gl } = this;
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, min === gl.NEAREST ? gl.NEAREST : gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(tipo, p, v);
  }
  get perdido() { return this.gl.isContextLost(); }
  poeArte(img: HTMLCanvasElement, quadro = false) {
    const { gl } = this;
    this.liga("arte", gl.TEXTURE_2D);
    if (quadro) (this.quadro ??= new SobeQuadro(gl)).poe(this.t.arte, 1, img, this.p);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D); this.filtra(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR);
    const an = gl.getExtension("EXT_texture_filter_anisotropic"); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 16);
  }
  desenha(quadro: TexImageSource, i: number, op: { fiel: number; grao: number; entra: number; vazio: number[] }) {
    const { gl } = this, q = this.info.quadros[Math.min(this.info.quadros.length - 1, Math.max(0, i))], [a, b, c, d, e, f, g, h, z] = q.h;
    this.liga("filme", gl.TEXTURE_2D); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, quadro); this.filtra(gl.TEXTURE_2D, gl.NEAREST);
    gl.uniformMatrix3fv(this.u("h"), false, [a, d, g, b, e, h, c, f, z]); gl.uniform1f(this.u("coc"), q.coc); gl.uniform1f(this.u("compensa"), op.fiel); gl.uniform1f(this.u("grao"), op.grao);
    gl.uniform4f(this.u("entra"), lin(op.vazio[0]), lin(op.vazio[1]), lin(op.vazio[2]), op.entra);
    gl.viewport(0, 0, this.info.w, this.info.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  fecha() { this.quadro?.fecha(); Object.values(this.t).forEach((t) => this.gl.deleteTexture(t)); this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}
