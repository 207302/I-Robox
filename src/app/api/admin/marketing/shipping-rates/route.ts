import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminWrite } from "@/lib/admin/rbac";
import { assertSameOrigin } from "@/lib/security/origin";
import { isUuid, readJsonBody } from "@/lib/validation/input";
import { runApiRoute } from "@/lib/api/runApiRoute";
import { revalidateProductCatalog } from "@/lib/cache/revalidate";

type RateRow = {
  id: string;
  name: string;
  shipping_per_unit: number | null;
  free_shipping: boolean;
};

function toRow(r: {
  id: string;
  name: string;
  shipping_per_unit: { toString(): string } | null;
  free_shipping: boolean;
}): RateRow {
  return {
    id: r.id,
    name: r.name,
    shipping_per_unit: r.shipping_per_unit != null ? Number(r.shipping_per_unit) : null,
    free_shipping: r.free_shipping,
  };
}

const rateSelect = { id: true, name: true, shipping_per_unit: true, free_shipping: true } as const;

/** Brand + category shipping rates and "always free shipping" switches. */
export async function GET() {
  return runApiRoute(async () => {
    const auth = await requireAdminWrite();
    if (!auth.ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const [brands, categories] = await Promise.all([
      prisma.brands.findMany({ orderBy: { name: "asc" }, select: rateSelect }),
      prisma.categories.findMany({ orderBy: { name: "asc" }, select: rateSelect }),
    ]);
    return NextResponse.json({ brands: brands.map(toRow), categories: categories.map(toRow) });
  });
}

/** Body: { kind: "brand" | "category", id, shipping_per_unit: number | null, free_shipping: boolean } */
export async function PATCH(req: NextRequest) {
  return runApiRoute(async () => {
    try {
      assertSameOrigin(req);
    } catch {
      return NextResponse.json({ error: "Bad origin" }, { status: 403 });
    }
    const auth = await requireAdminWrite();
    if (!auth.ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const parsed = await readJsonBody(req);
    if (!parsed.ok) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    const body = parsed.body;
    const kind = body.kind === "brand" || body.kind === "category" ? body.kind : null;
    const id = typeof body.id === "string" ? body.id : "";
    if (!kind || !isUuid(id)) return NextResponse.json({ error: "Invalid target" }, { status: 400 });

    let shipping_per_unit: number | null = null;
    if (body.shipping_per_unit !== null && body.shipping_per_unit !== undefined && body.shipping_per_unit !== "") {
      const n = Number(body.shipping_per_unit);
      if (!Number.isFinite(n) || n < 0 || n > 100000) {
        return NextResponse.json({ error: "Shipping rate must be 0 or more" }, { status: 400 });
      }
      // 0 means "not set" so products fall through to the next rule.
      shipping_per_unit = n > 0 ? Math.round(n * 100) / 100 : null;
    }
    const free_shipping = body.free_shipping === true;
    const data = { shipping_per_unit, free_shipping, updated_at: new Date() };

    const row =
      kind === "brand"
        ? await prisma.brands.update({ where: { id }, data, select: rateSelect })
        : await prisma.categories.update({ where: { id }, data, select: rateSelect });

    revalidateProductCatalog();
    return NextResponse.json(toRow(row));
  });
}
