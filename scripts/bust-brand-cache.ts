/**
 * Invalida o cache local de uma marca do Visant (`brand_guidelines_cache`).
 *
 * O `getBrandGuideline` segura a marca por 1h. Depois de editar a marca no
 * Visant (paleta, logo, tipografia), sem invalidar isso o kit renderiza com a
 * versão velha — ou morre em "marca sem paleta" logo depois de você ter
 * cadastrado a paleta, que é o sintoma mais confuso possível.
 *
 *   npx tsx --env-file=.env.local scripts/bust-brand-cache.ts <brandId>
 */
import { getDb } from "@/lib/db";

const id = process.argv[2];
if (!id) {
  console.error("uso: npx tsx --env-file=.env.local scripts/bust-brand-cache.ts <brandId>");
  process.exit(1);
}

// O pacote compila em CJS: top-level await não passa no esbuild do tsx.
async function main() {
  const db = await getDb();
  const r = await db.collection("brand_guidelines_cache").deleteOne({ id });
  console.log(r.deletedCount ? `✓ cache da marca ${id} invalidado` : `· marca ${id} não estava em cache`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
