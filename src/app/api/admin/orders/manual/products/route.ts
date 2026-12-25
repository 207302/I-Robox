import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { PRODUCT_SHIPPING_SELECT, resolveProductShipping } from "@/lib/checkout/orderShipping";
import { requireSuperAdmin } from "@/lib/admin/rbac";
import { cleanText, hasSuspiciousInput } from "@/lib/validation/input";
import { runApiRoute } from "@/lib/api/runApiRoute";
import { adminProductImageSelect, firstProductImageUrl } from "@/lib/admin/productThumbnail";
import {
  getFreeShippingExcludedBrandIds,
  getFreeShippingExcludedCategoryIds,
  getFreeShippingThresholdInr,
} from "@/lib/marketing/freeShipping";

export async function GET(req: NextRequest) {
  return runApiRoute(async () => {
    const auth = await requireSuperAdmin();
    if (!auth.ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const q = cleanText(req.nextUrl.searchParams.get("q") ?? "", 120);
    if (q && hasSuspiciousInput(q)) {
      return NextResponse.json({ error: "Invalid search" }, { status: 400 });
    }

    const where =
      q.length > 0
        ? {
            is_active: true,
            OR: [
              { name: { contains: q, mode: "insensitive" as const } },
              { sku: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : { is_active: true };

    const [products, freeShippingThresholdInr, freeShippingExcludedBrandIds, freeShippingExcludedCategoryIds] =
      await Promise.all([
      prisma.products.findMany({
        where,
        orderBy: { updated_at: "desc" },
        take: 25,
        select: {
          id: true,
          name: true,
          sku: true,
          base_price: true,
          discounted_price: true,
          ...PRODUCT_SHIPPING_SELECT,
          brand_id: true,
          category_id: true,
          product_images: adminProductImageSelect,
          inventory: {
            where: { product_variant_id: null },
            select: { available_quantity: true },
            take: 1,
          },
        },
      }),
      getFreeShippingThresholdInr(),
      getFreeShippingExcludedBrandIds(),
      getFreeShippingExcludedCategoryIds(),
    ]);

    return NextResponse.json({
      freeShippingThresholdInr,
      freeShippingExcludedBrandIds,
      freeShippingExcludedCategoryIds,
      products: products.map((p) => {
        const catalogUnit = Number(p.discounted_price ?? p.base_price);
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          catalogUnit,
          ...resolveProductShipping(p),
          brandId: p.brand_id,
          categoryId: p.category_id,
          available: p.inventory[0]?.available_quantity ?? 0,
          imageUrl: firstProductImageUrl(p),
        };
      }),
    });
  });
}
