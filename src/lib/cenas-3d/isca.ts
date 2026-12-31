/** As cenas que gravam vídeo de graça aqui. As outras gravam no Estúdio da BOXY, para quem assina. */
const ISCAS = ["lata-gelo-1", "lanche-caixa-1"];
export const ehIsca = (id: string) => ISCAS.includes(id);
export const urlDoEstudio = (id: string) => `https://www.boxylabs.com.br/estudio/${id}`;
