/**
 * Compositor das cenas 3D vazias, em WebGL2.
 *
 * A luz soma, então a cena é uma conta linear nas cores das áreas:
 *   pixel = base + Σ dif[área] · (cor − ref[área])
 * A luz que uma peça rebate na outra ainda é filtrada pela cor de quem recebe: o pixel
 * acha a sua peça (a que responde por quase toda a luz dele) e multiplica o rebote por ela.
 * Só depois passa pela curva AgX, tirada do próprio Blender (`lut.bin`). Trocar
 * arte ou cor é refazer a conta: sombra, reflexo, desfoque e luz rebatida acompanham.
 * Medido contra o render de verdade da mesma arte: diferença média de 0,9 em 255.
 */
import { ehArte, type Area, type AreaArte, type Cena3D } from "./tipos";

export interface Ajustes {
  /** Só as cores que a pessoa trocou, em hex. As outras ficam como saíram do Blender. */
  cores: Record<string, string>;
  /** 0 = cor como a câmera veria; 1 = cor compensada para bater com o arquivo. */
  fiel: number;
  /** 0 a 1. */
  grao: number;
}

/** O que se mexe numa área em um instante. Sem isto a arte fica parada e inteira. */
export interface Quadro {
  /** Quanto a arte já correu na peça, em larguras dela. Numa lata, 1 é uma volta. */
  corre: number;
  /** 0 = peça ainda vazia, 1 = arte inteira. */
  entra: number;
  /** Cor da peça enquanto a arte não chegou, em hex. */
  vazio: string;
}

export const FIEL_N = 17;
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

function meiaParaNumero(h: number) {
  const e = (h >> 10) & 31, m = h & 1023, s = h & 0x8000 ? -1 : 1;
  return e === 0 ? s * m * 2 ** -24 : s * (1 + m / 1024) * 2 ** (e - 15);
}

/** Byte alto e byte baixo vêm em planos separados (comprime melhor): volta a RGB16F intercalado. */
function desfazPlanos(b: Uint8Array, n: number) {
  const r = new Uint16Array(n * 3), k = n * 3;
  for (let c = 0; c < 3; c++) for (let i = 0, p = c * n; i < n; i++, p++) r[i * 3 + c] = (b[p] << 8) | b[k + p];
  return r;
}

/** A homografia serve para estimar a vizinhança mesmo em peça levemente curva. Duas peças na mesma área (pilha de livros) não. */
const temVizinho = (a: AreaArte) => !!a.h && (a.erro ?? 1) < 0.15;

const VERT = `#version 300 es
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`;

/** Posição do mapa de UV da área na pilha `mapas`. Área plana usa a homografia e não tem mapa. */
const comMapa = (a: AreaArte) => !a.some && !a.plano;
const camadaUv = (arte: AreaArte[], a: AreaArte) => arte.filter(comMapa).indexOf(a);

