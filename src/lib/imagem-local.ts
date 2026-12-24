/**
 * `/api/local-image` já reduz e guarda em WebP. Passar pelo otimizador do Next
 * convertia duas vezes, e ele busca a rota por dentro, sem `Host`: o filtro de
 * requisição local (com razão) recusava, e o card ficava sem imagem.
 */
const direto = ({ src, width }: { src: string; width: number }) => `${src}&w=${width}`;

export const daMaquina = (src: string) => (src.startsWith("/api/local-image?") ? { loader: direto } : {});
