"use client";

import { useEffect } from "react";
import { trackPurchase, type PurchaseAnalyticsPayload } from "@/lib/analytics/trackPurchase";

const TRACKED_KEY_PREFIX = "irobox_purchase_tracked_";

/**
 * Sends the `purchase` event from the thank-you page, once per order per browser.
 * Every paid route (checkout, retry, Razorpay payment link) ends on that page, so it
 * is the only place that reports purchases.
 */
export default function ThankYouPurchaseTracker({ purchase }: { purchase: PurchaseAnalyticsPayload }) {
  useEffect(() => {
    const key = `${TRACKED_KEY_PREFIX}${purchase.transaction_id}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      // Storage blocked: still report; analytics tools de-duplicate on transaction_id.
    }
    trackPurchase(purchase);
  }, [purchase]);

  return null;
}
