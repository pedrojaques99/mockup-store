import type { Metadata } from "next";
import { Galeria } from "@/components/cenas-3d/Galeria";
import { listarCenas } from "@/lib/cenas-3d/acervo";

export const metadata: Metadata = { title: "Cenas 3D" };
export const dynamic = "force-dynamic";

export default async function Page() {
  return <Galeria cenas={await listarCenas()} />;
}
