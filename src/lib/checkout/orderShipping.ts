/** Cart subtotal before discount — free shipping when at or above this (if threshold is enabled). */
export const DEFAULT_FREE_SHIPPING_THRESHOLD_INR = 2000;
/** Per-unit fallback when a product's shipping_per_unit is 0 (admin copy references ₹99). */
export const DEFAULT_FLAT_SHIPPING_PER_UNIT_INR = 99;

export type OrderShippingLine = {
  productId?: string;
  quantity: number;
  /** Already-resolved per-unit rate (see {@link resolveProductShipping}); 0 → default flat rate. */
  shippingPerUnit: number;
  lineSubtotal: number;
  brandId?: string | null;
  categoryId?: string | null;
  /** Product, its brand or its category is marked "always free shipping". */
  freeShipping?: boolean;
};

type DecimalLike = { toString(): string } | number | string | null | undefined;

/** Prisma `select` fragment with everything {@link resolveProductShipping} needs. */
export const PRODUCT_SHIPPING_SELECT = {
  shipping_per_unit: true,
  free_shipping: true,
  brands: { select: { shipping_per_unit: true, free_shipping: true } },
  categories: { select: { shipping_per_unit: true, free_shipping: true } },
} as const;

export type ProductShippingSource = {
  shipping_per_unit?: DecimalLike;
  free_shipping?: boolean | null;
  brands?: { shipping_per_unit?: DecimalLike; free_shipping?: boolean | null } | null;
  categories?: { shipping_per_unit?: DecimalLike; free_shipping?: boolean | null } | null;
};

function positiveRate(value: DecimalLike): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/**
 * Effective shipping for one product.
 * - Free when the product, its brand or its category is marked free shipping.
 * - Rate: product rate (> 0) → brand rate → category rate → 0 (caller falls back to ₹99 default).
 */
export function resolveProductShipping(product: ProductShippingSource | null | undefined): {
  shippingPerUnit: number;
  freeShipping: boolean;
} {
  if (!product) return { shippingPerUnit: 0, freeShipping: false };
  const freeShipping = Boolean(
    product.free_shipping || product.brands?.free_shipping || product.categories?.free_shipping
  );
  const shippingPerUnit =
    positiveRate(product.shipping_per_unit) ??
    positiveRate(product.brands?.shipping_per_unit) ??
    positiveRate(product.categories?.shipping_per_unit) ??
    0;
  return { shippingPerUnit: freeShipping ? 0 : shippingPerUnit, freeShipping };
}

export type OrderShippingContribution = {
  productId?: string;
  quantity: number;
  unitRateInr: number;
  lineShippingInr: number;
  isExcluded: boolean;
};

export type OrderShippingBreakdown = {
  totalInr: number;
  chargeableUnits: number;
  contributions: OrderShippingContribution[];
};

function isExcludedFromFreeShipping(
  line: Pick<OrderShippingLine, "brandId" | "categoryId">,
  excludedBrands: Set<string>,
  excludedCategories: Set<string>
): boolean {
  return Boolean(
    (line.brandId && excludedBrands.has(line.brandId)) ||
      (line.categoryId && excludedCategories.has(line.categoryId))
  );
}