function shader(areas: Area[], arte: AreaArte[]) {
  const u: string[] = [], f: string[] = [], c: string[] = [];
  areas.forEach((a, i) => {
    u.push(`uniform vec3 cor_${a.id};`);
    if (!ehArte(a)) { c.push(`soma(texelFetch(luz, ivec3(p, ${i + 1}), 0).rgb, cor_${a.id}, ${a.ref.toFixed(4)});`); return; }
    const k = arte.indexOf(a);
    u.push(`uniform sampler2D arte_${a.id}; uniform sampler3D fiel_${a.id}; uniform float compensa_${a.id}; uniform float corre_${a.id}; uniform vec4 entra_${a.id};`);
    if (a.some) { c.push(`soma(texelFetch(luz, ivec3(p, ${i + 1}), 0).rgb, cor_${a.id}, ${a.ref.toFixed(4)});`); return; }
    if (temVizinho(a)) u.push(`uniform float h_${a.id}[9];`);
    if (a.plano) {
      u.push(`uniform vec3 foco_${a.id};`);
      f.push(`vec2 uv_${a.id}(vec2 q){ q/=tam; float n=h_${a.id}[6]*q.x+h_${a.id}[7]*q.y+1.; return vec2(h_${a.id}[0]*q.x+h_${a.id}[1]*q.y+h_${a.id}[2], h_${a.id}[3]*q.x+h_${a.id}[4]*q.y+h_${a.id}[5])/n; }
float coc_${a.id}(vec2 q){ q/=tam; return abs(dot(foco_${a.id}, vec3(q,1.))); }`);
    } else {
      const c = camadaUv(arte, a);
      f.push(`vec2 uv_${a.id}(vec2 q){ return vec2(texelFetch(mapas, ivec3(clamp(ivec2(q), ivec2(0), ivec2(tam)-1), ${c}), 0).rg)/65535.*1.5-.25; }
float coc_${a.id}(vec2 q){ return float(texelFetch(mapas, ivec3(ivec2(q), ${c}), 0).b)/256.; }`);
    }
    // Derivada pelo vizinho, limitada: na divisa entre duas peças o salto do mapa não é tamanho de pixel.
    f.push(`vec3 le_${a.id}(vec2 q){
  vec2 o=uv_${a.id}(q), gx=clamp(uv_${a.id}(q+vec2(1,0))-o,-.03,.03), gy=clamp(uv_${a.id}(q+vec2(0,1))-o,-.03,.03);
  float r=coc_${a.id}(q)*.5; vec3 s=vec3(0);
  if(r<.6){ s=textureGrad(arte_${a.id}, vec2(o.x-corre_${a.id},1.-o.y), gx*vec2(1,-1), gy*vec2(1,-1)).rgb; }
  else { for(int i=0;i<32;i++){ float t=float(i)+.5, d=r*sqrt(t/32.), an=t*2.39996; vec2 w=o+gx*d*cos(an)+gy*d*sin(an); float g=max(1.,r*.3);
    s+=textureGrad(arte_${a.id}, vec2(w.x-corre_${a.id},1.-w.y), gx*g*vec2(1,-1), gy*g*vec2(1,-1)).rgb; } s/=32.; }
  s=mix(entra_${a.id}.rgb, s, smoothstep(-.05,.05, entra_${a.id}.a*1.2-.1-clamp(o.x*.85+(1.-o.y)*.15,0.,1.)));
  return mix(s*${a.branco.toFixed(4)}, cubo(fiel_${a.id}, srgb(s), ${FIEL_N}.), compensa_${a.id}); }`);
    // Luz que a arte joga em volta: reflexo no tampo, brilho no teclado. Pega o trecho da arte
    // mais perto do pixel, espelhado na borda e cada vez mais borrado com a distância.
    if (temVizinho(a)) f.push(`vec3 perto_${a.id}(vec2 q){
  vec2 t=q/tam; float n=h_${a.id}[6]*t.x+h_${a.id}[7]*t.y+1.; if(n<.05) return cor_${a.id};
  vec2 o=vec2(h_${a.id}[0]*t.x+h_${a.id}[1]*t.y+h_${a.id}[2], h_${a.id}[3]*t.x+h_${a.id}[4]*t.y+h_${a.id}[5])/n, b=clamp(o,0.,1.); float d=length(o-b); b=clamp(2.*b-o,0.,1.);
  vec3 s=mix(entra_${a.id}.rgb, textureLod(arte_${a.id}, vec2(b.x-corre_${a.id},1.-b.y), 7.5+2.*d).rgb, smoothstep(-.05,.05, entra_${a.id}.a*1.2-.1-clamp(b.x*.85+(1.-b.y)*.15,0.,1.)));
  return mix(mix(s*${a.branco.toFixed(4)}, cubo(fiel_${a.id}, srgb(s), ${FIEL_N}.), compensa_${a.id}), cor_${a.id}, smoothstep(.25,1.2,d)); }`);
    const fora = temVizinho(a) ? `perto_${a.id}(q)` : `cor_${a.id}`;
    c.push(`{ float w=clamp(m[${k}]*30.,0.,1.); vec3 k=w<1. ? ${fora} : vec3(0); if(w>0.) k=mix(k, le_${a.id}(q), w); soma(texelFetch(luz, ivec3(p, ${i + 1}), 0).rgb, k, ${a.ref.toFixed(4)}); }`);
  });
  return `#version 300 es
precision highp float; precision highp sampler3D; precision highp sampler2DArray; precision highp usampler2DArray;
uniform sampler2DArray luz; uniform usampler2DArray mapas; uniform sampler2D mascara; uniform sampler3D lut; uniform vec2 tam; uniform vec3 curva; uniform float grao; out vec4 saida;
${u.join("\n")}
vec3 srgb(vec3 v){ v=clamp(v,0.,1.); return mix(12.92*v, 1.055*pow(v,vec3(1./2.4))-.055, step(.0031308,v)); }
vec3 cubo(sampler3D t, vec3 v, float n){ return texture(t, v*(n-1.)/n+.5/n).rgb; }
float acaso(vec2 v){ vec3 a=fract(vec3(v.xyx)*.1031); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
vec3 fundo, total=vec3(0), dono=vec3(0), filtro=vec3(0); float parte=0.;
void soma(vec3 d, vec3 cor, float ref){ vec3 x=d*(cor-ref); float s=dot(d,vec3(1))*ref/max(dot(fundo,vec3(1)),3e-6); total+=x; if(s>parte){ parte=s; dono=x; filtro=(cor-ref)/ref; } }
${f.join("\n")}
void main(){
  ivec2 p=ivec2(int(gl_FragCoord.x), int(tam.y)-1-int(gl_FragCoord.y)); vec2 q=vec2(p)+.5; vec4 m=texelFetch(mascara,p,0);
  fundo=texelFetch(luz,ivec3(p,0),0).rgb;
  ${c.join("\n  ")}
  vec3 l=fundo+total+smoothstep(.6,.9,parte)*filtro*(total-dono);
  vec3 v=clamp((log2(max(l,exp2(curva.y)))-curva.y)/(curva.z-curva.y),0.,1.);
  v=cubo(lut,v,curva.x);
  if(grao>0.){ float g=acaso(q)+acaso(q+71.3)+acaso(q*1.7+13.1)-1.5, y=dot(v,vec3(.3,.6,.1)); v+=g*grao*.075*(.35+.65*(1.-abs(2.*y-1.))); }
  else v+=(acaso(q)-.5)/255.;
  saida=vec4(clamp(v,0.,1.),1);
}`;
}

