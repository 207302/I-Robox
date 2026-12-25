"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePublicMarketing } from "@/hooks/usePublicMarketing";
import type { MarketingPopupPayload } from "@/lib/marketing/publicMarketingTypes";
import { prepareQuickLinkContentForHtml } from "@/lib/marketing/prepareQuickLinkContentHtml";
import { isRichTextEmpty } from "@/lib/marketing/richTextEmpty";

const RETURNING_KEY = "irobox_returning_visitor";
const PREFILL_COUPON_KEY = "irobox_prefill_coupon";

function storageKeyForPopup(popupId: string, frequency: string) {
  if (frequency === "ONCE_PER_DEVICE") return `irobox_popup_device_${popupId}`;
  return `irobox_popup_session_${popupId}`;
}

export default function MarketingSiteEffects() {
  const { data, isLoading } = usePublicMarketing();
  const [popup, setPopup] = useState<MarketingPopupPayload | null>(null);
  const [open, setOpen] = useState(false);
  const popupBodyHtml = useMemo(
    () => (popup?.body ? prepareQuickLinkContentForHtml(popup.body) : ""),
    [popup?.body]
  );

  useEffect(() => {
    if (isLoading || !data) return;

    const wasReturning = localStorage.getItem(RETURNING_KEY);
    if (!wasReturning) {
      if (data.firstVisitCouponCode) {
        sessionStorage.setItem(PREFILL_COUPON_KEY, data.firstVisitCouponCode);
      }
      localStorage.setItem(RETURNING_KEY, "1");
    }

    const p = data.popup;
    if (!p) {
      setPopup(null);
      return;
    }

    const key = storageKeyForPopup(p.id, p.frequency);
    const store = p.frequency === "ONCE_PER_DEVICE" ? localStorage : sessionStorage;
    if (p.frequency !== "EVERY_VISIT" && store.getItem(key)) {
      setPopup(null);
      return;
    }

    setPopup(p);
    const delay = Math.max(0, Number(p.delay_ms) || 0);
    const openTimer = window.setTimeout(() => {
      setOpen(true);
      if (p.frequency !== "EVERY_VISIT") store.setItem(key, "1");
    }, delay);

    return () => window.clearTimeout(openTimer);
  }, [data, isLoading]);

  useEffect(() => {
    if (!open || !popup) return;
    const autoCloseMs = Math.max(0, Number(popup.auto_close_ms) || 0);
    if (autoCloseMs <= 0) return;
    const t = window.setTimeout(() => setOpen(false), autoCloseMs);
    return () => window.clearTimeout(t);
  }, [open, popup]);

  if (!open || !popup) return null;

  const hasTitle = Boolean(popup.title?.trim());
  const hasBody = !isRichTextEmpty(popupBodyHtml);
  const hasCoupon = Boolean(popup.suggested_coupon_code);
  const imageUrl = popup.image_url;
  const imageUnoptimized = Boolean(
    imageUrl && (imageUrl.startsWith("http://") || imageUrl.startsWith("https://"))
  );
  const imageAlt = hasTitle ? `${popup.title} — i-robox` : "i-robox promotion";
  const close = () => setOpen(false);

  // Image-only popup: no title/body/coupon → the whole popup is the image.
  if (imageUrl && !hasTitle && !hasBody && !hasCoupon) {
    const img = (
      <Image
        src={imageUrl}
        alt={imageAlt}
        width={1200}
        height={1200}
        className="block h-auto max-h-[88vh] w-full object-contain"
        sizes="(max-width: 768px) 100vw, 720px"
        loading="eager"
        unoptimized={imageUnoptimized}
      />
    );
    return (
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center bg-dark/60 p-4"
        onClick={close}
      >
        <div
          className="relative w-full max-w-[720px] overflow-hidden rounded-2xl shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-label={imageAlt}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="absolute right-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-dark/60 text-base text-white hover:bg-dark/80"
            onClick={close}
            aria-label="Close"
          >
            ✕
          </button>
          {popup.cta_url ? (
            <Link href={popup.cta_url} onClick={close} aria-label={popup.cta_label || "Open offer"}>
              {img}
            </Link>
          ) : (
            img
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-dark/50 p-4"
      onClick={close}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-gray-3 bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby={hasTitle ? "marketing-popup-title" : undefined}
        aria-label={hasTitle ? undefined : imageAlt}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="absolute right-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-dark/60 text-base text-white hover:bg-dark/80"
          onClick={close}
          aria-label="Close"
        >
          ✕
        </button>
        {imageUrl ? (
          <div className="w-full bg-gray-1">
            <Image
              src={imageUrl}
              alt={imageAlt}
              width={1200}
              height={1200}
              className="block h-auto max-h-[65vh] w-full object-contain"
              sizes="(max-width: 768px) 100vw, 672px"
              loading="eager"
              unoptimized={imageUnoptimized}
            />
          </div>
        ) : null}
        <div className="p-6">
          {hasTitle ? (
            <h2 id="marketing-popup-title" className="pr-8 text-lg font-semibold text-dark">
              {popup.title}
            </h2>
          ) : null}
          {hasBody ? (
            <div
              className="prose prose-sm prose-neutral mt-2 max-w-none text-meta-3 prose-p:my-1.5 prose-headings:text-dark prose-a:text-blue"
              dangerouslySetInnerHTML={{ __html: popupBodyHtml }}
            />
          ) : null}
          {hasCoupon ? (
            <p className="mt-3 text-sm font-medium text-dark">
              Code: <span className="text-blue">{popup.suggested_coupon_code}</span>
            </p>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-3">
            {popup.cta_url && popup.cta_label ? (
              <Link
                href={popup.cta_url}
                className="inline-flex rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-dark"
                onClick={close}
              >
                {popup.cta_label}
              </Link>
            ) : null}
            <button
              type="button"
              className="inline-flex rounded-lg border border-gray-3 px-4 py-2 text-sm font-medium text-dark hover:bg-gray-1"
              onClick={close}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
