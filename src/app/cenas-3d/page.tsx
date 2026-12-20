import type { Metadata } from "next";
import { Galeria } from "@/components/cenas-3d/Galeria";
import { listarCenas } from "@/lib/cenas-3d/acervo";
import { indice, situacao } from "@/lib/cenas-3d/catalogo";
import type { CenaParaBaixar } from "@/lib/cenas-3d/tipos";

export const metadata: Metadata = { title: "Cenas 3D" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const [cenas, catalogo] = await Promise.all([listarCenas(), indice().catch(() => null)]), faltam: CenaParaBaixar[] = [];
  for (const c of catalogo ?? []) { const s = await situacao(c); if (s !== "tem") faltam.push({ ...c, mudou: s === "mudou" }); }
  return <Galeria cenas={cenas} faltam={faltam} semCatalogo={!catalogo} />;
}
