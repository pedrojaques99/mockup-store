import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Estudio } from "@/components/cenas-3d/Estudio";
import { lerCena, listarCenas } from "@/lib/cenas-3d/acervo";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await lerCena((await params).id);
  return { title: c ? `${c.titulo}, ${c.angulo}` : "Cena 3D" };
}

export default async function Page({ params }: Props) {
  const { id } = await params, cenas = await listarCenas(), cena = cenas.find((c) => c.id === id);
  if (!cena) redirect("/cenas-3d"); // ainda não baixada: é lá que se baixa
  return <Estudio key={cena.id} cena={cena} angulos={cenas.filter((c) => c.cena === cena.cena)} />;
}
