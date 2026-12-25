"use client";

import Image from "next/image";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { AdminBulkDeleteBar } from "@/components/admin/AdminBulkDeleteBar";
import QuickLinkHtmlEditor from "@/components/admin/QuickLinkHtmlEditor";
import FlashSalesAdminPanel from "@/app/admin/(panel)/marketing/FlashSalesAdminPanel";
import { fetchAdminWithRetry } from "@/lib/admin/fetchWithRetry";
import { useBulkSelection } from "@/components/admin/useBulkSelection";
import type { MarketingBulkEntity } from "@/lib/admin/marketingBulkDelete";
import { cloudinaryCardUrl } from "@/lib/images/cloudinaryDeliver";
import {
  abandonedCartIdleHoursFromMinutes,
  DEFAULT_ABANDONED_CART_IDLE_HOURS,
  MAX_ABANDONED_CART_IDLE_HOURS,
  MIN_ABANDONED_CART_IDLE_HOURS,
} from "@/lib/marketing/abandonedCart";
import {
  DEFAULT_REVIEW_REQUEST_DELAY_HOURS,
  MAX_REVIEW_REQUEST_DELAY_HOURS,
  MIN_REVIEW_REQUEST_DELAY_HOURS,
} from "@/lib/marketing/reviewRequestSettings";
import { heroCarouselIntervalSecondsFromMs } from "@/lib/marketing/heroCarousel";
import { isRichTextEmpty } from "@/lib/marketing/richTextEmpty";
import ShopPopupSignupsPanel from "@/components/admin/ShopPopupSignupsPanel";
import ShippingRatesPanel from "@/components/admin/ShippingRatesPanel";
import AdminImageUrlField from "@/components/admin/AdminImageUrlField";
import PickFromCloudinaryButton from "@/components/admin/PickFromCloudinaryButton";
import type { MarketingTab } from "@/lib/admin/marketingTab";
import { useMarketingAdminDeferred } from "./MarketingAdminContext";

type MarketingTabState = MarketingTab;

type HeroSlideRow = {
  id: string;
  image_url: string;
  mobile_image_url?: string | null;
  title: string | null;
  link_url: string | null;
  sort_order: number;
  is_active: boolean;
  created_at?: string;
};

type PopupRow = {
  id: string;
  title: string;
  body: string;
  image_url?: string | null;
  cta_label?: string | null;
  cta_url?: string | null;
  delay_ms?: number;
  auto_close_ms?: number;
  frequency?: string;
  audience?: string;
  suggested_coupon_code?: string | null;
  sort_priority?: number;
  is_active?: boolean;
};

function sortHeroSlides(rows: HeroSlideRow[]): HeroSlideRow[] {
  return [...rows].sort((a, b) => {
    const bySort = (a.sort_order ?? 0) - (b.sort_order ?? 0);
    if (bySort !== 0) return bySort;
    const aCreated = a.created_at ? Date.parse(a.created_at) : 0;
    const bCreated = b.created_at ? Date.parse(b.created_at) : 0;
    if (aCreated !== bCreated) return aCreated - bCreated;
    return a.id.localeCompare(b.id);
  });
}

type SiteSettingsRow = {
  id?: string;
  first_visit_coupon_code?: string | null;
  free_shipping_threshold_inr?: number | string | null;
  hero_overlay_eyebrow?: string | null;
  hero_overlay_heading?: string | null;
  hero_overlay_subheading?: string | null;
  hero_overlay_cta_label?: string | null;
  hero_overlay_cta_href?: string | null;
  hero_overlay_eyebrow_color?: string | null;
  hero_overlay_heading_color?: string | null;
  hero_overlay_subheading_color?: string | null;
  hero_overlay_cta_label_color?: string | null;
  hero_carousel_interval_ms?: number | null;
  abandoned_cart_reminders_enabled?: boolean | null;
  abandoned_cart_idle_minutes?: number | null;
  review_request_emails_enabled?: boolean | null;
  review_request_delay_hours?: number | null;
  highlights_section_eyebrow?: string | null;
  highlights_section_heading?: string | null;
  privacy_page_title?: string | null;
  privacy_page_subtitle?: string | null;
  privacy_page_content?: string | null;
  about_page_title?: string | null;
  about_page_subtitle?: string | null;
  about_page_content?: string | null;
  terms_page_title?: string | null;
  terms_page_subtitle?: string | null;
  terms_page_content?: string | null;
  returns_page_title?: string | null;
  returns_page_subtitle?: string | null;
  returns_page_content?: string | null;
  faq_page_title?: string | null;
  faq_page_subtitle?: string | null;
  faq_page_content?: string | null;
  contact_page_title?: string | null;
  contact_page_subtitle?: string | null;
  contact_page_content?: string | null;
  help_support_title?: string | null;
  contact_address?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  social_facebook_url?: string | null;
  social_twitter_url?: string | null;
  social_instagram_url?: string | null;
  social_linkedin_url?: string | null;
  footer_business_title?: string | null;
  footer_business_wholesale_label?: string | null;
  footer_business_wholesale_email?: string | null;
  footer_business_retail_label?: string | null;
  footer_business_retail_email?: string | null;
  utility_bar_bg_color?: string | null;
  marquee_bar_bg_color?: string | null;
  footer_bg_color?: string | null;
  footer_text_color?: string | null;
  footer_link_color?: string | null;
  accent_color?: string | null;
};

type QuickLinkPageAdminKey = "about" | "privacy" | "terms" | "returns" | "faq" | "contact";

type Initial = {
  slides: unknown[];
  highlights: unknown[];
  brandRail: unknown[];
  categoryTiles: unknown[];
  announcements: unknown[];
  settings: SiteSettingsRow | null;
  categories: { id: string; name: string; slug: string }[];
  freeShippingExcludedBrandIds: string[];
  freeShippingExcludedCategoryIds: string[];
  codAllowedBrandIds: string[];
  codAllowedCategoryIds: string[];
  products: {
    id: string;
    name: string;
    slug: string;
    base_price: number | string;
    discounted_price: number | string | null;
  }[];
  brands: { id: string; name: string; slug: string }[];
  initialTab?: MarketingTabState;
};

async function j<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { error?: string }).error;
    if (res.status === 503 && (data as { code?: string }).code === "TIMEOUT") {
      throw new Error("Request timed out — wait a moment and try again");
    }
    throw new Error(
      msg ||
        (res.status === 429
          ? "Too many requests — wait a moment"
          : `Request failed (${res.status})`)
    );
  }
  return data as T;
}

