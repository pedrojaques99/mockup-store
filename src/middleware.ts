/**
 * middleware — lê o cookie de identidade Visant (`vauth_uid`) e injeta
 * `x-tenant: visant_<userId>` em todas as rotas. Engine-pai SSoT já lê esse
 * header em `engine-feedback.logFeedback({tenant})` + `loadProfile(tenant)`.
 *
 * Não força auth (o produto roda sem login) — só anota o tenant quando há
 * sessão Visant. Sem cookie → contribui só pro `_global`.
 */
import { NextRequest, NextResponse } from "next/server";
import { caminhoDeRedeSuspeito, podeChamarApi } from "@/lib/requisicao-local";

const COOKIE_UID = "vauth_uid";

export function middleware(req: NextRequest) {
  // As rotas leem e gravam arquivo desta máquina: só a tela do próprio app chama.
  // Para usar de outro aparelho da rede, MOCKUP_STORE_REDE=1.
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/") && !podeChamarApi(pathname, req.headers)) {
    return NextResponse.json({ error: "Só funciona com o app aberto nesta máquina." }, { status: 403 });
  }

  if (caminhoDeRedeSuspeito(req.nextUrl.searchParams, req.headers)) {
    return NextResponse.json({ error: "Caminho de rede só pela tela do app." }, { status: 403 });
  }

  const raw = req.cookies.get(COOKIE_UID)?.value;
  if (!raw) return NextResponse.next();
  let uid: string | undefined;
  try { uid = (JSON.parse(raw) as { id?: string }).id; } catch { /* */ }
  if (!uid) return NextResponse.next();
  // Injeta o header no request encaminhado pras rotas (handlers leem com req.headers.get).
  const headers = new Headers(req.headers);
  headers.set("x-tenant", `visant_${uid}`);
  return NextResponse.next({ request: { headers } });
}

// Roda em todas as rotas API + páginas (cookie é só lido, custo desprezível).
export const config = {
  matcher: ["/api/:path*", "/calibrate", "/photo-mockup"],
};
