import { test } from "node:test";
import assert from "node:assert/strict";
import { orderShippingBreakdownFromLines, resolveProductShipping } from "./orderShipping";

test("rate precedence: product > brand > category > default", () => {
  assert.deepEqual(
    resolveProductShipping({ shipping_per_unit: 50, brands: { shipping_per_unit: 70 }, categories: { shipping_per_unit: 80 } }),
    { shippingPerUnit: 50, freeShipping: false }
  );
  assert.equal(resolveProductShipping({ shipping_per_unit: 0, brands: { shipping_per_unit: "70.00" }, categories: { shipping_per_unit: 80 } }).shippingPerUnit, 70);
  assert.equal(resolveProductShipping({ shipping_per_unit: 0, brands: { shipping_per_unit: null }, categories: { shipping_per_unit: 80 } }).shippingPerUnit, 80);
  assert.equal(resolveProductShipping({ shipping_per_unit: 0, brands: null, categories: null }).shippingPerUnit, 0);
});

test("free shipping from product, brand or category", () => {
  assert.equal(resolveProductShipping({ free_shipping: true, shipping_per_unit: 50 }).freeShipping, true);
  assert.equal(resolveProductShipping({ brands: { free_shipping: true } }).freeShipping, true);
  assert.equal(resolveProductShipping({ categories: { free_shipping: true } }).freeShipping, true);
});

test("breakdown: free lines pay nothing, even when excluded; others unchanged", () => {
  const lines = [
    { productId: "a", quantity: 2, shippingPerUnit: 0, lineSubtotal: 500, brandId: "B1", freeShipping: true },
    { productId: "b", quantity: 1, shippingPerUnit: 0, lineSubtotal: 500, brandId: "B2" },
    { productId: "c", quantity: 3, shippingPerUnit: 70, lineSubtotal: 300 },
  ];
  const r = orderShippingBreakdownFromLines({
    subtotalBeforeDiscount: 1300,
    lines,
    freeShippingThresholdInr: 2000,
    freeShippingExcludedBrandIds: ["B1"],
  });
  assert.equal(r.totalInr, 99 + 210);
  assert.equal(r.chargeableUnits, 4);
  const above = orderShippingBreakdownFromLines({
    subtotalBeforeDiscount: 5000,
    lines: lines.map((l) => ({ ...l, lineSubtotal: l.lineSubtotal * 10 })),
    freeShippingThresholdInr: 2000,
    freeShippingExcludedBrandIds: ["B1"],
  });
  assert.equal(above.totalInr, 0);
});
