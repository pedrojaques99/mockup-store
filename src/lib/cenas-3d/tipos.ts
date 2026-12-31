/** Contrato do `cena.json` que o `vazias.py` (Blender) grava em `data/cenas-3d/<id>/`. */
export interface AreaArte {
  id: string; nome: string; tipo: "arte";
  /** Tela acesa (emissão) em vez de superfície iluminada. */
  tela: boolean;
  /** Área de cor que aparece onde a arte é transparente. */
  base: string | null;
  /** Metros. Só a proporção importa para a arte. */
  largura: number; altura: number;
  ref: number; branco: number; cobertura: number;
  /** Não aparece neste ângulo. */
  some?: boolean;
  /** Plana: a homografia `h` basta. Senão há um mapa por pixel em `uv-<id>.bin`. */
  plano?: boolean; erro?: number; h?: number[]; foco?: number[];
}
export interface AreaCor { id: string; nome: string; tipo: "cor"; padrao: string; ref: number }
export type Area = AreaArte | AreaCor;
export interface Cena3D {
  versao: number; id: string; cena: string; titulo: string; angulo: string; ordem: number; grupo: string; credito: string;
  w: number; h: number; lut: { n: number; lo: number; hi: number }; areas: Area[];
  /** Existe a versão em 3840×2160 das camadas. */
  alto?: boolean;
  /** Câmera 3D filmada (`clipe.mp4` e `clipe.json`): a data do filme, que entra na URL dele. Trocar o filme não mexe no `cena.json`. */
  clipe?: number;
  /** mtime do `cena.json`: entra na URL das camadas, que por isso são imutáveis. */
  v?: number;
}
/** Uma linha do índice do Release: o bastante para mostrar a cena antes de baixar. */
export interface CenaNoCatalogo {
  id: string; bytes: number; sha256: string;
  cena: string; titulo: string; angulo: string; ordem: number; grupo: string;
  /** Nomes das áreas de arte que aparecem neste ângulo. */
  areas: string[];
}
export type CenaParaBaixar = CenaNoCatalogo & { mudou: boolean };
export const ehArte = (a: Area): a is AreaArte => a.tipo === "arte";
export const ehCor = (a: Area): a is AreaCor => a.tipo === "cor";
