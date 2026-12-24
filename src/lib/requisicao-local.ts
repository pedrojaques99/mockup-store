// Sem import nenhum: o middleware roda no edge e carrega este arquivo.

/**
 * A requisição veio da PRÓPRIA MÁQUINA?
 *
 * A rota de update roda `git merge` e `npm ci` — é execução de código, e só é
 * aceitável porque o app é local. "É local" é premissa, e premissa não checada
 * vira falha; por isso a checagem existe. Só que a primeira versão recusava
 * `x-forwarded-for` PRESENTE, achando que ele indica proxy à frente.
 *
 * ⚠️ **O Next põe `x-forwarded-for` sozinho**, sem proxy nenhum: medido no
 * `next dev`, a rota recebe `x-forwarded-for: ::1`, `x-forwarded-host`,
 * `x-forwarded-port` e `x-forwarded-proto`. Ou seja, a regra recusava SEMPRE, em
 * qualquer máquina — o botão de atualizar nunca funcionou, e o 403 aparecia no
 * console de toda visita à home.
 *
 * A regra certa não é "existe XFF", é "quem está do outro lado é loopback": o
 * PRIMEIRO item da lista é o cliente original, e os seguintes são os proxies que
 * ele atravessou. Proxy de verdade põe ali o IP público de quem chamou.
 *
 * Vive aqui, e não na rota, para ser testável sem subir servidor.
 */
const LOOPBACK = new Set(["::1", "127.0.0.1", "::ffff:127.0.0.1", "0:0:0:0:0:0:0:1"]);

export function requisicaoLocal(headers: Headers): boolean {
  // ⚠️ IPv6 no `Host` vem ENTRE COLCHETES (`[::1]:3000`), e um `split(":")[0]`
  // devolve `"["`. O teste pegou isto; a olho passava por óbvio.
  const bruto = (headers.get("host") ?? "").trim().toLowerCase();
  const host = bruto.startsWith("[") ? bruto.slice(1, bruto.indexOf("]")) : bruto.split(":")[0];
  if (!(host === "localhost" || host === "127.0.0.1" || host === "::1")) return false;

  const xff = headers.get("x-forwarded-for");
  if (!xff) return true;

  const cliente = xff.split(",")[0].trim().toLowerCase().replace(/^\[|\]$/g, "");
  return LOOPBACK.has(cliente);
}

/**
 * Outro site aberto no navegador chamando o app pelas costas. O navegador manda
 * `Origin` em todo POST e em todo fetch entre sites; quando ele não bate com o
 * `Host`, quem pediu não foi a tela do app.
 */
export function origemDeFora(headers: Headers): boolean {
  // GET de `<img>`, `<script>` e link não leva `Origin`; o `Sec-Fetch-Site` vai
  // em todos, e página nenhuma consegue falsificar.
  const site = headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return true;
  const origem = headers.get("origin");
  if (!origem) return false;
  try {
    return new URL(origem).host !== headers.get("host");
  } catch {
    return true; // "null": iframe isolado, arquivo local
  }
}

/**
 * Na rede, só por IP ou nome de máquina (`estudio`, `estudio.local`). Um domínio
 * apontado para o IP daqui faria o navegador tratar o site de fora como o app.
 */
function hostDaRede(headers: Headers): boolean {
  const host = (headers.get("host") ?? "").trim().toLowerCase().replace(/:\d+$/, "");
  return /^\[[0-9a-f:.]+\]$/.test(host) || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || /^[a-z0-9-]+(\.local)?$/.test(host);
}

/**
 * Abrir uma pasta de rede faz o Windows se apresentar ao servidor. Pedido pela tela
 * do app, é a pasta de quem usa; sem a marca do navegador, não dá para saber.
 */
export function caminhoDeRedeSuspeito(params: URLSearchParams, headers: Headers): boolean {
  if (headers.get("sec-fetch-site") === "same-origin") return false;
  return ["path", "dir"].some((k) => params.getAll(k).some((v) => /^\s*[\\/]{2}/.test(v)));
}

/** Volta do login da Visant: é o único GET que chega de outro site por projeto. */
const VOLTA_DO_LOGIN = "/api/auth/visant/callback";

/** Quem pode chamar `/api`. A API de agente fica de fora do Host: ela exige chave. */
export function podeChamarApi(caminho: string, headers: Headers, rede = process.env.MOCKUP_STORE_REDE === "1"): boolean {
  if (caminho.startsWith("/api/agent/")) return true;
  if (caminho !== VOLTA_DO_LOGIN && origemDeFora(headers)) return false;
  return requisicaoLocal(headers) || (rede && hostDaRede(headers));
}