export function orderShippingBreakdownFromLines(args: {
  subtotalBeforeDiscount: number;
  lines: OrderShippingLine[];
  freeShippingThresholdInr?: number | null;
  freeShippingExcludedBrandIds?: string[];
  freeShippingExcludedCategoryIds?: string[];
}): OrderShippingBreakdown {
  const excludedBrands = new Set(args.freeShippingExcludedBrandIds ?? []);
  const excludedCategories = new Set(args.freeShippingExcludedCategoryIds ?? []);
  const threshold = args.freeShippingThresholdInr;

  const eligibleSubtotal = args.lines.reduce((sum, line) => {
    if (isExcludedFromFreeShipping(line, excludedBrands, excludedCategories)) return sum;
    return sum + line.lineSubtotal;
  }, 0);

  const qualifiesForFreeShipping =
    threshold != null && eligibleSubtotal >= threshold;

  const contributions: OrderShippingContribution[] = [];
  let totalInr = 0;
  let chargeableUnits = 0;

  for (const line of args.lines) {
    if (line.quantity <= 0) continue;

    /** Product/brand/category marked "always free shipping" never pays. */
    if (line.freeShipping) continue;
    const isExcluded = isExcludedFromFreeShipping(line, excludedBrands, excludedCategories);
    /** At/above threshold, only excluded brands/categories pay shipping; others are free (incl. explicit per-unit rates). */
    if (qualifiesForFreeShipping && !isExcluded) continue;

    const rate = Math.max(0, Number(line.shippingPerUnit ?? 0));
    const hasExplicitRate = rate > 0;
    const unitRateInr = hasExplicitRate ? rate : DEFAULT_FLAT_SHIPPING_PER_UNIT_INR;
    const lineShippingInr = line.quantity * unitRateInr;
    totalInr += lineShippingInr;
    chargeableUnits += line.quantity;
    contributions.push({
      productId: line.productId,
      quantity: line.quantity,
      unitRateInr,
      lineShippingInr,
      isExcluded,
    });
  }

  return {
    totalInr: Math.round(totalInr * 100) / 100,
    chargeableUnits,
    contributions,
  };
}

export function shippingInrForLine(
  line: Pick<OrderShippingLine, "quantity" | "shippingPerUnit" | "freeShipping">,
  chargeShipping: boolean
): number {
  if (!chargeShipping || line.freeShipping || line.quantity <= 0) return 0;
  const rate = Math.max(0, Number(line.shippingPerUnit ?? 0));
  const unitRate = rate > 0 ? rate : DEFAULT_FLAT_SHIPPING_PER_UNIT_INR;
  return line.quantity * unitRate;
}

/** Whether this line pays shipping (used when callers evaluate charge per line). */
export function shouldChargeShippingForLine(
  line: Pick<OrderShippingLine, "shippingPerUnit" | "brandId" | "categoryId" | "freeShipping">,
  args: {
    qualifiesForFreeShipping: boolean;
    freeShippingExcludedBrandIds?: string[];
    freeShippingExcludedCategoryIds?: string[];
  }
): boolean {
  const isExcluded = isExcludedFromFreeShipping(
    line,
    new Set(args.freeShippingExcludedBrandIds ?? []),
    new Set(args.freeShippingExcludedCategoryIds ?? [])
  );
  if (line.freeShipping) return false;
  if (args.qualifiesForFreeShipping && !isExcluded) return false;
  return true;
}

/**
 * DB/admin value → threshold used at checkout.
 * - null/undefined in DB → default ₹2000
 * - 0 → free shipping disabled
 * - positive → that minimum subtotal
 */
export function resolveFreeShippingThresholdInr(
  stored: number | string | null | undefined
): number | null {
  if (stored === undefined || stored === null) {
    return DEFAULT_FREE_SHIPPING_THRESHOLD_INR;
  }
  const n = Number(stored);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_FREE_SHIPPING_THRESHOLD_INR;
  if (n === 0) return null;
  return Math.round(n * 100) / 100;
}

export function orderShippingInrFromLines(args: {
  /** Pre-discount subtotal (same rule as existing checkout). */
  subtotalBeforeDiscount: number;
  lines: OrderShippingLine[];
  /** When null, free shipping is off. When set, shipping is ₹0 at or above this subtotal. */
  freeShippingThresholdInr?: number | null;
  /** Brand IDs omitted from threshold subtotal; these lines always pay per-unit shipping. */
  freeShippingExcludedBrandIds?: string[];
  /** Category IDs omitted from threshold subtotal; these lines always pay per-unit shipping. */
  freeShippingExcludedCategoryIds?: string[];
}): number {
  return orderShippingBreakdownFromLines(args).totalInr;
}