function normalizeHexForPicker(value: string) {
  const t = value.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(t)) return t;
  if (/^#[0-9A-Fa-f]{3}$/.test(t)) {
    const r = t[1];
    const g = t[2];
    const b = t[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return "#ffffff";
}

function OverlayTextFieldHeader({
  label,
  value,
  onClear,
  clearing,
}: {
  label: string;
  value: string;
  onClear: () => void;
  clearing: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm font-medium">{label}</span>
      {value.trim() ? (
        <button
          type="button"
          disabled={clearing}
          onClick={onClear}
          className="text-xs font-medium text-meta-3 hover:text-dark disabled:opacity-60"
        >
          Clear
        </button>
      ) : null}
    </div>
  );
}

function HexColorField({
  label,
  value,
  onChange,
  placeholder = "#ffffff",
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
}) {
  const pickerValue = value.trim() ? normalizeHexForPicker(value) : "#ffffff";
  return (
    <label className="block">
      <span className="text-xs font-medium text-meta-3">{label}</span>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <input
          type="color"
          value={pickerValue}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 cursor-pointer rounded border border-gray-3 bg-white p-0.5"
          aria-label={`${label} color picker`}
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="min-w-[7rem] flex-1 rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm font-mono"
        />
        {value.trim() ? (
          <button
            type="button"
            onClick={() => onChange("")}
            className="text-xs font-medium text-meta-3 hover:text-dark"
          >
            Reset
          </button>
        ) : null}
      </div>
    </label>
  );
}

export default function MarketingAdminClient({ initial }: { initial: Initial }) {
  const router = useRouter();
  const {
    popups: deferredPopups,
    flashSales: deferredFlashSales,
    coupons: deferredCoupons,
  } = useMarketingAdminDeferred();
  const [tab, setTab] = useState<MarketingTabState>(initial.initialTab ?? "hero");
  const bulk = useBulkSelection();
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [slides, setSlides] = useState(() =>
    sortHeroSlides((initial.slides as HeroSlideRow[]) ?? [])
  );
  const [highlights, setHighlights] = useState(initial.highlights);
  const [brandRailRows, setBrandRailRows] = useState(initial.brandRail);
  const [categoryGridRows, setCategoryGridRows] = useState(initial.categoryTiles);
  const [announcements, setAnnouncements] = useState(initial.announcements);
  const [popups, setPopups] = useState<unknown[]>([]);
  const [flashSales, setFlashSales] = useState<unknown[]>([]);

  useEffect(() => {
    setPopups(deferredPopups);
  }, [deferredPopups]);

  useEffect(() => {
    setFlashSales(deferredFlashSales);
  }, [deferredFlashSales]);

  const [firstVisit, setFirstVisit] = useState(initial.settings?.first_visit_coupon_code ?? "");
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(() => {
    const raw = initial.settings?.free_shipping_threshold_inr;
    if (raw === undefined || raw === null) return "";
    return String(raw);
  });
  const [freeShippingSaving, setFreeShippingSaving] = useState(false);
  const [freeShippingExcludedBrandIds, setFreeShippingExcludedBrandIds] = useState<string[]>(
    initial.freeShippingExcludedBrandIds ?? []
  );
  const [freeShippingExcludedCategoryIds, setFreeShippingExcludedCategoryIds] = useState<string[]>(
    initial.freeShippingExcludedCategoryIds ?? []
  );
  const [freeShippingExclusionQuery, setFreeShippingExclusionQuery] = useState("");
  const deferredFreeShippingExclusionQuery = useDeferredValue(freeShippingExclusionQuery);
  const [freeShippingCategoryQuery, setFreeShippingCategoryQuery] = useState("");
  const deferredFreeShippingCategoryQuery = useDeferredValue(freeShippingCategoryQuery);
  const [freeShippingExclusionsSaving, setFreeShippingExclusionsSaving] = useState(false);
  const [codAllowedBrandIds, setCodAllowedBrandIds] = useState<string[]>(initial.codAllowedBrandIds ?? []);
  const [codAllowedCategoryIds, setCodAllowedCategoryIds] = useState<string[]>(
    initial.codAllowedCategoryIds ?? []
  );
  const [codBrandQuery, setCodBrandQuery] = useState("");
  const deferredCodBrandQuery = useDeferredValue(codBrandQuery);
  const [codCategoryQuery, setCodCategoryQuery] = useState("");
  const deferredCodCategoryQuery = useDeferredValue(codCategoryQuery);
  const [codSettingsSaving, setCodSettingsSaving] = useState(false);
  const [abandonedCartEnabled, setAbandonedCartEnabled] = useState(
    initial.settings?.abandoned_cart_reminders_enabled ?? true
  );
  const [abandonedCartIdleHours, setAbandonedCartIdleHours] = useState(() =>
    abandonedCartIdleHoursFromMinutes(
      initial.settings?.abandoned_cart_idle_minutes ?? DEFAULT_ABANDONED_CART_IDLE_HOURS * 60
    )
  );
  const [abandonedCartSaving, setAbandonedCartSaving] = useState(false);
  const [abandonedCartRunning, setAbandonedCartRunning] = useState(false);
  const [reviewRequestEnabled, setReviewRequestEnabled] = useState(
    initial.settings?.review_request_emails_enabled ?? true
  );
  const [reviewRequestDelayHours, setReviewRequestDelayHours] = useState(
    initial.settings?.review_request_delay_hours ?? DEFAULT_REVIEW_REQUEST_DELAY_HOURS
  );
  const [reviewRequestSaving, setReviewRequestSaving] = useState(false);
  const [reviewRequestRunning, setReviewRequestRunning] = useState(false);
  const st0 = initial.settings;
  const [helpSupportTitle, setHelpSupportTitle] = useState(st0?.help_support_title ?? "");
  const [contactAddress, setContactAddress] = useState(st0?.contact_address ?? "");
  const [contactPhone, setContactPhone] = useState(st0?.contact_phone ?? "");
  const [contactEmail, setContactEmail] = useState(st0?.contact_email ?? "");
  const [socialFacebook, setSocialFacebook] = useState(st0?.social_facebook_url ?? "");
  const [socialTwitter, setSocialTwitter] = useState(st0?.social_twitter_url ?? "");
  const [socialInstagram, setSocialInstagram] = useState(st0?.social_instagram_url ?? "");
  const [socialLinkedIn, setSocialLinkedIn] = useState(st0?.social_linkedin_url ?? "");
  const [businessTitle, setBusinessTitle] = useState(st0?.footer_business_title ?? "");
  const [businessWholesaleLabel, setBusinessWholesaleLabel] = useState(
    st0?.footer_business_wholesale_label ?? ""
  );
  const [businessWholesaleEmail, setBusinessWholesaleEmail] = useState(
    st0?.footer_business_wholesale_email ?? ""
  );
  const [businessRetailLabel, setBusinessRetailLabel] = useState(st0?.footer_business_retail_label ?? "");
  const [businessRetailEmail, setBusinessRetailEmail] = useState(
    st0?.footer_business_retail_email ?? ""
  );
  const [heroOverlayEyebrow, setHeroOverlayEyebrow] = useState(st0?.hero_overlay_eyebrow ?? "");
  const [heroOverlayHeading, setHeroOverlayHeading] = useState(st0?.hero_overlay_heading ?? "");
  const [heroOverlaySubheading, setHeroOverlaySubheading] = useState(st0?.hero_overlay_subheading ?? "");
  const [heroOverlayCtaLabel, setHeroOverlayCtaLabel] = useState(st0?.hero_overlay_cta_label ?? "");
  const [heroOverlayCtaHref, setHeroOverlayCtaHref] = useState(st0?.hero_overlay_cta_href ?? "");
  const [heroOverlayEyebrowColor, setHeroOverlayEyebrowColor] = useState(
    st0?.hero_overlay_eyebrow_color ?? ""
  );
  const [heroOverlayHeadingColor, setHeroOverlayHeadingColor] = useState(
    st0?.hero_overlay_heading_color ?? ""
  );
  const [heroOverlaySubheadingColor, setHeroOverlaySubheadingColor] = useState(
    st0?.hero_overlay_subheading_color ?? ""
  );
  const [heroOverlayCtaLabelColor, setHeroOverlayCtaLabelColor] = useState(
    st0?.hero_overlay_cta_label_color ?? ""
  );
  const [heroCarouselIntervalSeconds, setHeroCarouselIntervalSeconds] = useState(() =>
    heroCarouselIntervalSecondsFromMs(st0?.hero_carousel_interval_ms)
  );
  const [heroCarouselTimerSaving, setHeroCarouselTimerSaving] = useState(false);
  const [utilityBarBgColor, setUtilityBarBgColor] = useState(st0?.utility_bar_bg_color ?? "");
  const [marqueeBarBgColor, setMarqueeBarBgColor] = useState(st0?.marquee_bar_bg_color ?? "");
  const [footerBgColor, setFooterBgColor] = useState(st0?.footer_bg_color ?? "");
  const [footerTextColor, setFooterTextColor] = useState(st0?.footer_text_color ?? "");
  const [footerLinkColor, setFooterLinkColor] = useState(st0?.footer_link_color ?? "");
  const [accentColor, setAccentColor] = useState(st0?.accent_color ?? "");
  const [chromeColorsSaving, setChromeColorsSaving] = useState(false);
  const [accentColorSaving, setAccentColorSaving] = useState(false);
  const [quickLinkPages, setQuickLinkPages] = useState<
    Record<QuickLinkPageAdminKey, { title: string; subtitle: string; content: string }>
  >({
    about: {
      title: st0?.about_page_title ?? "",
      subtitle: st0?.about_page_subtitle ?? "",
      content: st0?.about_page_content ?? "",
    },
    privacy: {
      title: st0?.privacy_page_title ?? "",
      subtitle: st0?.privacy_page_subtitle ?? "",
      content: st0?.privacy_page_content ?? "",
    },
    terms: {
      title: st0?.terms_page_title ?? "",
      subtitle: st0?.terms_page_subtitle ?? "",
      content: st0?.terms_page_content ?? "",
    },
    returns: {
      title: st0?.returns_page_title ?? "",
      subtitle: st0?.returns_page_subtitle ?? "",
      content: st0?.returns_page_content ?? "",
    },
    faq: {
      title: st0?.faq_page_title ?? "",
      subtitle: st0?.faq_page_subtitle ?? "",
      content: st0?.faq_page_content ?? "",
    },
    contact: {
      title: st0?.contact_page_title ?? "",
      subtitle: st0?.contact_page_subtitle ?? "",
      content: st0?.contact_page_content ?? "",
    },
  });
  const [quickLinkPageKey, setQuickLinkPageKey] = useState<QuickLinkPageAdminKey>("privacy");
  const [quickLinkTitle, setQuickLinkTitle] = useState(st0?.privacy_page_title ?? "");
  const [quickLinkSubtitle, setQuickLinkSubtitle] = useState(st0?.privacy_page_subtitle ?? "");
  const [quickLinkContent, setQuickLinkContent] = useState(st0?.privacy_page_content ?? "");
  const [highlightsEyebrow, setHighlightsEyebrow] = useState(st0?.highlights_section_eyebrow ?? "");
  const [highlightsHeading, setHighlightsHeading] = useState(st0?.highlights_section_heading ?? "");
  const [storefrontSaving, setStorefrontSaving] = useState(false);
  const [quickLinkSaving, setQuickLinkSaving] = useState(false);
  const [heroOverlaySaving, setHeroOverlaySaving] = useState(false);
  const [highlightsSectionSaving, setHighlightsSectionSaving] = useState(false);
  const [heroUploading, setHeroUploading] = useState(false);
  const [heroEditingId, setHeroEditingId] = useState<string | null>(null);
  const [heroEditTitle, setHeroEditTitle] = useState("");
  const [heroEditLinkUrl, setHeroEditLinkUrl] = useState("");
  const [heroEditSortOrder, setHeroEditSortOrder] = useState(0);
  const [heroEditOriginalSortOrder, setHeroEditOriginalSortOrder] = useState(0);
  const [heroEditActive, setHeroEditActive] = useState(true);
  const [heroEditImageUrl, setHeroEditImageUrl] = useState("");
  const [heroEditMobileImageUrl, setHeroEditMobileImageUrl] = useState("");
  const [heroEditSaving, setHeroEditSaving] = useState(false);
  const [highlightUploading, setHighlightUploading] = useState(false);
  const [brandRailUploading, setBrandRailUploading] = useState(false);
  const [categoryGridUploading, setCategoryGridUploading] = useState(false);
  const [popupUploading, setPopupUploading] = useState(false);
  const [popupCreateBody, setPopupCreateBody] = useState("");
  const [popupEditingId, setPopupEditingId] = useState<string | null>(null);
  const [popupEditSaving, setPopupEditSaving] = useState(false);
  const [popupEditTitle, setPopupEditTitle] = useState("");
  const [popupEditBody, setPopupEditBody] = useState("");
  const [popupEditImageUrl, setPopupEditImageUrl] = useState("");
  const [popupEditCtaLabel, setPopupEditCtaLabel] = useState("");
  const [popupEditCtaUrl, setPopupEditCtaUrl] = useState("");
  const [popupEditDelayMs, setPopupEditDelayMs] = useState(0);
  const [popupEditAutoCloseSeconds, setPopupEditAutoCloseSeconds] = useState(0);
  const [popupEditSortPriority, setPopupEditSortPriority] = useState(0);
  const [popupEditFrequency, setPopupEditFrequency] = useState("ONCE_PER_SESSION");
  const [popupEditAudience, setPopupEditAudience] = useState("ALL");
  const [popupEditCoupon, setPopupEditCoupon] = useState("");
  const [popupEditActive, setPopupEditActive] = useState(true);

  const cats = initial.categories;
  const prods = initial.products;
  const brands = initial.brands;
  const visibleFreeShippingExcludedBrands = useMemo(() => {
    const q = deferredFreeShippingExclusionQuery.trim().toLowerCase();
    const selected = brands.filter((b) => freeShippingExcludedBrandIds.includes(b.id));
    const filtered = q
      ? brands.filter(
          (b) => b.name.toLowerCase().includes(q) || b.slug.toLowerCase().includes(q)
        )
      : brands;
    const merged = new Map<string, (typeof brands)[number]>();
    for (const b of selected) merged.set(b.id, b);
    for (const b of filtered) merged.set(b.id, b);
    return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [brands, deferredFreeShippingExclusionQuery, freeShippingExcludedBrandIds]);
  const visibleFreeShippingExcludedCategories = useMemo(() => {
    const q = deferredFreeShippingCategoryQuery.trim().toLowerCase();
    const selected = cats.filter((c) => freeShippingExcludedCategoryIds.includes(c.id));
    const filtered = q
      ? cats.filter((c) => c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q))
      : cats;
    const merged = new Map<string, (typeof cats)[number]>();
    for (const c of selected) merged.set(c.id, c);
    for (const c of filtered) merged.set(c.id, c);
    return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [cats, deferredFreeShippingCategoryQuery, freeShippingExcludedCategoryIds]);
  const visibleCodBrands = useMemo(() => {
    const q = deferredCodBrandQuery.trim().toLowerCase();
    const selected = brands.filter((b) => codAllowedBrandIds.includes(b.id));
    const filtered = q
      ? brands.filter((b) => b.name.toLowerCase().includes(q) || b.slug.toLowerCase().includes(q))
      : brands;
    const merged = new Map<string, (typeof brands)[number]>();
    for (const b of selected) merged.set(b.id, b);
    for (const b of filtered) merged.set(b.id, b);
    return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [brands, codAllowedBrandIds, deferredCodBrandQuery]);
  const visibleCodCategories = useMemo(() => {
    const q = deferredCodCategoryQuery.trim().toLowerCase();
    const selected = cats.filter((c) => codAllowedCategoryIds.includes(c.id));
    const filtered = q
      ? cats.filter((c) => c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q))
      : cats;
    const merged = new Map<string, (typeof cats)[number]>();
    for (const c of selected) merged.set(c.id, c);
    for (const c of filtered) merged.set(c.id, c);
    return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [cats, codAllowedCategoryIds, deferredCodCategoryQuery]);
  const coupons = deferredCoupons;
  const quickLinkFieldMap: Record<
    QuickLinkPageAdminKey,
    { title: keyof SiteSettingsRow; subtitle: keyof SiteSettingsRow; content: keyof SiteSettingsRow; label: string }
  > = {
    about: {
      title: "about_page_title",
      subtitle: "about_page_subtitle",
      content: "about_page_content",
      label: "About Us",
    },
    privacy: {
      title: "privacy_page_title",
      subtitle: "privacy_page_subtitle",
      content: "privacy_page_content",
      label: "Privacy Policy",
    },
    terms: {
      title: "terms_page_title",
      subtitle: "terms_page_subtitle",
      content: "terms_page_content",
      label: "Terms & Conditions",
    },
    returns: {
      title: "returns_page_title",
      subtitle: "returns_page_subtitle",
      content: "returns_page_content",
      label: "Return & Cancellation",
    },
    faq: {
      title: "faq_page_title",
      subtitle: "faq_page_subtitle",
      content: "faq_page_content",
      label: "FAQ",
    },
    contact: {
      title: "contact_page_title",
      subtitle: "contact_page_subtitle",
      content: "contact_page_content",
      label: "Contact",
    },
  };

  const productOptions = useMemo(
    () =>
      prods.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name} (listed: ₹{Number(p.discounted_price ?? p.base_price)})
        </option>
      )),
    [prods]
  );
  const [highlightProductQuery, setHighlightProductQuery] = useState("");
  const highlightProductOptions = useMemo(() => {
    const q = highlightProductQuery.trim().toLowerCase();
    const list = q ? prods.filter((p) => p.name.toLowerCase().includes(q)) : prods;
    return list.map((p) => (
      <option key={p.id} value={p.id}>
        {p.name} (listed: ₹{Number(p.discounted_price ?? p.base_price)})
      </option>
    ));
  }, [prods, highlightProductQuery]);
  const categoryOptions = useMemo(
    () =>
      cats.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      )),
    [cats]
  );
  const brandOptions = useMemo(
    () =>
      brands.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      )),
    [brands]
  );
  const usedCategoryIdsForGrid = useMemo(
    () =>
      new Set(
        (categoryGridRows as { category_id: string }[]).map((r) => r.category_id)
      ),
    [categoryGridRows]
  );
  const categoryOptionsForGrid = useMemo(
    () =>
      cats
        .filter((c) => !usedCategoryIdsForGrid.has(c.id))
        .map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        )),
    [cats, usedCategoryIdsForGrid]
  );
  const couponOptions = useMemo(
    () =>
      coupons
        .filter((c) => c.is_active)
        .map((c) => (
          <option key={c.id} value={c.code}>
            {c.code} ({c.discount_type === "PERCENTAGE" ? `${c.discount_value}%` : `₹${c.discount_value}`})
          </option>
        )),
    [coupons]
  );

  const nextHeroSortOrder = useMemo(() => {
    if (slides.length === 0) return 1;
    return Math.max(...(slides as HeroSlideRow[]).map((s) => s.sort_order ?? 0)) + 1;
  }, [slides]);

  const [addSlideFormKey, setAddSlideFormKey] = useState(0);

  async function refreshHero() {
    const r = await fetch("/api/admin/marketing/hero-slides", { cache: "no-store" });
    setSlides(sortHeroSlides(await r.json()));
  }

  function heroSlideThumbUrl(url: string): string {
    if (!url) return "";
    return url.startsWith("http") ? cloudinaryCardUrl(url, 160) : url;
  }

  function startHeroEdit(row: HeroSlideRow) {
    setHeroEditingId(row.id);
    setHeroEditTitle(row.title ?? "");
    setHeroEditLinkUrl(row.link_url ?? "");
    setHeroEditSortOrder(row.sort_order ?? 0);
    setHeroEditOriginalSortOrder(row.sort_order ?? 0);
    setHeroEditActive(Boolean(row.is_active));
    setHeroEditImageUrl(row.image_url ?? "");
    setHeroEditMobileImageUrl(row.mobile_image_url ?? "");
  }

  function cancelHeroEdit() {
    setHeroEditingId(null);
  }

  function startPopupEdit(row: PopupRow) {
    setPopupEditingId(row.id);
    setPopupEditTitle(row.title ?? "");
    setPopupEditBody(row.body ?? "");
    setPopupEditImageUrl(row.image_url ?? "");
    setPopupEditCtaLabel(row.cta_label ?? "");
    setPopupEditCtaUrl(row.cta_url ?? "");
    setPopupEditDelayMs(Number(row.delay_ms ?? 0));
    setPopupEditAutoCloseSeconds(Number(row.auto_close_ms ?? 0) / 1000);
    setPopupEditSortPriority(Number(row.sort_priority ?? 0));
    setPopupEditFrequency(row.frequency ?? "ONCE_PER_SESSION");
    setPopupEditAudience(row.audience ?? "ALL");
    setPopupEditCoupon(row.suggested_coupon_code ?? "");
    setPopupEditActive(Boolean(row.is_active));
  }

  function cancelPopupEdit() {
    setPopupEditingId(null);
  }

  async function refreshHighlights() {
    const r = await fetch("/api/admin/marketing/highlights", { cache: "no-store" });
    setHighlights(await r.json());
  }
  async function refreshBrandRail() {
    const r = await fetch("/api/admin/marketing/brand-rail", { cache: "no-store" });
    setBrandRailRows(await r.json());
  }
  async function refreshCategoryGrid() {
    const r = await fetch("/api/admin/marketing/category-tiles", { cache: "no-store" });
    setCategoryGridRows(await r.json());
  }
  async function refreshAnnouncements() {
    const r = await fetch("/api/admin/marketing/announcements", { cache: "no-store" });
    setAnnouncements(await r.json());
  }
  async function refreshPopups() {
    const r = await fetch("/api/admin/marketing/popups", { cache: "no-store" });
    setPopups(await r.json());
  }
  async function refreshFlash() {
    const r = await fetch(`/api/admin/marketing/flash-sales?t=${Date.now()}`, { cache: "no-store" });
    setFlashSales(await r.json());
  }

  function syncHeroOverlayFromRow(row: SiteSettingsRow) {
    setHeroOverlayEyebrow(row.hero_overlay_eyebrow ?? "");
    setHeroOverlayHeading(row.hero_overlay_heading ?? "");
    setHeroOverlaySubheading(row.hero_overlay_subheading ?? "");
    setHeroOverlayCtaLabel(row.hero_overlay_cta_label ?? "");
    setHeroOverlayCtaHref(row.hero_overlay_cta_href ?? "");
    setHeroOverlayEyebrowColor(row.hero_overlay_eyebrow_color ?? "");
    setHeroOverlayHeadingColor(row.hero_overlay_heading_color ?? "");
    setHeroOverlaySubheadingColor(row.hero_overlay_subheading_color ?? "");
    setHeroOverlayCtaLabelColor(row.hero_overlay_cta_label_color ?? "");
  }

  async function clearHeroOverlayField(
    field:
      | "hero_overlay_eyebrow"
      | "hero_overlay_heading"
      | "hero_overlay_subheading"
      | "hero_overlay_cta_label"
      | "hero_overlay_cta_href",
    label: string
  ) {
    try {
      setHeroOverlaySaving(true);
      const row = await j<SiteSettingsRow>(
        await fetch("/api/admin/marketing/settings", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ [field]: null }),
        })
      );
      syncHeroOverlayFromRow(row);
      toast.success(`${label} cleared`);
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setHeroOverlaySaving(false);
    }
  }

  useEffect(() => {
    bulk.clearSelection();
  }, [tab, bulk.clearSelection]);

  const tabBulkEntity = useMemo((): MarketingBulkEntity | null => {
    switch (tab) {
      case "hero":
        return "hero-slides";
      case "highlights":
        return "highlights";
      case "brandRail":
        return "brand-rail";
      case "categoryGrid":
        return "category-tiles";
      case "announcements":
        return "announcements";
      case "popups":
        return "popups";
      case "flash":
        return "flash-sales";
      default:
        return null;
    }
  }, [tab]);

  const tabListIds = useMemo((): string[] => {
    switch (tab) {
      case "hero":
        return (slides as HeroSlideRow[]).map((s) => s.id);
      case "highlights":
        return (highlights as { id: string }[]).map((r) => r.id);
      case "brandRail":
        return (brandRailRows as { id: string }[]).map((r) => r.id);
      case "categoryGrid":
        return (categoryGridRows as { id: string }[]).map((r) => r.id);
      case "announcements":
        return (announcements as { id: string }[]).map((r) => r.id);
      case "popups":
        return (popups as { id: string }[]).map((r) => r.id);
      case "flash":
        return (flashSales as { id: string }[]).map((r) => r.id);
      default:
        return [];
    }
  }, [tab, slides, highlights, brandRailRows, categoryGridRows, announcements, popups, flashSales]);

  const { allOnPageSelected: allTabSelected, someOnPageSelected: someTabSelected } =
    bulk.selectionForPage(tabListIds);

  async function handleMarketingBulkDelete() {
    const entity = tabBulkEntity;
    const ids = bulk.selectedArray;
    if (!entity || ids.length === 0) return;
    if (ids.length > 50) {
      toast.error("Select at most 50 items at a time");
      return;
    }
    if (!window.confirm(`Delete ${ids.length} selected item${ids.length === 1 ? "" : "s"}? This cannot be undone.`)) {
      return;
    }

    setBulkDeleting(true);
    try {
      const data = await j<{
        deletedCount?: number;
        failed?: { id: string; error: string }[];
      }>(
        await fetch("/api/admin/marketing/bulk-delete", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ entity, ids }),
        })
      );

      const deletedCount = Number(data.deletedCount ?? 0);
      const failed = data.failed ?? [];

      if (deletedCount > 0) {
        toast.success(`Deleted ${deletedCount} item${deletedCount === 1 ? "" : "s"}`);
      }
      if (failed.length > 0) {
        toast.error(`${failed.length} could not be deleted`, { duration: 6000 });
      }

      bulk.clearSelection();
      switch (entity) {
        case "hero-slides":
          await refreshHero();
          break;
        case "highlights":
          await refreshHighlights();
          break;
        case "brand-rail":
          await refreshBrandRail();
          break;
        case "category-tiles":
          await refreshCategoryGrid();
          break;
        case "announcements":
          await refreshAnnouncements();
          break;
        case "popups":
          await refreshPopups();
          break;
        case "flash-sales":
          await refreshFlash();
          break;
      }
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Bulk delete failed");
    } finally {
      setBulkDeleting(false);
    }
  }

  function marketingSelectAllBar(itemLabel: string) {
    if (tabListIds.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm text-meta-3">
          <input
            type="checkbox"
            aria-label={`Select all ${itemLabel}`}
            checked={allTabSelected}
            ref={(el) => {
              if (el) el.indeterminate = someTabSelected && !allTabSelected;
            }}
            onChange={() => bulk.toggleMany(tabListIds, !allTabSelected)}
            disabled={bulkDeleting}
            className="h-4 w-4 rounded border-gray-3"
          />
          Select all
        </label>
        <AdminBulkDeleteBar
          selectedCount={bulk.selectedCount}
          deleting={bulkDeleting}
          itemLabel={itemLabel}
          onClear={bulk.clearSelection}
          onDelete={() => void handleMarketingBulkDelete()}
        />
      </div>
    );
  }

  function marketingRowCheckbox(id: string, label: string) {
    return (
      <input
        type="checkbox"
        aria-label={`Select ${label}`}
        checked={bulk.isSelected(id)}
        onChange={() => bulk.toggleOne(id)}
        disabled={bulkDeleting}
        className="h-4 w-4 shrink-0 rounded border-gray-3"
      />
    );
  }


  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-dark">Marketing</h1>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["hero", "Hero"],
            ["highlights", "Highlights"],
            ["brandRail", "Shop by brand"],
            ["categoryGrid", "Discover by category"],
            ["announcements", "Announcements"],
            ["popups", "Popups"],
            ["flash", "Flash sales"],
            ["launchLeads", "Latest drop signups"],
            ["settings", "Settings"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium border ${
              tab === k
                ? "border-blue bg-blue text-white"
                : "border-gray-3 bg-white text-dark hover:bg-gray-1"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "hero" ? (
        <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold">Hero slides</h2>
          <div className="rounded-xl border border-gray-3 bg-gray-1/40 p-4 space-y-3 max-w-md">
            <h3 className="text-sm font-semibold text-dark">Banner rotation timer</h3>
            <p className="text-xs text-meta-3">
              How long each hero banner stays visible before auto-advancing. Applies when there are
              2 or more slides (2–60 seconds).
            </p>
            <label className="block">
              <span className="text-sm font-medium">Seconds per slide</span>
              <input
                type="number"
                min={2}
                max={60}
                step={1}
                value={heroCarouselIntervalSeconds}
                onChange={(e) => setHeroCarouselIntervalSeconds(Number(e.target.value))}
                className="mt-1 w-full max-w-[8rem] rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm"
              />
            </label>
            <button
              type="button"
              disabled={heroCarouselTimerSaving}
              className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              onClick={async () => {
                try {
                  setHeroCarouselTimerSaving(true);
                  const row = await j<SiteSettingsRow>(
                    await fetch("/api/admin/marketing/settings", {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        hero_carousel_interval_seconds: heroCarouselIntervalSeconds,
                      }),
                    })
                  );
                  setHeroCarouselIntervalSeconds(
                    heroCarouselIntervalSecondsFromMs(row.hero_carousel_interval_ms)
                  );
                  toast.success("Banner timer saved");
                  router.refresh();
                } catch (err: unknown) {
                  toast.error(err instanceof Error ? err.message : "Failed");
                } finally {
                  setHeroCarouselTimerSaving(false);
                }
              }}
            >
              {heroCarouselTimerSaving ? "Saving…" : "Save timer"}
            </button>
          </div>
          <div className="rounded-xl border border-gray-3 bg-gray-1/40 p-4 space-y-3 max-w-2xl">
            <h3 className="text-sm font-semibold text-dark">Hero overlay text (homepage)</h3>
            <p className="text-xs text-meta-3">
              This text stays over the moving hero images. Leave text empty to hide it; leave color empty for default white.
            </p>
            <label className="block">
              <OverlayTextFieldHeader
                label="Eyebrow"
                value={heroOverlayEyebrow}
                clearing={heroOverlaySaving}
                onClear={() => void clearHeroOverlayField("hero_overlay_eyebrow", "Eyebrow")}
              />
              <input
                value={heroOverlayEyebrow}
                onChange={(e) => setHeroOverlayEyebrow(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm"
              />
              <div className="mt-2">
                <HexColorField
                  label="Eyebrow color"
                  value={heroOverlayEyebrowColor}
                  onChange={setHeroOverlayEyebrowColor}
                />
              </div>
            </label>
            <label className="block">
              <OverlayTextFieldHeader
                label="Main heading"
                value={heroOverlayHeading}
                clearing={heroOverlaySaving}
                onClear={() => void clearHeroOverlayField("hero_overlay_heading", "Main heading")}
              />
              <input
                value={heroOverlayHeading}
                onChange={(e) => setHeroOverlayHeading(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm"
              />
              <div className="mt-2">
                <HexColorField
                  label="Heading color"
                  value={heroOverlayHeadingColor}
                  onChange={setHeroOverlayHeadingColor}
                />
              </div>
            </label>
            <label className="block">
              <OverlayTextFieldHeader
                label="Subheading"
                value={heroOverlaySubheading}
                clearing={heroOverlaySaving}
                onClear={() => void clearHeroOverlayField("hero_overlay_subheading", "Subheading")}
              />
              <textarea
                value={heroOverlaySubheading}
                onChange={(e) => setHeroOverlaySubheading(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm"
              />
              <div className="mt-2">
                <HexColorField
                  label="Subheading color"
                  value={heroOverlaySubheadingColor}
                  onChange={setHeroOverlaySubheadingColor}
                />
              </div>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <OverlayTextFieldHeader
                  label="CTA label"
                  value={heroOverlayCtaLabel}
                  clearing={heroOverlaySaving}
                  onClear={() => void clearHeroOverlayField("hero_overlay_cta_label", "CTA label")}
                />
                <input
                  value={heroOverlayCtaLabel}
                  onChange={(e) => setHeroOverlayCtaLabel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm"
                />
                <div className="mt-2">
                  <HexColorField
                    label="CTA label color"
                    value={heroOverlayCtaLabelColor}
                    onChange={setHeroOverlayCtaLabelColor}
                  />
                </div>
              </label>
              <label className="block">
                <OverlayTextFieldHeader
                  label="CTA link"
                  value={heroOverlayCtaHref}
                  clearing={heroOverlaySaving}
                  onClear={() => void clearHeroOverlayField("hero_overlay_cta_href", "CTA link")}
                />
                <input
                  value={heroOverlayCtaHref}
                  onChange={(e) => setHeroOverlayCtaHref(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={heroOverlaySaving}
              className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              onClick={async () => {
                try {
                  setHeroOverlaySaving(true);
                  const row = await j<SiteSettingsRow>(
                    await fetch("/api/admin/marketing/settings", {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        hero_overlay_eyebrow: heroOverlayEyebrow.trim() || null,
                        hero_overlay_heading: heroOverlayHeading.trim() || null,
                        hero_overlay_subheading: heroOverlaySubheading.trim() || null,
                        hero_overlay_cta_label: heroOverlayCtaLabel.trim() || null,
                        hero_overlay_cta_href: heroOverlayCtaHref.trim() || null,
                        hero_overlay_eyebrow_color: heroOverlayEyebrowColor.trim() || null,
                        hero_overlay_heading_color: heroOverlayHeadingColor.trim() || null,
                        hero_overlay_subheading_color: heroOverlaySubheadingColor.trim() || null,
                        hero_overlay_cta_label_color: heroOverlayCtaLabelColor.trim() || null,
                      }),
                    })
                  );
                  syncHeroOverlayFromRow(row);
                  toast.success("Hero overlay text saved");
                  router.refresh();
                } catch (err: unknown) {
                  toast.error(err instanceof Error ? err.message : "Failed");
                } finally {
                  setHeroOverlaySaving(false);
                }
              }}
            >
              {heroOverlaySaving ? "Saving…" : "Save hero overlay"}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-meta-3">
              {(slides as HeroSlideRow[]).length} banner
              {(slides as HeroSlideRow[]).length === 1 ? "" : "s"} — all listed below (no pages).
              Lower sort numbers show first on the homepage. Upload a desktop image and an optional
              mobile image for each slide.
            </p>
          </div>
          {marketingSelectAllBar("banner")}
          <ul className="divide-y divide-gray-3 text-sm max-h-[min(70vh,720px)] overflow-y-auto">
            {(slides as HeroSlideRow[]).map((row) => (
              <li key={row.id} id={`hero-slide-${row.id}`} className="py-3">
                {heroEditingId === row.id ? (
                  <form
                    className="grid gap-3 sm:grid-cols-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const formEl = e.currentTarget;
                      const fd = new FormData(formEl);
                      try {
                        setHeroEditSaving(true);
                        let imageUrl = String(fd.get("image_url") ?? heroEditImageUrl).trim();
                        let imagePublicId: string | null = null;
                        const heroFile = fd.get("image_file");
                        if (heroFile instanceof File && heroFile.size > 0) {
                          setHeroUploading(true);
                          const uploadFd = new FormData();
                          uploadFd.append("file", heroFile);
                          const uploadRes = await j<{ url: string; public_id: string }>(
                            await fetch("/api/admin/marketing/hero-slides/upload", {
                              method: "POST",
                              body: uploadFd,
                            })
                          );
                          imageUrl = uploadRes.url;
                          imagePublicId = uploadRes.public_id;
                        }
                        if (!imageUrl) throw new Error("Desktop image URL is required");

                        let mobileImageUrl = String(
                          fd.get("mobile_image_url") ?? heroEditMobileImageUrl
                        ).trim();
                        let mobileImagePublicId: string | null = null;
                        const mobileFile = fd.get("mobile_image_file");
                        if (mobileFile instanceof File && mobileFile.size > 0) {
                          setHeroUploading(true);
                          const uploadFd = new FormData();
                          uploadFd.append("file", mobileFile);
                          const uploadRes = await j<{ url: string; public_id: string }>(
                            await fetch("/api/admin/marketing/hero-slides/upload", {
                              method: "POST",
                              body: uploadFd,
                            })
                          );
                          mobileImageUrl = uploadRes.url;
                          mobileImagePublicId = uploadRes.public_id;
                        }

                        const sortFromForm = Number(fd.get("sort_order"));
                        const sortOrder = Number.isFinite(sortFromForm)
                          ? sortFromForm
                          : heroEditOriginalSortOrder;

                        await j(
                          await fetch(`/api/admin/marketing/hero-slides/${row.id}`, {
                            method: "PATCH",
                            headers: { "content-type": "application/json" },
                            body: JSON.stringify({
                              image_url: imageUrl,
                              ...(imagePublicId ? { image_public_id: imagePublicId } : {}),
                              mobile_image_url: mobileImageUrl || null,
                              ...(mobileImagePublicId
                                ? { mobile_image_public_id: mobileImagePublicId }
                                : !mobileImageUrl
                                  ? { mobile_image_public_id: null }
                                  : {}),
                              title: String(fd.get("title") ?? "").trim() || null,
                              link_url: String(fd.get("link_url") ?? "").trim() || null,
                              sort_order: sortOrder,
                              is_active: fd.get("is_active") === "on",
                            }),
                          })
                        );
                        toast.success("Slide updated");
                        setHeroEditingId(null);
                        void refreshHero();
                        router.refresh();
                      } catch (err: unknown) {
                        toast.error(err instanceof Error ? err.message : "Failed");
                      } finally {
                        setHeroEditSaving(false);
                        setHeroUploading(false);
                      }
                    }}
                  >
                    <div className="sm:col-span-2 flex items-center gap-3">
                      <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded border border-gray-3 bg-gray-2">
                        <Image
                          src={heroSlideThumbUrl(heroEditImageUrl)}
                          alt={heroEditTitle || "Hero slide"}
                          fill
                          className="object-cover"
                          sizes="96px"
                        />
                      </div>
                      {heroEditMobileImageUrl ? (
                        <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded border border-gray-3 bg-gray-2">
                          <Image
                            src={heroSlideThumbUrl(heroEditMobileImageUrl)}
                            alt="Mobile banner"
                            fill
                            className="object-cover"
                            sizes="40px"
                          />
                        </div>
                      ) : null}
                      <span className="text-sm font-medium text-dark">Editing slide</span>
                    </div>
                    <label className="sm:col-span-2">
                      <span className="text-sm font-medium">Desktop image URL</span>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <input
                          name="image_url"
                          value={heroEditImageUrl}
                          onChange={(e) => setHeroEditImageUrl(e.target.value)}
                          className="min-w-0 flex-1 rounded-lg border border-gray-3 px-3 py-2 text-sm"
                        />
                        <PickFromCloudinaryButton
                          folder="irobox/homepage-hero"
                          multiple={false}
                          label="Pick desktop"
                          onSelect={(urls) => {
                            if (urls[0]) setHeroEditImageUrl(urls[0]);
                          }}
                        />
                      </div>
                    </label>
                    <label className="sm:col-span-2">
                      <span className="text-sm font-medium">Replace desktop image (optional)</span>
                      <input
                        name="image_file"
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="sm:col-span-2">
                      <span className="text-sm font-medium">Mobile image URL (optional)</span>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <input
                          name="mobile_image_url"
                          value={heroEditMobileImageUrl}
                          onChange={(e) => setHeroEditMobileImageUrl(e.target.value)}
                          className="min-w-0 flex-1 rounded-lg border border-gray-3 px-3 py-2 text-sm"
                          placeholder="Leave empty to use desktop image on mobile"
                        />
                        <PickFromCloudinaryButton
                          folder="irobox/homepage-hero"
                          multiple={false}
                          label="Pick mobile"
                          onSelect={(urls) => {
                            if (urls[0]) setHeroEditMobileImageUrl(urls[0]);
                          }}
                        />
                      </div>
                    </label>
                    <label className="sm:col-span-2">
                      <span className="text-sm font-medium">Replace / upload mobile image (optional)</span>
                      <input
                        name="mobile_image_file"
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                      <p className="mt-1 text-xs text-meta-3">
                        Recommended ~390×360 or similar tall mobile crop. Leave empty to reuse the
                        desktop image on phones.
                      </p>
                    </label>
                    <label>
                      <span className="text-sm font-medium">Title</span>
                      <input
                        name="title"
                        value={heroEditTitle}
                        onChange={(e) => setHeroEditTitle(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <label>
                      <span className="text-sm font-medium">Link URL</span>
                      <input
                        name="link_url"
                        value={heroEditLinkUrl}
                        onChange={(e) => setHeroEditLinkUrl(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <label>
                      <span className="text-sm font-medium">Sort</span>
                      <input
                        name="sort_order"
                        type="number"
                        value={heroEditSortOrder}
                        onChange={(e) => setHeroEditSortOrder(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-sm mt-6">
                      <input
                        name="is_active"
                        type="checkbox"
                        checked={heroEditActive}
                        onChange={(e) => setHeroEditActive(e.target.checked)}
                      />
                      Active
                    </label>
                    <div className="sm:col-span-2 flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={heroEditSaving || heroUploading}
                        className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                      >
                        {heroEditSaving || heroUploading ? "Saving…" : "Save changes"}
                      </button>
                      <button
                        type="button"
                        className="rounded-lg border border-gray-3 px-4 py-2 text-sm"
                        onClick={cancelHeroEdit}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      {marketingRowCheckbox(row.id, row.title?.trim() || "Hero slide")}
                      <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded border border-gray-3 bg-gray-2">
                        <Image
                          src={heroSlideThumbUrl(row.image_url)}
                          alt={row.title ?? "Hero slide"}
                          fill
                          className="object-cover"
                          sizes="96px"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-dark truncate">
                          {row.title?.trim() || "Untitled slide"}
                        </p>
                        <p className="text-xs text-meta-3 mt-0.5">
                          Sort {row.sort_order} · {row.is_active ? "Active" : "Inactive"}
                          {row.mobile_image_url ? " · Mobile image set" : " · Mobile uses desktop"}
                        </p>
                        {row.link_url ? (
                          <p className="text-xs text-meta-4 truncate mt-0.5">{row.link_url}</p>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        className="text-sm text-blue"
                        onClick={() => startHeroEdit(row)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="text-red-600 text-sm"
                        onClick={async () => {
                          if (!confirm("Delete slide?")) return;
                          await j(
                            await fetch(`/api/admin/marketing/hero-slides/${row.id}`, { method: "DELETE" })
                          );
                          toast.success("Deleted");
                          void refreshHero();
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <form
            key={addSlideFormKey}
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const formEl = e.currentTarget;
              const fd = new FormData(formEl);
              try {
                let imageUrl = String(fd.get("image_url") ?? "").trim();
                let imagePublicId: string | null = null;
                const heroFile = fd.get("image_file");
                if (heroFile instanceof File && heroFile.size > 0) {
                  setHeroUploading(true);
                  const uploadFd = new FormData();
                  uploadFd.append("file", heroFile);
                  const uploadRes = await j<{ url: string; public_id: string }>(
                    await fetch("/api/admin/marketing/hero-slides/upload", {
                      method: "POST",
                      body: uploadFd,
                    })
                  );
                  imageUrl = uploadRes.url;
                  imagePublicId = uploadRes.public_id;
                }
                if (!imageUrl) throw new Error("Provide a desktop image URL or upload");

                let mobileImageUrl = String(fd.get("mobile_image_url") ?? "").trim();
                let mobileImagePublicId: string | null = null;
                const mobileFile = fd.get("mobile_image_file");
                if (mobileFile instanceof File && mobileFile.size > 0) {
                  setHeroUploading(true);
                  const uploadFd = new FormData();
                  uploadFd.append("file", mobileFile);
                  const uploadRes = await j<{ url: string; public_id: string }>(
                    await fetch("/api/admin/marketing/hero-slides/upload", {
                      method: "POST",
                      body: uploadFd,
                    })
                  );
                  mobileImageUrl = uploadRes.url;
                  mobileImagePublicId = uploadRes.public_id;
                }

                const title = String(fd.get("title") ?? "").trim();
                if (!title) throw new Error("Title is required so you can find this banner in the list");

                const created = await j<HeroSlideRow>(
                  await fetch("/api/admin/marketing/hero-slides", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      image_url: imageUrl,
                      image_public_id: imagePublicId,
                      mobile_image_url: mobileImageUrl || null,
                      mobile_image_public_id: mobileImagePublicId,
                      title,
                      link_url: String(fd.get("link_url") ?? "").trim() || null,
                      sort_order: Number(fd.get("sort_order") || nextHeroSortOrder),
                      is_active: fd.get("is_active") === "on",
                    }),
                  })
                );
                toast.success(`Created “${title}”`);
                formEl.reset();
                setAddSlideFormKey((k) => k + 1);
                await refreshHero();
                router.refresh();
                requestAnimationFrame(() => {
                  document
                    .getElementById(`hero-slide-${created.id}`)
                    ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                });
              } catch (err: any) {
                toast.error(err?.message || "Failed");
              } finally {
                setHeroUploading(false);
              }
            }}
          >
            <AdminImageUrlField
              name="image_url"
              label="Desktop image URL (optional if uploading)"
              folder="irobox/homepage-hero"
              className="sm:col-span-2"
            />
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Upload desktop banner</span>
              <input
                name="image_file"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-meta-3">
                Recommended ~1440×580. If URL and file are both provided, the uploaded file is used.
              </p>
            </label>
            <AdminImageUrlField
              name="mobile_image_url"
              label="Mobile image URL (optional)"
              folder="irobox/homepage-hero"
              className="sm:col-span-2"
            />
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Upload mobile banner (optional)</span>
              <input
                name="mobile_image_file"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-meta-3">
                Recommended ~390×360. Leave empty to reuse the desktop image on mobile.
              </p>
            </label>
            <label>
              <span className="text-sm font-medium">Title</span>
              <input
                name="title"
                required
                placeholder="e.g. Die-Cast Toys"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>
            <label>
              <span className="text-sm font-medium">Link URL</span>
              <input name="link_url" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label>
              <span className="text-sm font-medium">Sort</span>
              <input
                name="sort_order"
                type="number"
                min={1}
                defaultValue={nextHeroSortOrder}
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-meta-3">
                Next available: {nextHeroSortOrder}. Leave as-is unless you need a specific order.
              </p>
            </label>
            <label className="flex items-center gap-2 text-sm mt-6">
              <input name="is_active" type="checkbox" defaultChecked /> Active
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={heroUploading}
                className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {heroUploading ? "Uploading..." : "Add slide"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {tab === "highlights" ? (
        <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold">Homepage highlights</h2>

          <div className="rounded-xl border border-gray-3 bg-gray-1/40 p-4 space-y-3 max-w-2xl">
            <h3 className="text-sm font-semibold text-dark">Section heading (homepage)</h3>
            <p className="text-xs text-meta-3">
              Shown above the highlight cards. Leave a field empty and save to restore the default for that line.
            </p>
            <label className="block">
              <span className="text-sm font-medium">Small label</span>
              <input
                value={highlightsEyebrow}
                onChange={(e) => setHighlightsEyebrow(e.target.value)}
                placeholder="Highlights"
                className="mt-1 w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm"
              />
              <span className="mt-1 block text-xs text-meta-4">Uses uppercase styling on the storefront.</span>
            </label>
            <label className="block">
              <span className="text-sm font-medium">Main heading</span>
              <input
                value={highlightsHeading}
                onChange={(e) => setHighlightsHeading(e.target.value)}
                placeholder="Featured collections and picks."
                className="mt-1 w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm"
              />
            </label>
            <button
              type="button"
              disabled={highlightsSectionSaving}
              className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              onClick={async () => {
                try {
                  setHighlightsSectionSaving(true);
                  const row = await j<SiteSettingsRow>(
                    await fetch("/api/admin/marketing/settings", {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        highlights_section_eyebrow: highlightsEyebrow.trim() || null,
                        highlights_section_heading: highlightsHeading.trim() || null,
                      }),
                    })
                  );
                  setHighlightsEyebrow(row.highlights_section_eyebrow ?? "");
                  setHighlightsHeading(row.highlights_section_heading ?? "");
                  toast.success("Highlights heading saved");
                  router.refresh();
                } catch (err: unknown) {
                  toast.error(err instanceof Error ? err.message : "Failed");
                } finally {
                  setHighlightsSectionSaving(false);
                }
              }}
            >
              {highlightsSectionSaving ? "Saving…" : "Save heading"}
            </button>
          </div>

          {marketingSelectAllBar("highlight")}
          <ul className="divide-y divide-gray-3 text-sm">
            {highlights.map((row: any) => (
              <li key={row.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 min-w-0">
                  {marketingRowCheckbox(row.id, row.title ?? row.kind)}
                  <span className="truncate">
                    {row.kind} — {row.title || row.products?.name || row.brands?.name || row.categories?.name || "Image only"}
                  </span>
                </span>
                <button
                  type="button"
                  className="text-red-600 text-sm"
                  onClick={async () => {
                    if (!confirm("Delete?")) return;
                    await j(await fetch(`/api/admin/marketing/highlights/${row.id}`, { method: "DELETE" }));
                    toast.success("Deleted");
                    void refreshHighlights();
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const formEl = e.currentTarget;
              const fd = new FormData(formEl);
              const kind = String(fd.get("kind"));
              try {
                let imageUrl = String(fd.get("image_url") ?? "").trim();
                let imagePublicId: string | null = null;
                const hiFile = fd.get("image_file");
                if (hiFile instanceof File && hiFile.size > 0) {
                  setHighlightUploading(true);
                  const uploadFd = new FormData();
                  uploadFd.append("file", hiFile);
                  const uploadRes = await j<{ url: string; public_id: string }>(
                    await fetch("/api/admin/marketing/highlights/upload", {
                      method: "POST",
                      body: uploadFd,
                    })
                  );
                  imageUrl = uploadRes.url;
                  imagePublicId = uploadRes.public_id;
                }
                await j(
                  await fetch("/api/admin/marketing/highlights", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      kind,
                      category_id: fd.get("category_id") || null,
                      product_id: fd.get("product_id") || null,
                      brand_id: fd.get("brand_id") || null,
                      title: fd.get("title"),
                      subtitle: fd.get("subtitle") || null,
                      image_url: imageUrl || null,
                      image_public_id: imagePublicId,
                      link_url: fd.get("link_url") || null,
                      sort_order: Number(fd.get("sort_order") || 0),
                      is_active: fd.get("is_active") === "on",
                    }),
                  })
                );
                toast.success("Created");
                formEl.reset();
                void refreshHighlights();
              } catch (err: any) {
                toast.error(err?.message || "Failed");
              } finally {
                setHighlightUploading(false);
              }
            }}
          >
            <label>
              <span className="text-sm font-medium">Kind</span>
              <select name="kind" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm">
                <option value="FEATURED">FEATURED</option>
                <option value="TRENDING">TRENDING</option>
                <option value="CATEGORY">CATEGORY</option>
                <option value="PRODUCT">PRODUCT</option>
                <option value="BRAND">BRAND</option>
                <option value="CUSTOM">CUSTOM</option>
              </select>
            </label>
            <label>
              <span className="text-sm font-medium">Category (link target)</span>
              <select name="category_id" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm">
                <option value="">—</option>
                {categoryOptions}
              </select>
            </label>
            <label>
              <span className="text-sm font-medium">
                Product (link target) · {prods.length} products
              </span>
              <input
                type="search"
                value={highlightProductQuery}
                onChange={(e) => setHighlightProductQuery(e.target.value)}
                placeholder="Search products by name…"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
              <select name="product_id" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm">
                <option value="">
                  {highlightProductQuery.trim()
                    ? `— ${highlightProductOptions.length} match${highlightProductOptions.length === 1 ? "" : "es"} —`
                    : "—"}
                </option>
                {highlightProductOptions}
              </select>
            </label>
            <label>
              <span className="text-sm font-medium">Brand (link target)</span>
              <select name="brand_id" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm">
                <option value="">—</option>
                {brandOptions}
              </select>
            </label>
            <p className="sm:col-span-2 -mt-1 text-xs text-meta-3">
              Pick one link target. Priority: Link override → Product → Brand → Category. Falls back to /shop if none set.
            </p>
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Title (optional)</span>
              <input name="title" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
              <span className="mt-1 block text-xs text-meta-3">
                Leave title and subtitle empty to show the image alone (no text or dark shading on it).
              </span>
            </label>
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Subtitle (optional)</span>
              <input name="subtitle" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <AdminImageUrlField
              name="image_url"
              label="Image URL (optional if uploading)"
              folder="irobox/homepage-highlights"
              className="sm:col-span-2"
            />
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Upload Image (Cloudinary)</span>
              <input
                name="image_file"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-meta-3">If both are provided, uploaded file is used.</p>
            </label>
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Link override</span>
              <input name="link_url" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label>
              <span className="text-sm font-medium">Sort</span>
              <input name="sort_order" type="number" defaultValue={0} className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label className="flex items-center gap-2 text-sm mt-6">
              <input name="is_active" type="checkbox" defaultChecked /> Active
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={highlightUploading}
                className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {highlightUploading ? "Uploading..." : "Add highlight"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {tab === "brandRail" ? (
        <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold">Shop by brand (homepage)</h2>
          <p className="text-sm text-meta-3">
            Square image and label below — same layout as the storefront. Each tile links to that brand in
            the shop. Leave label blank to use the catalog brand name.
          </p>
          {marketingSelectAllBar("brand tile")}
          <ul className="divide-y divide-gray-3 text-sm">
            {brandRailRows.map((row: any) => (
              <li key={row.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-1 min-w-[200px] items-start gap-2">
                  {marketingRowCheckbox(row.id, row.brands?.name ?? "Brand")}
                  <span className="min-w-0">
                  <span className="font-medium text-dark">
                    {row.brands?.name ?? "Brand"}
                  </span>
                  {row.label_override ? (
                    <span className="text-meta-3"> — label: {row.label_override}</span>
                  ) : null}
                  <span className="block truncate text-xs text-meta-4 mt-0.5">{row.image_url}</span>
                  </span>
                </span>
                <button
                  type="button"
                  className="text-red-600 text-sm"
                  onClick={async () => {
                    if (!confirm("Delete this brand tile?")) return;
                    await j(
                      await fetch(`/api/admin/marketing/brand-rail/${row.id}`, { method: "DELETE" })
                    );
                    toast.success("Deleted");
                    void refreshBrandRail();
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const formEl = e.currentTarget;
              const fd = new FormData(formEl);
              try {
                const brandId = String(fd.get("brand_id") ?? "");
                if (!brandId) throw new Error("Choose a brand");

                let imageUrl = String(fd.get("image_url") ?? "").trim();
                let imagePublicId: string | null = null;
                const brFile = fd.get("image_file");
                if (brFile instanceof File && brFile.size > 0) {
                  setBrandRailUploading(true);
                  const uploadFd = new FormData();
                  uploadFd.append("file", brFile);
                  const uploadRes = await j<{ url: string; public_id: string }>(
                    await fetch("/api/admin/marketing/brand-rail/upload", {
                      method: "POST",
                      body: uploadFd,
                    })
                  );
                  imageUrl = uploadRes.url;
                  imagePublicId = uploadRes.public_id;
                }
                if (!imageUrl) throw new Error("Provide an image URL or upload a square image");

                await j(
                  await fetch("/api/admin/marketing/brand-rail", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      brand_id: brandId,
                      image_url: imageUrl,
                      image_public_id: imagePublicId,
                      label_override: String(fd.get("label_override") ?? "").trim() || null,
                      sort_order: Number(fd.get("sort_order") || 0),
                      is_active: fd.get("is_active") === "on",
                    }),
                  })
                );
                toast.success("Created");
                formEl.reset();
                void refreshBrandRail();
                router.refresh();
              } catch (err: unknown) {
                toast.error(err instanceof Error ? err.message : "Failed");
              } finally {
                setBrandRailUploading(false);
              }
            }}
          >
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Brand (shop link)</span>
              <select
                name="brand_id"
                required
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              >
                <option value="">— Select —</option>
                {brandOptions}
              </select>
            </label>
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Label on tile (optional)</span>
              <input
                name="label_override"
                placeholder="Uses catalog brand name if empty"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>
            <AdminImageUrlField
              name="image_url"
              label="Image URL (optional if uploading)"
              folder="irobox/homepage-brand-rail"
              className="sm:col-span-2"
            />
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Upload image (Cloudinary)</span>
              <input
                name="image_file"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-meta-3">Square photos work best. Max 4 MB on production.</p>
            </label>
            <label>
              <span className="text-sm font-medium">Sort</span>
              <input
                name="sort_order"
                type="number"
                defaultValue={0}
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-sm mt-6">
              <input name="is_active" type="checkbox" defaultChecked /> Active
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={brandRailUploading}
                className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {brandRailUploading ? "Uploading…" : "Add brand tile"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {tab === "categoryGrid" ? (
        <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold">Discover by category (homepage)</h2>
          <p className="text-sm text-meta-3">
            Each row is one tile on the homepage grid. Pick the catalog category, upload a cover image, and
            set sort order. Only active tiles are shown; if this list is empty, the site
            falls back to the first eight categories without photos.
          </p>
          {marketingSelectAllBar("category tile")}
          <ul className="divide-y divide-gray-3 text-sm">
            {(categoryGridRows as any[]).map((row) => (
              <li key={row.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                <div className="flex gap-3 min-w-0 flex-1">
                  {marketingRowCheckbox(row.id, row.categories?.name ?? "Category")}
                  {row.image_url ? (
                    <Image
                      src={row.image_url}
                      alt=""
                      width={64}
                      height={64}
                      unoptimized
                      className="w-16 h-16 rounded-lg object-cover border border-gray-3 shrink-0"
                    />
                  ) : null}
                  <div className="min-w-0">
                    <span className="font-medium text-dark">
                      {row.categories?.name ?? "Category"}
                    </span>
                    {row.label_override ? (
                      <span className="text-meta-3"> — label: {row.label_override}</span>
                    ) : null}
                    <span className="block text-xs text-meta-4 mt-0.5">
                      sort {row.sort_order} · {row.is_active ? "active" : "inactive"}
                    </span>
                    <span className="block truncate text-xs text-meta-4 mt-0.5 max-w-md">
                      {row.image_url}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="text-red-600 text-sm shrink-0"
                  onClick={async () => {
                    if (!confirm("Delete this category tile?")) return;
                    await j(
                      await fetch(`/api/admin/marketing/category-tiles/${row.id}`, {
                        method: "DELETE",
                      })
                    );
                    toast.success("Deleted");
                    void refreshCategoryGrid();
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const formEl = e.currentTarget;
              const fd = new FormData(formEl);
              try {
                const categoryId = String(fd.get("category_id") ?? "");
                if (!categoryId) throw new Error("Choose a category");

                let imageUrl = String(fd.get("image_url") ?? "").trim();
                let imagePublicId: string | null = null;
                const file = fd.get("image_file");
                if (file instanceof File && file.size > 0) {
                  setCategoryGridUploading(true);
                  const uploadFd = new FormData();
                  uploadFd.append("file", file);
                  const uploadRes = await j<{ url: string; public_id: string }>(
                    await fetch("/api/admin/marketing/category-tiles/upload", {
                      method: "POST",
                      body: uploadFd,
                    })
                  );
                  imageUrl = uploadRes.url;
                  imagePublicId = uploadRes.public_id;
                }
                if (!imageUrl) throw new Error("Provide an image URL or upload an image");

                await j(
                  await fetch("/api/admin/marketing/category-tiles", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      category_id: categoryId,
                      image_url: imageUrl,
                      image_public_id: imagePublicId,
                      label_override: String(fd.get("label_override") ?? "").trim() || null,
                      sort_order: Number(fd.get("sort_order") || 0),
                      is_active: fd.get("is_active") === "on",
                    }),
                  })
                );
                toast.success("Created");
                formEl.reset();
                void refreshCategoryGrid();
                router.refresh();
              } catch (err: unknown) {
                toast.error(err instanceof Error ? err.message : "Failed");
              } finally {
                setCategoryGridUploading(false);
              }
            }}
          >
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Category (shop link)</span>
              <select
                name="category_id"
                required
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              >
                <option value="">— Select —</option>
                {categoryOptionsForGrid}
              </select>
              {categoryOptionsForGrid.length === 0 ? (
                <p className="mt-1 text-xs text-meta-3">
                  All categories already have a tile. Delete one to add a different category.
                </p>
              ) : null}
            </label>
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Label on tile (optional)</span>
              <input
                name="label_override"
                placeholder="Uses catalog category name if empty"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>
            <AdminImageUrlField
              name="image_url"
              label="Image URL (optional if uploading)"
              folder="irobox/homepage-category-tiles"
              className="sm:col-span-2"
            />
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Upload image (Cloudinary)</span>
              <input
                name="image_file"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-meta-3">Landscape or square works well for the card. Max 4 MB.</p>
            </label>
            <label>
              <span className="text-sm font-medium">Sort</span>
              <input
                name="sort_order"
                type="number"
                defaultValue={0}
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-sm mt-6">
              <input name="is_active" type="checkbox" defaultChecked /> Active
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={categoryGridUploading}
                className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {categoryGridUploading ? "Uploading…" : "Add category tile"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {tab === "announcements" ? (
        <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4 max-w-2xl">
          <h2 className="text-lg font-semibold">Bar &amp; footer colors</h2>
          <p className="text-sm text-meta-3">
            Customize bar backgrounds and footer background/text. Leave empty to use theme defaults.
          </p>
          <div className="grid gap-4 sm:grid-cols-1">
            <HexColorField
              label="Utility bar background"
              value={utilityBarBgColor}
              onChange={setUtilityBarBgColor}
              placeholder="#0c1220"
            />
            <HexColorField
              label="Marquee bar background"
              value={marqueeBarBgColor}
              onChange={setMarqueeBarBgColor}
              placeholder="#c41e3a"
            />
            <HexColorField
              label="Footer background"
              value={footerBgColor}
              onChange={setFooterBgColor}
              placeholder="#0c1220"
            />
            <HexColorField
              label="Footer text"
              value={footerTextColor}
              onChange={setFooterTextColor}
              placeholder="#94a3b8"
            />
            <HexColorField
              label="Footer links & accents"
              value={footerLinkColor}
              onChange={setFooterLinkColor}
              placeholder="#ff3d3d"
            />
          </div>
          <button
            type="button"
            disabled={chromeColorsSaving}
            className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            onClick={async () => {
              try {
                setChromeColorsSaving(true);
                const row = await j<SiteSettingsRow>(
                  await fetch("/api/admin/marketing/settings", {
                    method: "PATCH",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      utility_bar_bg_color: utilityBarBgColor.trim() || null,
                      marquee_bar_bg_color: marqueeBarBgColor.trim() || null,
                      footer_bg_color: footerBgColor.trim() || null,
                      footer_text_color: footerTextColor.trim() || null,
                      footer_link_color: footerLinkColor.trim() || null,
                    }),
                  })
                );
                setUtilityBarBgColor(row.utility_bar_bg_color ?? "");
                setMarqueeBarBgColor(row.marquee_bar_bg_color ?? "");
                setFooterBgColor(row.footer_bg_color ?? "");
                setFooterTextColor(row.footer_text_color ?? "");
                setFooterLinkColor(row.footer_link_color ?? "");
                toast.success("Bar & footer colors saved");
                router.refresh();
              } catch (err: unknown) {
                toast.error(err instanceof Error ? err.message : "Failed");
              } finally {
                setChromeColorsSaving(false);
              }
            }}
          >
            {chromeColorsSaving ? "Saving…" : "Save colors"}
          </button>
        </section>
      ) : null}

      {tab === "announcements" ? (
        <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold">Announcement bar</h2>
          <p className="text-sm text-meta-3">
            UTILITY = top strip (welcome / sign in). MARQUEE = scrolling row below.
          </p>
          {marketingSelectAllBar("announcement")}
          <ul className="divide-y divide-gray-3 text-sm">
            {announcements.map((row: any) => (
              <li key={row.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 min-w-0">
                  {marketingRowCheckbox(row.id, row.body ?? row.placement)}
                  <span className="truncate">
                    {row.placement}: {row.body}
                  </span>
                </span>
                <button
                  type="button"
                  className="text-red-600 text-sm"
                  onClick={async () => {
                    if (!confirm("Delete?")) return;
                    await j(
                      await fetch(`/api/admin/marketing/announcements/${row.id}`, { method: "DELETE" })
                    );
                    toast.success("Deleted");
                    void refreshAnnouncements();
                  }}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const formEl = e.currentTarget;
              const fd = new FormData(formEl);
              try {
                await j(
                  await fetchAdminWithRetry("/api/admin/marketing/announcements", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      placement: fd.get("placement"),
                      body: fd.get("body"),
                      link_url: fd.get("link_url") || null,
                      link_label: fd.get("link_label") || null,
                      sort_order:
                        fd.get("sort_order") === "" || fd.get("sort_order") === null
                          ? undefined
                          : Number(fd.get("sort_order")),
                      is_active: fd.get("is_active") === "on",
                    }),
                  })
                );
                toast.success("Created");
                formEl.reset();
                void refreshAnnouncements();
              } catch (err: any) {
                toast.error(err?.message || "Failed");
              }
            }}
          >
            <label>
              <span className="text-sm font-medium">Placement</span>
              <select name="placement" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm">
                <option value="UTILITY">UTILITY</option>
                <option value="MARQUEE">MARQUEE</option>
              </select>
            </label>
            <label>
              <span className="text-sm font-medium">Sort</span>
              <input name="sort_order" type="number" defaultValue={0} className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Body</span>
              <textarea name="body" required rows={2} className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label>
              <span className="text-sm font-medium">Link URL</span>
              <input name="link_url" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label>
              <span className="text-sm font-medium">Link label</span>
              <input name="link_label" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label className="flex items-center gap-2 text-sm mt-6">
              <input name="is_active" type="checkbox" defaultChecked /> Active
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white">
                Add
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {tab === "popups" ? (
        <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4">
          <h2 className="text-lg font-semibold">Popup campaigns</h2>
          {marketingSelectAllBar("popup")}
          <ul className="divide-y divide-gray-3 text-sm">
            {(popups as PopupRow[]).map((row) => (
              <li key={row.id} className="py-3">
                {popupEditingId === row.id ? (
                  <form
                    className="grid gap-3 sm:grid-cols-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const formEl = e.currentTarget;
                      const fd = new FormData(formEl);
                      try {
                        setPopupEditSaving(true);
                        let imageUrl = String(fd.get("image_url") ?? popupEditImageUrl).trim();
                        const popupFile = fd.get("image_file");
                        if (popupFile instanceof File && popupFile.size > 0) {
                          setPopupUploading(true);
                          const uploadFd = new FormData();
                          uploadFd.append("file", popupFile);
                          const uploadRes = await j<{ url: string }>(
                            await fetch("/api/admin/marketing/popups/upload", {
                              method: "POST",
                              body: uploadFd,
                            })
                          );
                          imageUrl = uploadRes.url;
                        }
                        if (!imageUrl && !popupEditTitle.trim() && isRichTextEmpty(popupEditBody)) {
                          toast.error("Add an image, a title or body text");
                          return;
                        }
                        await j(
                          await fetch(`/api/admin/marketing/popups/${row.id}`, {
                            method: "PATCH",
                            headers: { "content-type": "application/json" },
                            body: JSON.stringify({
                              title: popupEditTitle,
                              body: popupEditBody,
                              image_url: imageUrl || null,
                              cta_label: popupEditCtaLabel || null,
                              cta_url: popupEditCtaUrl || null,
                              delay_ms: Number(popupEditDelayMs || 0),
                              auto_close_ms: Math.max(0, Number(popupEditAutoCloseSeconds || 0) * 1000),
                              frequency: popupEditFrequency,
                              audience: popupEditAudience,
                              suggested_coupon_code: popupEditCoupon || null,
                              sort_priority: Number(popupEditSortPriority || 0),
                              is_active: popupEditActive,
                            }),
                          })
                        );
                        toast.success("Popup updated");
                        setPopupEditingId(null);
                        void refreshPopups();
                      } catch (err: unknown) {
                        toast.error(err instanceof Error ? err.message : "Failed");
                      } finally {
                        setPopupEditSaving(false);
                        setPopupUploading(false);
                      }
                    }}
                  >
                    <p className="sm:col-span-2 text-sm font-medium text-dark">Editing popup</p>
                    <label className="sm:col-span-2">
                      <span className="text-sm font-medium">Title (optional)</span>
                      <input
                        name="title"
                        value={popupEditTitle}
                        onChange={(e) => setPopupEditTitle(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <div className="sm:col-span-2">
                      <span className="text-sm font-medium">Body (optional)</span>
                      <p className="text-xs text-meta-3">
                        Leave title and body empty to show the image alone as the whole popup.
                      </p>
                      <QuickLinkHtmlEditor
                        editorKey={`popup-edit-${row.id}`}
                        height={220}
                        value={popupEditBody}
                        onChange={setPopupEditBody}
                      />
                    </div>
                    <label className="sm:col-span-2">
                      <span className="text-sm font-medium">Image URL</span>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <input
                          name="image_url"
                          value={popupEditImageUrl}
                          onChange={(e) => setPopupEditImageUrl(e.target.value)}
                          className="min-w-0 flex-1 rounded-lg border border-gray-3 px-3 py-2 text-sm"
                        />
                        <PickFromCloudinaryButton
                          folder="irobox/marketing-popups"
                          multiple={false}
                          label="Pick image"
                          onSelect={(urls) => {
                            if (urls[0]) setPopupEditImageUrl(urls[0]);
                          }}
                        />
                      </div>
                    </label>
                    <label className="sm:col-span-2">
                      <span className="text-sm font-medium">Replace image (optional)</span>
                      <input
                        name="image_file"
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <label>
                      <span className="text-sm font-medium">CTA label</span>
                      <input
                        name="cta_label"
                        value={popupEditCtaLabel}
                        onChange={(e) => setPopupEditCtaLabel(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <label>
                      <span className="text-sm font-medium">CTA URL</span>
                      <input
                        name="cta_url"
                        value={popupEditCtaUrl}
                        onChange={(e) => setPopupEditCtaUrl(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <label>
                      <span className="text-sm font-medium">Delay (ms)</span>
                      <input
                        name="delay_ms"
                        type="number"
                        value={popupEditDelayMs}
                        onChange={(e) => setPopupEditDelayMs(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <label>
                      <span className="text-sm font-medium">Auto close after (seconds)</span>
                      <input
                        name="auto_close_seconds"
                        type="number"
                        min={0}
                        step="0.5"
                        value={popupEditAutoCloseSeconds}
                        onChange={(e) => setPopupEditAutoCloseSeconds(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <label>
                      <span className="text-sm font-medium">Sort priority</span>
                      <input
                        name="sort_priority"
                        type="number"
                        value={popupEditSortPriority}
                        onChange={(e) => setPopupEditSortPriority(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <label>
                      <span className="text-sm font-medium">Frequency</span>
                      <select
                        name="frequency"
                        value={popupEditFrequency}
                        onChange={(e) => setPopupEditFrequency(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      >
                        <option value="ONCE_PER_SESSION">ONCE_PER_SESSION</option>
                        <option value="ONCE_PER_DEVICE">ONCE_PER_DEVICE</option>
                        <option value="EVERY_VISIT">EVERY_VISIT</option>
                      </select>
                    </label>
                    <label>
                      <span className="text-sm font-medium">Audience</span>
                      <select
                        name="audience"
                        value={popupEditAudience}
                        onChange={(e) => setPopupEditAudience(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      >
                        <option value="ALL">ALL</option>
                        <option value="GUESTS_ONLY">GUESTS_ONLY</option>
                        <option value="LOGGED_IN_ONLY">LOGGED_IN_ONLY</option>
                      </select>
                    </label>
                    <label className="sm:col-span-2">
                      <span className="text-sm font-medium">Suggested coupon code</span>
                      <input
                        name="suggested_coupon_code"
                        value={popupEditCoupon}
                        onChange={(e) => setPopupEditCoupon(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-sm mt-6">
                      <input
                        name="is_active"
                        type="checkbox"
                        checked={popupEditActive}
                        onChange={(e) => setPopupEditActive(e.target.checked)}
                      />
                      Active
                    </label>
                    <div className="sm:col-span-2 flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={popupEditSaving || popupUploading}
                        className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                      >
                        {popupEditSaving || popupUploading ? "Saving…" : "Save changes"}
                      </button>
                      <button
                        type="button"
                        className="rounded-lg border border-gray-3 px-4 py-2 text-sm"
                        onClick={cancelPopupEdit}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      {marketingRowCheckbox(row.id, row.title || "Image-only popup")}
                      <span className="truncate">
                        {row.title || <em className="text-meta-3">Image-only popup</em>}
                        <span className="ml-2 text-xs text-meta-3">
                          {Number(row.auto_close_ms ?? 0) > 0
                            ? `auto-close ${(Number(row.auto_close_ms) / 1000).toFixed(1)}s`
                            : "no auto-close"}
                          {row.is_active === false ? " · inactive" : ""}
                        </span>
                      </span>
                    </span>
                    <div className="flex shrink-0 gap-3">
                      <button
                        type="button"
                        className="text-sm text-blue"
                        onClick={() => startPopupEdit(row)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="text-sm text-red-600"
                        onClick={async () => {
                          if (!confirm("Delete?")) return;
                          await j(
                            await fetch(`/api/admin/marketing/popups/${row.id}`, { method: "DELETE" })
                          );
                          toast.success("Deleted");
                          if (popupEditingId === row.id) setPopupEditingId(null);
                          void refreshPopups();
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const formEl = e.currentTarget;
              const fd = new FormData(formEl);
              try {
                let imageUrl = String(fd.get("image_url") ?? "").trim();
                const popupFile = fd.get("image_file");
                if (popupFile instanceof File && popupFile.size > 0) {
                  setPopupUploading(true);
                  const uploadFd = new FormData();
                  uploadFd.append("file", popupFile);
                  const uploadRes = await j<{ url: string }>(
                    await fetch("/api/admin/marketing/popups/upload", {
                      method: "POST",
                      body: uploadFd,
                    })
                  );
                  imageUrl = uploadRes.url;
                }
                if (!imageUrl && !String(fd.get("title") ?? "").trim() && isRichTextEmpty(popupCreateBody)) {
                  toast.error("Add an image, a title or body text");
                  return;
                }
                await j(
                  await fetch("/api/admin/marketing/popups", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      title: fd.get("title"),
                      body: popupCreateBody,
                      image_url: imageUrl || null,
                      cta_label: fd.get("cta_label") || null,
                      cta_url: fd.get("cta_url") || null,
                      delay_ms: Number(fd.get("delay_ms") || 0),
                      auto_close_ms: Math.max(0, Number(fd.get("auto_close_seconds") || 0) * 1000),
                      frequency: fd.get("frequency"),
                      audience: fd.get("audience"),
                      suggested_coupon_code: fd.get("suggested_coupon_code") || null,
                      sort_priority: Number(fd.get("sort_priority") || 0),
                      is_active: fd.get("is_active") === "on",
                    }),
                  })
                );
                toast.success("Created");
                formEl.reset();
                setPopupCreateBody("");
                void refreshPopups();
              } catch (err: any) {
                toast.error(err?.message || "Failed");
              } finally {
                setPopupUploading(false);
              }
            }}
          >
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Title (optional)</span>
              <input name="title" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <div className="sm:col-span-2">
              <span className="text-sm font-medium">Body (optional)</span>
              <p className="text-xs text-meta-3">
                Leave title and body empty to show the image alone as the whole popup. The CTA URL
                (if set) makes the image clickable.
              </p>
              <QuickLinkHtmlEditor
                editorKey="popup-create"
                height={220}
                value={popupCreateBody}
                onChange={setPopupCreateBody}
              />
            </div>
            <AdminImageUrlField
              name="image_url"
              label="Image URL (optional if uploading)"
              folder="irobox/marketing-popups"
              className="sm:col-span-2"
            />
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Upload Image (Cloudinary)</span>
              <input
                name="image_file"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-meta-3">If both are provided, uploaded file is used.</p>
            </label>
            <label>
              <span className="text-sm font-medium">CTA label</span>
              <input name="cta_label" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label>
              <span className="text-sm font-medium">CTA URL</span>
              <input name="cta_url" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label>
              <span className="text-sm font-medium">Delay (ms)</span>
              <input name="delay_ms" type="number" defaultValue={0} className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label>
              <span className="text-sm font-medium">Auto close after (seconds)</span>
              <input
                name="auto_close_seconds"
                type="number"
                min={0}
                step="0.5"
                defaultValue={0}
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>
            <label>
              <span className="text-sm font-medium">Sort priority</span>
              <input name="sort_priority" type="number" defaultValue={0} className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label>
              <span className="text-sm font-medium">Frequency</span>
              <select name="frequency" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm">
                <option value="ONCE_PER_SESSION">ONCE_PER_SESSION</option>
                <option value="ONCE_PER_DEVICE">ONCE_PER_DEVICE</option>
                <option value="EVERY_VISIT">EVERY_VISIT</option>
              </select>
            </label>
            <label>
              <span className="text-sm font-medium">Audience</span>
              <select name="audience" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm">
                <option value="ALL">ALL</option>
                <option value="GUESTS_ONLY">GUESTS_ONLY</option>
                <option value="LOGGED_IN_ONLY">LOGGED_IN_ONLY</option>
              </select>
            </label>
            <label className="sm:col-span-2">
              <span className="text-sm font-medium">Suggested coupon code</span>
              <input name="suggested_coupon_code" className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm" />
            </label>
            <label className="flex items-center gap-2 text-sm mt-6">
              <input name="is_active" type="checkbox" defaultChecked /> Active
            </label>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={popupUploading}
                className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {popupUploading ? "Uploading..." : "Add popup"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {tab === "flash" ? (
        <FlashSalesAdminPanel
          flashSales={flashSales as any}
          setFlashSales={setFlashSales as any}
          categories={cats}
          brands={brands}
          refreshFlash={refreshFlash}
          marketingSelectAllBar={marketingSelectAllBar}
          marketingRowCheckbox={marketingRowCheckbox}
          j={j}
        />
      ) : null}

      {tab === "launchLeads" ? (
        <section className="rounded-2xl border border-gray-3 bg-white p-6">
          <ShopPopupSignupsPanel compact />
        </section>
      ) : null}

      {tab === "settings" ? (
        <div className="space-y-8">
          <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4 max-w-lg">
            <h2 className="text-lg font-semibold">Accent color</h2>
            <p className="text-sm text-meta-3">
              One color for the customer-facing site: cart badge, top progress bar, link hovers,
            active nav, pagination, Add to Cart buttons, newsletter &ldquo;Notify me&rdquo;,
            scroll-to-top, and more. Does not change the admin panel. Leave empty to use the
            default theme red (<span className="font-mono">#c41e3a</span>).
            </p>
            <HexColorField
              label="Accent color"
              value={accentColor}
              onChange={setAccentColor}
              placeholder="#c41e3a"
            />
            <button
              type="button"
              disabled={accentColorSaving}
              className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              onClick={async () => {
                try {
                  setAccentColorSaving(true);
                  const row = await j<SiteSettingsRow>(
                    await fetch("/api/admin/marketing/settings", {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        accent_color: accentColor.trim() || null,
                      }),
                    })
                  );
                  setAccentColor(row.accent_color ?? "");
                  toast.success("Accent color saved");
                  router.refresh();
                } catch (err: unknown) {
                  toast.error(err instanceof Error ? err.message : "Failed");
                } finally {
                  setAccentColorSaving(false);
                }
              }}
            >
              {accentColorSaving ? "Saving…" : "Save accent color"}
            </button>
          </section>

          <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4 max-w-lg">
            <h2 className="text-lg font-semibold">Free shipping threshold</h2>
            <p className="text-sm text-meta-3">
              When a cart&apos;s subtotal (before coupons) reaches this amount, shipping is ₹0 for
              eligible items. Excluded brands below are left out of this subtotal and always pay
              per-product shipping. Leave empty to use the default (₹2,000). Enter{" "}
              <span className="font-mono">0</span> to turn off free shipping.
            </p>
            <label className="block">
              <span className="text-sm font-medium">Minimum subtotal (₹)</span>
              <input
                type="number"
                min={0}
                step={1}
                value={freeShippingThreshold}
                onChange={(e) => setFreeShippingThreshold(e.target.value)}
                placeholder="2000"
                className="mt-1 w-full max-w-xs rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm"
              />
            </label>
            <button
              type="button"
              disabled={freeShippingSaving}
              className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              onClick={async () => {
                try {
                  setFreeShippingSaving(true);
                  const row = await j<SiteSettingsRow>(
                    await fetch("/api/admin/marketing/settings", {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        free_shipping_threshold_inr:
                          freeShippingThreshold.trim() === ""
                            ? null
                            : Number(freeShippingThreshold),
                      }),
                    })
                  );
                  const saved = row.free_shipping_threshold_inr;
                  setFreeShippingThreshold(
                    saved === undefined || saved === null ? "" : String(saved)
                  );
                  toast.success("Free shipping threshold saved");
                  router.refresh();
                } catch (err: unknown) {
                  toast.error(err instanceof Error ? err.message : "Failed");
                } finally {
                  setFreeShippingSaving(false);
                }
              }}
            >
              {freeShippingSaving ? "Saving…" : "Save threshold"}
            </button>
          </section>

          <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4 max-w-lg">
            <h2 className="text-lg font-semibold">Abandoned cart reminders</h2>
            <p className="text-sm text-meta-3">
              Email logged-in customers once when their saved cart has been idle for the set time.
              Reminders run automatically every 30 minutes while the site is live (no cron/SSH).
              Use <strong>Run reminders now</strong> to test immediately. Decimals for short idle
              times (e.g. <span className="font-mono">0.5</span> = 30 min,{" "}
              <span className="font-mono">0.1</span> = 6 min). Range: {MIN_ABANDONED_CART_IDLE_HOURS}–
              {MAX_ABANDONED_CART_IDLE_HOURS} hours.
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={abandonedCartEnabled}
                onChange={(e) => setAbandonedCartEnabled(e.target.checked)}
              />
              <span>Send abandoned cart reminder emails</span>
            </label>
            <label className="block">
              <span className="text-sm font-medium">Idle time before reminder (hours)</span>
              <input
                type="number"
                min={MIN_ABANDONED_CART_IDLE_HOURS}
                max={MAX_ABANDONED_CART_IDLE_HOURS}
                step={0.1}
                value={abandonedCartIdleHours}
                disabled={!abandonedCartEnabled}
                onChange={(e) => setAbandonedCartIdleHours(Number(e.target.value))}
                className="mt-1 w-full max-w-xs rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm disabled:opacity-60"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={abandonedCartSaving}
                className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                onClick={async () => {
                  try {
                    setAbandonedCartSaving(true);
                    const row = await j<SiteSettingsRow>(
                      await fetch("/api/admin/marketing/settings", {
                        method: "PATCH",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({
                          abandoned_cart_reminders_enabled: abandonedCartEnabled,
                          abandoned_cart_idle_hours: abandonedCartIdleHours,
                        }),
                      })
                    );
                    setAbandonedCartEnabled(row.abandoned_cart_reminders_enabled ?? true);
                    setAbandonedCartIdleHours(
                      abandonedCartIdleHoursFromMinutes(
                        row.abandoned_cart_idle_minutes ?? DEFAULT_ABANDONED_CART_IDLE_HOURS * 60
                      )
                    );
                    toast.success("Abandoned cart settings saved");
                    router.refresh();
                  } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : "Failed");
                  } finally {
                    setAbandonedCartSaving(false);
                  }
                }}
              >
                {abandonedCartSaving ? "Saving…" : "Save abandoned cart settings"}
              </button>
              <button
                type="button"
                disabled={abandonedCartRunning || !abandonedCartEnabled}
                className="rounded-lg border border-gray-3 bg-white px-4 py-2 text-sm font-medium text-dark disabled:opacity-60"
                onClick={async () => {
                  try {
                    setAbandonedCartRunning(true);
                    const result = await j<{
                      ok: boolean;
                      skipped?: boolean;
                      reason?: string;
                      scanned?: number;
                      sent?: number;
                      failed?: number;
                    }>(
                      await fetch("/api/admin/marketing/abandoned-cart/run", { method: "POST" })
                    );
                    if (result.skipped) {
                      const msg =
                        result.reason === "smtp_not_configured"
                          ? "SMTP not configured — set EMAIL_SERVER_* on the server."
                          : "Abandoned cart reminders are disabled.";
                      toast.error(msg);
                      return;
                    }
                    const failed = result.failed ?? 0;
                    toast.success(
                      `Done — scanned ${result.scanned ?? 0}, sent ${result.sent ?? 0}` +
                        (failed > 0 ? `, failed ${failed}` : "")
                    );
                  } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : "Run failed");
                  } finally {
                    setAbandonedCartRunning(false);
                  }
                }}
              >
                {abandonedCartRunning ? "Running…" : "Run reminders now"}
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4 max-w-lg">
            <h2 className="text-lg font-semibold">Review request emails</h2>
            <p className="text-sm text-meta-3">
              After an order is marked delivered, email the customer asking for a product review.
              Wait the configured hours before sending (0 = send immediately on delivery). Automatic
              runs every ~30 minutes while the site is live.
            </p>
            <p className="text-sm text-meta-3">
              <strong>Send review requests now</strong> only emails delivered orders that still have
              items without a review — customers who already reviewed everything are skipped.
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={reviewRequestEnabled}
                onChange={(e) => setReviewRequestEnabled(e.target.checked)}
              />
              <span>Send review request emails after delivery</span>
            </label>
            <label className="block">
              <span className="text-sm font-medium">Hours after delivery before email</span>
              <input
                type="number"
                min={MIN_REVIEW_REQUEST_DELAY_HOURS}
                max={MAX_REVIEW_REQUEST_DELAY_HOURS}
                step={1}
                value={reviewRequestDelayHours}
                disabled={!reviewRequestEnabled}
                onChange={(e) => setReviewRequestDelayHours(Number(e.target.value))}
                className="mt-1 w-full max-w-xs rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm disabled:opacity-60"
              />
              <span className="mt-1 block text-xs text-meta-3">
                Range: {MIN_REVIEW_REQUEST_DELAY_HOURS}–{MAX_REVIEW_REQUEST_DELAY_HOURS} hours
                (default {DEFAULT_REVIEW_REQUEST_DELAY_HOURS}).
              </span>
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={reviewRequestSaving}
                className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                onClick={async () => {
                  try {
                    setReviewRequestSaving(true);
                    const row = await j<SiteSettingsRow>(
                      await fetch("/api/admin/marketing/settings", {
                        method: "PATCH",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({
                          review_request_emails_enabled: reviewRequestEnabled,
                          review_request_delay_hours: reviewRequestDelayHours,
                        }),
                      })
                    );
                    setReviewRequestEnabled(row.review_request_emails_enabled ?? true);
                    setReviewRequestDelayHours(
                      row.review_request_delay_hours ?? DEFAULT_REVIEW_REQUEST_DELAY_HOURS
                    );
                    toast.success("Review request settings saved");
                    router.refresh();
                  } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : "Failed");
                  } finally {
                    setReviewRequestSaving(false);
                  }
                }}
              >
                {reviewRequestSaving ? "Saving…" : "Save review request settings"}
              </button>
              <button
                type="button"
                disabled={reviewRequestRunning || !reviewRequestEnabled}
                className="rounded-lg border border-gray-3 bg-white px-4 py-2 text-sm font-medium text-dark disabled:opacity-60"
                onClick={async () => {
                  try {
                    setReviewRequestRunning(true);
                    const result = await j<{
                      ok: boolean;
                      skipped?: boolean;
                      reason?: string;
                      scanned?: number;
                      sent?: number;
                      failed?: number;
                      skippedAlreadyReviewed?: number;
                    }>(
                      await fetch("/api/admin/marketing/review-requests/run", { method: "POST" })
                    );
                    if (result.skipped) {
                      const msg =
                        result.reason === "smtp_not_configured"
                          ? "SMTP not configured — set EMAIL_SERVER_* on the server."
                          : "Review request emails are disabled.";
                      toast.error(msg);
                      return;
                    }
                    const failed = result.failed ?? 0;
                    const reviewed = result.skippedAlreadyReviewed ?? 0;
                    toast.success(
                      `Done — scanned ${result.scanned ?? 0}, sent ${result.sent ?? 0}` +
                        (failed > 0 ? `, failed ${failed}` : "") +
                        (reviewed > 0 ? `, already reviewed ${reviewed}` : "")
                    );
                  } catch (err: unknown) {
                    toast.error(err instanceof Error ? err.message : "Run failed");
                  } finally {
                    setReviewRequestRunning(false);
                  }
                }}
              >
                {reviewRequestRunning ? "Sending…" : "Send review requests now"}
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4 max-w-3xl">
            <h2 className="text-lg font-semibold">Free shipping exclusions</h2>
            <p className="text-sm text-meta-3">
              Selected brands and categories are left out of the free-shipping cart value and always
              pay shipping, including a rate set on the product. Use a category for items with no
              brand, such as non-branded cars. Other items can still qualify when the rest of the
              cart meets the threshold. Select the category stored on the product.
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <input
                  type="search"
                  value={freeShippingExclusionQuery}
                  onChange={(e) => setFreeShippingExclusionQuery(e.target.value)}
                  placeholder="Search brands…"
                  className="w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm outline-none focus:border-blue"
                />
                {freeShippingExcludedBrandIds.length > 0 ? (
                  <p className="text-xs text-meta-3">
                    {freeShippingExcludedBrandIds.length} brand(s) selected
                  </p>
                ) : null}
                <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-3 p-3 space-y-2">
                  {brands.length === 0 ? (
                    <p className="text-sm text-meta-3">No brands found.</p>
                  ) : visibleFreeShippingExcludedBrands.length === 0 ? (
                    <p className="text-sm text-meta-3">No brands match your search.</p>
                  ) : (
                    visibleFreeShippingExcludedBrands.map((b) => (
                      <label key={b.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={freeShippingExcludedBrandIds.includes(b.id)}
                          onChange={() => {
                            setFreeShippingExcludedBrandIds((prev) =>
                              prev.includes(b.id)
                                ? prev.filter((id) => id !== b.id)
                                : [...prev, b.id]
                            );
                          }}
                        />
                        {b.name}
                      </label>
                    ))
                  )}
                </div>
              </div>
              <div className="space-y-3">
                <input
                  type="search"
                  value={freeShippingCategoryQuery}
                  onChange={(e) => setFreeShippingCategoryQuery(e.target.value)}
                  placeholder="Search categories…"
                  className="w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm outline-none focus:border-blue"
                />
                {freeShippingExcludedCategoryIds.length > 0 ? (
                  <p className="text-xs text-meta-3">
                    {freeShippingExcludedCategoryIds.length} category(s) selected
                  </p>
                ) : null}
                <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-3 p-3 space-y-2">
                  {cats.length === 0 ? (
                    <p className="text-sm text-meta-3">No categories found.</p>
                  ) : visibleFreeShippingExcludedCategories.length === 0 ? (
                    <p className="text-sm text-meta-3">No categories match your search.</p>
                  ) : (
                    visibleFreeShippingExcludedCategories.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={freeShippingExcludedCategoryIds.includes(c.id)}
                          onChange={() => {
                            setFreeShippingExcludedCategoryIds((prev) =>
                              prev.includes(c.id)
                                ? prev.filter((id) => id !== c.id)
                                : [...prev, c.id]
                            );
                          }}
                        />
                        {c.name}
                      </label>
                    ))
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={freeShippingExclusionsSaving}
              className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              onClick={async () => {
                try {
                  setFreeShippingExclusionsSaving(true);
                  const row = await j<{
                    free_shipping_excluded_brand_ids?: string[];
                    free_shipping_excluded_category_ids?: string[];
                  }>(
                    await fetch("/api/admin/marketing/settings", {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        free_shipping_excluded_brand_ids: freeShippingExcludedBrandIds,
                        free_shipping_excluded_category_ids: freeShippingExcludedCategoryIds,
                      }),
                    })
                  );
                  setFreeShippingExcludedBrandIds(
                    Array.isArray(row.free_shipping_excluded_brand_ids)
                      ? row.free_shipping_excluded_brand_ids
                      : []
                  );
                  setFreeShippingExcludedCategoryIds(
                    Array.isArray(row.free_shipping_excluded_category_ids)
                      ? row.free_shipping_excluded_category_ids
                      : []
                  );
                  toast.success("Free shipping exclusions saved");
                  router.refresh();
                } catch (err: unknown) {
                  toast.error(err instanceof Error ? err.message : "Failed");
                } finally {
                  setFreeShippingExclusionsSaving(false);
                }
              }}
            >
              {freeShippingExclusionsSaving ? "Saving…" : "Save exclusions"}
            </button>
          </section>

          <ShippingRatesPanel />

          <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4 max-w-3xl">
            <h2 className="text-lg font-semibold">Cash on Delivery allow list</h2>
            <p className="text-sm text-meta-3">
              COD is available only when every cart item matches at least one selected brand or
              category. Leave both lists empty to disable COD entirely.
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-dark">Allowed brands</label>
                  <input
                    type="search"
                    value={codBrandQuery}
                    onChange={(e) => setCodBrandQuery(e.target.value)}
                    placeholder="Search brands…"
                    className="w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm outline-none focus:border-blue"
                  />
                </div>
                {codAllowedBrandIds.length > 0 ? (
                  <p className="text-xs text-meta-3">{codAllowedBrandIds.length} brand(s) selected</p>
                ) : null}
                <div className="max-h-56 overflow-y-auto rounded-lg border border-gray-3 p-3 space-y-2">
                  {visibleCodBrands.length === 0 ? (
                    <p className="text-sm text-meta-3">No brands match your search.</p>
                  ) : (
                    visibleCodBrands.map((b) => (
                      <label key={b.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={codAllowedBrandIds.includes(b.id)}
                          onChange={() =>
                            setCodAllowedBrandIds((prev) =>
                              prev.includes(b.id) ? prev.filter((id) => id !== b.id) : [...prev, b.id]
                            )
                          }
                        />
                        {b.name}
                      </label>
                    ))
                  )}
                </div>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-dark">Allowed categories</label>
                  <input
                    type="search"
                    value={codCategoryQuery}
                    onChange={(e) => setCodCategoryQuery(e.target.value)}
                    placeholder="Search categories…"
                    className="w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm outline-none focus:border-blue"
                  />
                </div>
                {codAllowedCategoryIds.length > 0 ? (
                  <p className="text-xs text-meta-3">
                    {codAllowedCategoryIds.length} category(s) selected
                  </p>
                ) : null}
                <div className="max-h-56 overflow-y-auto rounded-lg border border-gray-3 p-3 space-y-2">
                  {visibleCodCategories.length === 0 ? (
                    <p className="text-sm text-meta-3">No categories match your search.</p>
                  ) : (
                    visibleCodCategories.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={codAllowedCategoryIds.includes(c.id)}
                          onChange={() =>
                            setCodAllowedCategoryIds((prev) =>
                              prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                            )
                          }
                        />
                        {c.name}
                      </label>
                    ))
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={codSettingsSaving}
              className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              onClick={async () => {
                try {
                  setCodSettingsSaving(true);
                  const row = await j<{
                    cod_allowed_brand_ids?: string[];
                    cod_allowed_category_ids?: string[];
                  }>(
                    await fetch("/api/admin/marketing/settings", {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        cod_allowed_brand_ids: codAllowedBrandIds,
                        cod_allowed_category_ids: codAllowedCategoryIds,
                      }),
                    })
                  );
                  setCodAllowedBrandIds(
                    Array.isArray(row.cod_allowed_brand_ids) ? row.cod_allowed_brand_ids : []
                  );
                  setCodAllowedCategoryIds(
                    Array.isArray(row.cod_allowed_category_ids) ? row.cod_allowed_category_ids : []
                  );
                  toast.success("COD allow list saved");
                  router.refresh();
                } catch (err: unknown) {
                  toast.error(err instanceof Error ? err.message : "Failed");
                } finally {
                  setCodSettingsSaving(false);
                }
              }}
            >
              {codSettingsSaving ? "Saving…" : "Save COD settings"}
            </button>
          </section>

          <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4 max-w-lg">
            <h2 className="text-lg font-semibold">First-visit coupon</h2>
            <p className="text-sm text-meta-3">
              Choose from existing active coupons. Offer is enforced one-time per customer email.
            </p>
            <label className="block">
              <span className="text-sm font-medium">Coupon</span>
              <select
                value={firstVisit}
                onChange={(e) => setFirstVisit(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              >
                <option value="">No first-visit coupon</option>
                {couponOptions}
              </select>
            </label>
            <button
              type="button"
              className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white"
              onClick={async () => {
                try {
                  await j(
                    await fetch("/api/admin/marketing/settings", {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        first_visit_coupon_code: firstVisit.trim() || null,
                      }),
                    })
                  );
                  toast.success("Saved");
                } catch (err: unknown) {
                  toast.error(err instanceof Error ? err.message : "Failed");
                }
              }}
            >
              Save coupon
            </button>
          </section>

          <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4 max-w-3xl">
            <h2 className="text-lg font-semibold">Quick Links pages content</h2>
            <p className="text-sm text-meta-3">
              Edit the title, subtitle, and page body (rich text). Content is stored as HTML and shown
              formatted on About Us, Privacy Policy, Terms &amp; Conditions, Return &amp; Cancellation, FAQ, and
              Contact pages.
            </p>

            <label className="block max-w-sm">
              <span className="text-sm font-medium">Page</span>
              <select
                value={quickLinkPageKey}
                onChange={(e) => {
                  const key = e.target.value as QuickLinkPageAdminKey;
                  setQuickLinkPageKey(key);
                  setQuickLinkTitle(quickLinkPages[key].title);
                  setQuickLinkSubtitle(quickLinkPages[key].subtitle);
                  setQuickLinkContent(quickLinkPages[key].content);
                }}
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              >
                <option value="about">About Us</option>
                <option value="privacy">Privacy Policy</option>
                <option value="terms">Terms &amp; Conditions</option>
                <option value="returns">Return &amp; Cancellation</option>
                <option value="faq">FAQ</option>
                <option value="contact">Contact</option>
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Title</span>
              <input
                value={quickLinkTitle}
                onChange={(e) => setQuickLinkTitle(e.target.value)}
                placeholder={`${quickLinkFieldMap[quickLinkPageKey].label}`}
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Subtitle</span>
              <input
                value={quickLinkSubtitle}
                onChange={(e) => setQuickLinkSubtitle(e.target.value)}
                placeholder="One-line intro below title"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>
            <div className="block">
              <span className="text-sm font-medium">Content</span>
              <QuickLinkHtmlEditor
                editorKey={quickLinkPageKey}
                value={quickLinkContent}
                onChange={setQuickLinkContent}
              />
            </div>
            <button
              type="button"
              disabled={quickLinkSaving}
              className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              onClick={async () => {
                try {
                  setQuickLinkSaving(true);
                  const map = quickLinkFieldMap[quickLinkPageKey];
                  const row = await j<SiteSettingsRow>(
                    await fetch("/api/admin/marketing/settings", {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        [map.title]: quickLinkTitle.trim() || null,
                        [map.subtitle]: quickLinkSubtitle.trim() || null,
                        [map.content]: quickLinkContent.trim() || null,
                      }),
                    })
                  );
                  const next = {
                    title: String((row[map.title] ?? "") as string),
                    subtitle: String((row[map.subtitle] ?? "") as string),
                    content: String((row[map.content] ?? "") as string),
                  };
                  setQuickLinkPages((prev) => ({ ...prev, [quickLinkPageKey]: next }));
                  setQuickLinkTitle(next.title);
                  setQuickLinkSubtitle(next.subtitle);
                  setQuickLinkContent(next.content);
                  toast.success("Page content saved");
                  router.refresh();
                } catch (err: unknown) {
                  toast.error(err instanceof Error ? err.message : "Failed");
                } finally {
                  setQuickLinkSaving(false);
                }
              }}
            >
              {quickLinkSaving ? "Saving…" : "Save page content"}
            </button>
          </section>

          <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4 max-w-2xl">
            <h2 className="text-lg font-semibold">Footer: Help &amp; Support</h2>
            <p className="text-sm text-meta-3">
              Shown in the site footer (Help &amp; Support, Business emails, social icons). Leave any
              field empty and save to use the built-in default for that field.
            </p>
            <label className="block">
              <span className="text-sm font-medium">Section title</span>
              <input
                value={helpSupportTitle}
                onChange={(e) => setHelpSupportTitle(e.target.value)}
                placeholder="Help & Support"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Address</span>
              <textarea
                value={contactAddress}
                onChange={(e) => setContactAddress(e.target.value)}
                rows={3}
                placeholder="Store address"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Phone (display)</span>
              <input
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+91 …"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Email</span>
              <input
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="support@example.com"
                className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
              />
            </label>

            <div className="border-t border-gray-3 pt-4 space-y-3">
              <h3 className="text-sm font-semibold">Business</h3>
              <p className="text-sm text-meta-3">
                Wholesale and retail partnership emails shown in the footer Business column.
              </p>
              <label className="block">
                <span className="text-sm font-medium">Section title</span>
                <input
                  value={businessTitle}
                  onChange={(e) => setBusinessTitle(e.target.value)}
                  placeholder="Business"
                  className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">Wholesale label</span>
                <input
                  value={businessWholesaleLabel}
                  onChange={(e) => setBusinessWholesaleLabel(e.target.value)}
                  placeholder="Wholesale enquiries"
                  className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">Wholesale email</span>
                <input
                  type="email"
                  value={businessWholesaleEmail}
                  onChange={(e) => setBusinessWholesaleEmail(e.target.value)}
                  placeholder="wholesale@example.com"
                  className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">Retail partnerships label</span>
                <input
                  value={businessRetailLabel}
                  onChange={(e) => setBusinessRetailLabel(e.target.value)}
                  placeholder="Retail partnerships"
                  className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium">Retail partnerships email</span>
                <input
                  type="email"
                  value={businessRetailEmail}
                  onChange={(e) => setBusinessRetailEmail(e.target.value)}
                  placeholder="partnerships@example.com"
                  className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="text-sm font-medium">Facebook URL</span>
                <input
                  value={socialFacebook}
                  onChange={(e) => setSocialFacebook(e.target.value)}
                  placeholder="https://…"
                  className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-medium">Twitter / X URL</span>
                <input
                  value={socialTwitter}
                  onChange={(e) => setSocialTwitter(e.target.value)}
                  placeholder="https://…"
                  className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-medium">Instagram URL</span>
                <input
                  value={socialInstagram}
                  onChange={(e) => setSocialInstagram(e.target.value)}
                  placeholder="https://…"
                  className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-sm font-medium">LinkedIn URL</span>
                <input
                  value={socialLinkedIn}
                  onChange={(e) => setSocialLinkedIn(e.target.value)}
                  placeholder="https://…"
                  className="mt-1 w-full rounded-lg border border-gray-3 px-3 py-2 text-sm"
                />
              </label>
            </div>

            <button
              type="button"
              disabled={storefrontSaving}
              className="rounded-lg bg-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
              onClick={async () => {
                try {
                  setStorefrontSaving(true);
                  const row = await j<SiteSettingsRow>(
                    await fetch("/api/admin/marketing/settings", {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        help_support_title: helpSupportTitle.trim() || null,
                        contact_address: contactAddress.trim() || null,
                        contact_phone: contactPhone.trim() || null,
                        contact_email: contactEmail.trim() || null,
                        social_facebook_url: socialFacebook.trim() || null,
                        social_twitter_url: socialTwitter.trim() || null,
                        social_instagram_url: socialInstagram.trim() || null,
                        social_linkedin_url: socialLinkedIn.trim() || null,
                        footer_business_title: businessTitle.trim() || null,
                        footer_business_wholesale_label: businessWholesaleLabel.trim() || null,
                        footer_business_wholesale_email: businessWholesaleEmail.trim() || null,
                        footer_business_retail_label: businessRetailLabel.trim() || null,
                        footer_business_retail_email: businessRetailEmail.trim() || null,
                      }),
                    })
                  );
                  setHelpSupportTitle(row.help_support_title ?? "");
                  setContactAddress(row.contact_address ?? "");
                  setContactPhone(row.contact_phone ?? "");
                  setContactEmail(row.contact_email ?? "");
                  setSocialFacebook(row.social_facebook_url ?? "");
                  setSocialTwitter(row.social_twitter_url ?? "");
                  setSocialInstagram(row.social_instagram_url ?? "");
                  setSocialLinkedIn(row.social_linkedin_url ?? "");
                  setBusinessTitle(row.footer_business_title ?? "");
                  setBusinessWholesaleLabel(row.footer_business_wholesale_label ?? "");
                  setBusinessWholesaleEmail(row.footer_business_wholesale_email ?? "");
                  setBusinessRetailLabel(row.footer_business_retail_label ?? "");
                  setBusinessRetailEmail(row.footer_business_retail_email ?? "");
                  toast.success("Storefront contact saved");
                  router.refresh();
                } catch (err: unknown) {
                  toast.error(err instanceof Error ? err.message : "Failed");
                } finally {
                  setStorefrontSaving(false);
                }
              }}
            >
              {storefrontSaving ? "Saving…" : "Save footer"}
            </button>
          </section>
        </div>
      ) : null}
    </div>
  );
}
