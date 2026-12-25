import { cache } from "react";
import { prisma } from "@/lib/prisma";

export const getCategories = cache(async () => {
  try {
    return await prisma.categories.findMany({
      // Rows go to client components: Prisma Decimals cannot be serialized there.
      omit: { shipping_per_unit: true, free_shipping: true },
      orderBy: { updated_at: "desc" },
      take: 200,
    });
  } catch {
    return [];
  }
});

export const getCategoriesForAdmin = cache(async () => {
  try {
    return await prisma.categories.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true },
      take: 200,
    });
  } catch {
    return [];
  }
});

export const getCategoriesForHome = cache(async () => {
  try {
    return await prisma.categories.findMany({
      orderBy: { name: "asc" },
      take: 8,
      select: { id: true, name: true, slug: true },
    });
  } catch {
    return [];
  }
});

export const getBrandsForAdmin = cache(async () => {
  try {
    return await prisma.brands.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true },
    });
  } catch {
    return [];
  }
});

/** Shop sidebar filters — full brand list (like getCategories). */
export const getBrands = getBrandsForAdmin;

export const getAdminProductPickerList = cache(async () => {
  try {
    return await prisma.products.findMany({
      orderBy: { name: "asc" },
      // Was capped at 600, which hid every product after that alphabetically from the
      // highlight/flash-sale pickers. Keep a generous safety cap only.
      take: 10000,
      select: { id: true, name: true, slug: true, base_price: true, discounted_price: true },
    });
  } catch {
    return [];
  }
});