/**
 * Quadro de vídeo como arte. Subir uma tela direto em SRGB8 volta pela memória (75 ms em 3072);
 * em RGBA8 é cópia dentro da placa, e um passe aqui grava a textura que os shaders leem.
 */
export class SobeQuadro {
  private prog: WebGLProgram; private crua: WebGLTexture; private alvo: WebGLFramebuffer;
  constructor(private gl: WebGL2RenderingContext) {
    this.crua = gl.createTexture()!; this.alvo = gl.createFramebuffer()!; this.prog = gl.createProgram()!;
    for (const [tipo, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; uniform highp sampler2D t; out vec4 o;
void main(){ vec4 c=texelFetch(t, ivec2(gl_FragCoord.xy), 0); o=vec4(mix(c.rgb/12.92, pow((c.rgb+.055)/1.055, vec3(2.4)), step(.04045, c.rgb)), 1); }`]] as const) { const o = gl.createShader(tipo)!; gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(this.prog, o); }
    gl.linkProgram(this.prog);
  }
  /** Grava `img` na textura `t`, que está ligada na unidade `u`, e devolve o programa de quem chamou. */
  poe(t: WebGLTexture, u: number, img: HTMLCanvasElement, volta: WebGLProgram) {
    const { gl } = this;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, img.width, img.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.alvo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.crua); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.useProgram(this.prog); gl.uniform1i(gl.getUniformLocation(this.prog, "t"), u);
    gl.viewport(0, 0, img.width, img.height); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(volta); gl.bindTexture(gl.TEXTURE_2D, t);
  }
  fecha() { this.gl.deleteTexture(this.crua); this.gl.deleteFramebuffer(this.alvo); this.gl.deleteProgram(this.prog); }
}

export class Motor {
  readonly cena: Cena3D;
  readonly tela: HTMLCanvasElement | OffscreenCanvas;
  private gl: WebGL2RenderingContext;
  private prog!: WebGLProgram;
  private tex = new Map<string, WebGLTexture>();
  private un = new Map<string, number>();
  private lutCpu!: Float32Array;
  private mascaraCpu!: Uint8Array;
  private expo: Record<string, number> = {};
  private media: Record<string, number[]> = {};
  private cubos: Record<string, Float32Array> = {};
  /** Áreas sem arte, que mostram o material da peça como o Blender o renderizou. */
  private cruas = new Set<string>();
  private mapas: Record<string, Uint16Array> = {};
  private morto = false;
  private quadro?: SobeQuadro;
  private arte: AreaArte[];

  private constructor(cena: Cena3D, tela: HTMLCanvasElement | OffscreenCanvas) {
    this.cena = cena; this.tela = tela; this.arte = cena.areas.filter(ehArte);
    const gl = tela.getContext("webgl2", { antialias: false, preserveDrawingBuffer: true, alpha: false }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error("Este navegador não tem WebGL2, que a cena 3D precisa.");
    this.gl = gl;
  }

  static async abrir(cena: Cena3D, tela: HTMLCanvasElement | OffscreenCanvas, op: { alto?: boolean; sinal?: AbortSignal; progresso?: (f: number) => void } = {}) {
    const url = (a: string) => `/api/cenas-3d/${cena.id}/${op.alto ? "alto-" : ""}${a}?v=${cena.v ?? 0}`;
    const pega = async (a: string) => {
      const r = await fetch(url(a), { signal: op.sinal });
      if (!r.ok) throw new Error(`Não consegui abrir a camada ${a} desta cena (${r.status}).`);
      const b = new Uint8Array(await r.arrayBuffer());
      // O `next dev` tira o Content-Encoding e o gzip chega fechado: sem isto a cena abre preta.
      return b[0] === 0x1f && b[1] === 0x8b ? new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()) : b;
    };
    if (op.alto) cena = { ...((await (await fetch(url("cena.json"), { signal: op.sinal })).json()) as Cena3D), v: cena.v };
    const m = new Motor(cena, tela);
    try { return await m.carrega(pega, op); }
    // Desistiu ou caiu a rede: devolve o contexto, senão trocar de ângulo depressa gasta os 16.
    catch (e) { m.fecha(); throw e; }
  }

  private async carrega(pega: (a: string) => Promise<Uint8Array>, op: { sinal?: AbortSignal; progresso?: (f: number) => void }) {
    const { cena } = this;
    const nomes = ["base.bin", "lut.bin", "mascara.bin", ...cena.areas.map((a) => `dif-${a.id}.bin`), ...this.arte.filter((a) => !a.some && !a.plano).map((a) => `uv-${a.id}.bin`)];
    let feitos = 0;
    const arq = new Map(await Promise.all(nomes.map(async (n) => { const b = await pega(n); op.progresso?.(++feitos / nomes.length); return [n, b] as const; })));
    op.sinal?.throwIfAborted();
    this.monta(arq);
    return this;
  }

  private monta(arq: Map<string, Uint8Array>) {
    const { gl, cena } = this, { w, h } = cena;
    this.tela.width = w; this.tela.height = h;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const compila = (t: number, s: string) => {
      const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error("Shader da cena: " + gl.getShaderInfoLog(o));
      return o;
    };
    this.prog = gl.createProgram()!;
    gl.attachShader(this.prog, compila(gl.VERTEX_SHADER, VERT)); gl.attachShader(this.prog, compila(gl.FRAGMENT_SHADER, shader(cena.areas, this.arte)));
    gl.linkProgram(this.prog);
    if (!gl.getProgramParameter(this.prog, gl.LINK_STATUS)) throw new Error("Shader da cena: " + gl.getProgramInfoLog(this.prog));
    gl.useProgram(this.prog); gl.bindVertexArray(gl.createVertexArray());

    const base = desfazPlanos(arq.get("base.bin")!, w * h);
    // Base, diferenças e mapas vão empilhados: o navegador só garante 16 texturas por
    // desenho, e uma cena com três rótulos curvos passaria disso.
    const poeLuz = (d: Uint16Array, camada: number) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, camada, w, h, 1, gl.RGB, gl.HALF_FLOAT, d);
    const comUv = this.arte.filter(comMapa);
    this.pilha("luz", gl.RGB16F, cena.areas.length + 1); poeLuz(base, 0);
    if (comUv.length) this.pilha("mapas", gl.RGBA16UI, comUv.length);
    this.mascaraCpu = arq.get("mascara.bin")!;
    this.tex2d("mascara", () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.mascaraCpu));
    const lb = arq.get("lut.bin")!, lut16 = new Uint16Array(lb.buffer, lb.byteOffset, lb.byteLength / 2), n = cena.lut.n;
    this.tex3d("lut", () => gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.HALF_FLOAT, lut16));
    this.lutCpu = new Float32Array(n ** 3 * 3);
    for (let i = 0; i < n ** 3; i++) for (let c = 0; c < 3; c++) this.lutCpu[i * 3 + c] = meiaParaNumero(lut16[i * 4 + c]);
    for (const a of cena.areas) {
      const d = desfazPlanos(arq.get(`dif-${a.id}.bin`)!, w * h), k = ehArte(a) ? this.arte.indexOf(a) : -1;
      this.unidade("luz", gl.TEXTURE_2D_ARRAY); poeLuz(d, cena.areas.indexOf(a) + 1);
      this.expo[a.id] = this.exposicao(d, k);
      if (ehArte(a) && comMapa(a)) {
        const b = arq.get(`uv-${a.id}.bin`)!, uv = new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2);
        this.mapas[a.id] = uv;
        this.unidade("mapas", gl.TEXTURE_2D_ARRAY); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, comUv.indexOf(a), w, h, 1, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, uv);
      }
      if (ehArte(a)) {
        const t = (this.cubos[a.id] = this.cuboFiel(a));
        this.tex3d(`fiel_${a.id}`, () => gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, FIEL_N, FIEL_N, FIEL_N, 0, gl.RGBA, gl.FLOAT, t));
      }
    }
    gl.uniform2f(this.loc("tam"), w, h); gl.uniform3f(this.loc("curva"), n, cena.lut.lo, cena.lut.hi);
    for (const a of this.arte) {
      if (a.some) continue;
      if (a.h && (a.plano || temVizinho(a))) gl.uniform1fv(this.loc(`h_${a.id}`), a.h);
      if (a.plano && a.foco) gl.uniform3fv(this.loc(`foco_${a.id}`), a.foco);
    }
  }

  private loc(n: string) { return this.gl.getUniformLocation(this.prog, n); }

  private unidade(nome: string, tipo: number) {
    const { gl } = this;
    let i = this.un.get(nome);
    if (i === undefined) {
      i = this.un.size; this.un.set(nome, i);
      if (i >= gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)) throw new Error("Esta cena tem áreas demais para a placa de vídeo.");
      this.tex.set(nome, gl.createTexture()!);
      const l = this.loc(nome); if (l) gl.uniform1i(l, i);
    }
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(tipo, this.tex.get(nome)!);
  }

  private tex2d(nome: string, sobe: () => void) {
    const { gl } = this;
    this.unidade(nome, gl.TEXTURE_2D); sobe();
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
  }

  /** Pilha de camadas do tamanho da cena, que ocupa uma textura só. */
  private pilha(nome: string, formato: number, camadas: number) {
    const { gl } = this, T = gl.TEXTURE_2D_ARRAY;
    this.unidade(nome, T); gl.texStorage3D(T, 1, formato, this.cena.w, this.cena.h, camadas);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(T, p, v);
  }

  private tex3d(nome: string, sobe: () => void) {
    const { gl } = this;
    this.unidade(nome, gl.TEXTURE_3D); sobe();
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, p, v);
  }

  /** Quanta luz a área recebe onde está iluminada: referência para compensar a cor. */
  private exposicao(d: Uint16Array, canal: number) {
    const v: number[] = [], passo = Math.max(1, Math.floor(d.length / 3 / 60000));
    for (let i = 0; i < d.length / 3; i += passo) {
      if (canal >= 0 && this.mascaraCpu[i * 4 + canal] < 200) continue;
      v.push(0.2126 * meiaParaNumero(d[i * 3]) + 0.7152 * meiaParaNumero(d[i * 3 + 1]) + 0.0722 * meiaParaNumero(d[i * 3 + 2]));
    }
    if (!v.length) return 1;
    v.sort((a, b) => a - b);
    const topo = v[Math.floor(v.length * 0.995)] * 0.15, bons = v.filter((x) => x >= topo);
    return Math.max(0.02, bons[Math.floor(bons.length * 0.75)] ?? 1);
  }

  /** A curva AgX na CPU, trilinear. */
  private agx(c: number[]): number[] {
    const { n, lo, hi } = this.cena.lut, L = this.lutCpu;
    const s = c.map((v) => Math.min(1, Math.max(0, (Math.log2(Math.max(v, 2 ** lo)) - lo) / (hi - lo))) * (n - 1));
    const i = s.map((v) => Math.min(n - 2, Math.floor(v))), f = s.map((v, k) => v - i[k]), r = [0, 0, 0];
    for (let z = 0; z < 2; z++) for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      const w = (x ? f[0] : 1 - f[0]) * (y ? f[1] : 1 - f[1]) * (z ? f[2] : 1 - f[2]), p = (((i[2] + z) * n + i[1] + y) * n + i[0] + x) * 3;
      for (let k = 0; k < 3; k++) r[k] += w * L[p + k];
    }
    return r;
  }

  /** Que cor pôr na cena para o pixel iluminado sair com o sRGB pedido. Inverte a curva por aproximação. */
  private compensa(rgb: number[], expo: number, branco: number): number[] {
    const teto = Math.max(...this.agx([expo * branco, expo * branco, expo * branco])), alvo = rgb.map((v) => lin(v * teto));
    let c = rgb.map((v) => Math.max(1e-4, lin(v) * branco));
    for (let k = 0; k < 24; k++) { const o = this.agx(c.map((v) => v * expo)).map(lin); c = c.map((v, i) => Math.min(branco * 1.6, Math.max(1e-5, v * ((alvo[i] + 2e-4) / (o[i] + 2e-4)) ** 0.7))); }
    return c;
  }

  private cuboFiel(a: AreaArte) {
    const N = FIEL_N, t = new Float32Array(N ** 3 * 4);
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) t.set([...this.compensa([x / (N - 1), y / (N - 1), z / (N - 1)], this.expo[a.id], a.branco), 1], ((z * N + y) * N + x) * 4);
    return t;
  }

  private leCubo(t: Float32Array, rgb: number[]) {
    const s = rgb.map((v) => Math.min(1, Math.max(0, v)) * (FIEL_N - 1)), i = s.map((v) => Math.min(FIEL_N - 2, Math.floor(v))), f = s.map((v, k) => v - i[k]), r = [0, 0, 0];
    for (let z = 0; z < 2; z++) for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      const w = (x ? f[0] : 1 - f[0]) * (y ? f[1] : 1 - f[1]) * (z ? f[2] : 1 - f[2]), p = (((i[2] + z) * FIEL_N + i[1] + y) * FIEL_N + i[0] + x) * 4;
      for (let k = 0; k < 3; k++) r[k] += w * t[p + k];
    }
    return r;
  }

  private corFinal(a: Area, rgb: number[], fiel: number) {
    // Cor de uma peça que também recebe arte passa pelo MESMO cubo da arte: senão a
    // área vazia apareceria como um retângulo de tom ligeiramente outro sobre a peça.
    const irma = ehArte(a) ? undefined : this.arte.find((x) => x.base === a.id && !x.some);
    const b = ehArte(a) ? a.branco : irma?.branco ?? 0.85, c = irma ? this.leCubo(this.cubos[irma.id], rgb) : this.compensa(rgb, this.expo[a.id], b);
    return rgb.map((v, i) => lin(v) * b * (1 - fiel) + c[i] * fiel);
  }

  /**
   * Cor para pintar o fundo transparente da arte, de modo que ele saia igual à peça em volta.
   * Com a cor original a peça não é compensada, mas a arte é: aqui se desfaz a compensação.
   */
  corDaPeca(a: AreaArte, aj: Pick<Ajustes, "cores" | "fiel">, vazia = false): string | undefined {
    const peca = this.cena.areas.find((x) => x.id === a.base);
    if (!peca || peca.tipo !== "cor") return undefined;
    const hex = aj.cores[peca.id] ?? peca.padrao;
    if (vazia || aj.cores[peca.id] || !aj.fiel || a.some) return hex;
    const alvo = hexRgb(hex).map((v) => lin(v) * a.branco);
    let s = hexRgb(hex);
    for (let k = 0; k < 40; k++) { const o = this.leCubo(this.cubos[a.id], s); s = s.map((v, i) => Math.min(1, v * ((alvo[i] + 1e-4) / (o[i] + 1e-4)) ** 0.35)); }
    // Na sombra a compensação bate no teto, um canal antes do outro, e a peça sairia rosada.
    if (s.some((v) => v >= 1)) return hex;
    return "#" + s.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
  }

  /** A peça está com a cor original? Então a área sem arte dispensa compensação. */
  pecaOriginal(a: AreaArte, aj: Pick<Ajustes, "cores">) {
    return !a.some && !aj.cores[a.base ?? ""] && this.cena.areas.some((x) => x.id === a.base && x.tipo === "cor");
  }

  /** O navegador tomou a placa de volta (celular em segundo plano, memória): daqui em diante só sairia preto. */
  get perdido() { return this.morto || this.gl.isContextLost(); }

  /** Sobe a arte já enquadrada na proporção da área. `crua`: só o material da peça, sem compensar. `quadro`: é um quadro de vídeo. */
  poeArte(id: string, img: HTMLCanvasElement, crua = false, quadro = false) {
    if (this.morto) return;
    this.cruas[crua ? "add" : "delete"](id);
    const { gl } = this, nome = `arte_${id}`;
    this.unidade(nome, gl.TEXTURE_2D);
    if (quadro) (this.quadro ??= new SobeQuadro(gl)).poe(this.tex.get(nome)!, this.un.get(nome)!, img, this.prog);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    const an = gl.getExtension("EXT_texture_filter_anisotropic");
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 16);
    // Cor média: é o que a arte joga de luz rebatida em volta dela.
    const m = document.createElement("canvas"); m.width = m.height = 8;
    const x = m.getContext("2d", { willReadFrequently: true })!; x.imageSmoothingQuality = "high";
    // No vídeo a redução fica na placa e só os 8x8 voltam: ler a folha inteira a cada quadro trava a tela.
    if (quadro) { const p = document.createElement("canvas"); p.width = p.height = 8; const y = p.getContext("2d")!; y.imageSmoothingQuality = "high"; y.drawImage(img, 0, 0, 8, 8); img = p; }
    x.drawImage(img, 0, 0, 8, 8);
    const d = x.getImageData(0, 0, 8, 8).data, s = [0, 0, 0];
    for (let i = 0; i < 64; i++) for (let c = 0; c < 3; c++) s[c] += d[i * 4 + c] / 255 / 64;
    this.media[id] = s;
  }

  desenha(aj: Ajustes, mov?: Record<string, Quadro>) {
    if (this.morto) return;
    const { gl } = this;
    gl.viewport(0, 0, this.cena.w, this.cena.h);
    for (const a of this.cena.areas) {
      const fiel = (ehArte(a) ? !this.cruas.has(a.id) : aj.cores[a.id]) ? aj.fiel : 0;
      const q = ehArte(a) ? mov?.[a.id] : undefined, vazio = q ? hexRgb(q.vazio) : [0, 0, 0], chegou = q?.entra ?? 1;
      const media = ehArte(a) ? (this.media[a.id] ?? [0.9, 0.9, 0.9]).map((v, i) => vazio[i] + (v - vazio[i]) * chegou) : hexRgb(aj.cores[a.id] ?? a.padrao);
      gl.uniform3fv(this.loc(`cor_${a.id}`), this.corFinal(a, media, fiel));
      if (!ehArte(a)) continue;
      gl.uniform1f(this.loc(`compensa_${a.id}`), fiel);
      gl.uniform1f(this.loc(`corre_${a.id}`), q?.corre ?? 0);
      gl.uniform4f(this.loc(`entra_${a.id}`), lin(vazio[0]), lin(vazio[1]), lin(vazio[2]), chegou);
      // Correndo, a arte emenda nela mesma. Parada, a borda não pode puxar cor do outro lado.
      if (this.un.has(`arte_${a.id}`)) { this.unidade(`arte_${a.id}`, gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, q?.corre ? gl.REPEAT : gl.CLAMP_TO_EDGE); }
    }
    gl.uniform1f(this.loc("grao"), aj.grao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** A curva de cor da cena e a compensação da área, para quem compõe fora daqui (a câmera 3D). */
  curvas(id: string) {
    const { n, lo, hi } = this.cena.lut, lut = new Float32Array(n ** 3 * 4);
    for (let i = 0; i < n ** 3; i++) lut.set([this.lutCpu[i * 3], this.lutCpu[i * 3 + 1], this.lutCpu[i * 3 + 2], 1], i * 4);
    return { n, lo, hi, lut, fiel: this.cubos[id], branco: this.arte.find((a) => a.id === id)!.branco };
  }

  /** Meio da área na imagem (0 a 1): é para onde a câmera olha quando o vídeo é em pé. */
  centro(id: string): [number, number] {
    const { w, h } = this.cena, k = this.arte.findIndex((a) => a.id === id); let n = 0, x = 0, y = 0;
    if (k >= 0) for (let j = 0; j < h; j += 8) for (let i = 0; i < w; i += 8) if (this.mascaraCpu[(j * w + i) * 4 + k] > 100) { n++; x += i; y += j; }
    return n ? [x / n / w, y / n / h] : [0.5, 0.5];
  }

  /** Área de arte sob o ponto (0 a 1), ou null. */
  areaEm(x: number, y: number): string | null {
    const { w, h } = this.cena, i = (Math.min(h - 1, Math.floor(y * h)) * w + Math.min(w - 1, Math.floor(x * w))) * 4;
    const k = this.arte.findIndex((_, c) => this.mascaraCpu[i + c] > 100);
    return k < 0 ? null : this.arte[k].id;
  }

  /** Ponto da arte (u, v de 0 a 1, v para cima) sob o ponto da imagem. É o que faz a arte seguir o dedo na perspectiva. */
  uvEm(id: string, x: number, y: number): [number, number] | null {
    const a = this.arte.find((k) => k.id === id);
    if (!a || a.some) return null;
    if (a.plano && a.h) { const h = a.h, n = h[6] * x + h[7] * y + 1; return n < 0.05 ? null : [(h[0] * x + h[1] * y + h[2]) / n, (h[3] * x + h[4] * y + h[5]) / n]; }
    const { w, h } = this.cena, m = this.mapas[id];
    if (!m || x < 0 || y < 0 || x >= 1 || y >= 1) return null;
    const i = (Math.floor(y * h) * w + Math.floor(x * w)) * 4;
    return m[i + 3] ? [(m[i] / 65535) * 1.5 - 0.25, (m[i + 1] / 65535) * 1.5 - 0.25] : null;
  }

  fecha() {
    if (this.morto) return;
    this.morto = true;
    this.tex.forEach((t) => this.gl.deleteTexture(t)); this.tex.clear(); this.quadro?.fecha(); this.gl.deleteProgram(this.prog);
    // Navegador só guarda uns 16 contextos: devolve o desta cena já, sem esperar a coleta.
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
