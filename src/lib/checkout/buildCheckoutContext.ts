import { prisma } from "@/lib/prisma";
import { safeSiteMarketingSettingsFindUnique } from "@/lib/db/safeReads";
import { validateCommonEmailProvider } from "@/lib/validateEmai";
import {
  cleanOptionalText,
  cleanText,
  hasSuspiciousInput,
  isUuid,
  normalizeEmail,
  normalizePhone,
} from "@/lib/validation/input";
import {
  assertCustomerCanClaimFlashSales,
  FlashSaleClaimError,
  resolveFlashSaleCart,
  type FlashSaleCartClaim,
} from "@/lib/flashSale/claims";
import {
  couponDiscountFromLines,
  couponTimingError,
  couponUsageErrors,
  fetchCouponForCart,
} from "@/lib/coupons/cartCoupon";
import { SITE_MARKETING_SETTINGS_ID } from "@/lib/marketing/siteSettingsId";
import { getSiteBaseUrl } from "@/lib/siteUrl";
import { orderShippingInrFromLines, PRODUCT_SHIPPING_SELECT, resolveProductShipping } from "@/lib/checkout/orderShipping";
import {
  getFreeShippingExcludedBrandIds,
  getFreeShippingExcludedCategoryIds,
  getFreeShippingThresholdInr,
} from "@/lib/marketing/freeShipping";
import { generatePasswordSetupSecret, PASSWORD_SETUP_TTL_MS } from "@/lib/auth/passwordSetupToken";
import { isSyntheticPhoneSignupEmail } from "@/lib/auth/signupIdentifier";
import { assertMaxOrderQuantities } from "@/lib/cart/maxOrderQuantity";
import bcrypt from "bcrypt";
import { validateShippingAddress } from "@/lib/validation/address";
import { assertCartItemsInStock } from "@/lib/inventory/cartStock";

type CheckoutItem = {
  productId: string;
  quantity: number;
};

type SessionLike = {
  sub?: string | null;
  email?: string | null;
} | null;

export type CheckoutContext = {
  checkoutUserId: string | null;
  /** Email entered on the checkout form. */
  checkoutEmail: string;
  /** Registered account email when signed in (may differ from checkout form). */
  accountEmail: string | null;
  checkoutLinkedAs: "session" | "existing_customer" | "new_customer";
  newAccountPasswordSetup: { setupUrl: string } | null;
  lineItems: {
    productId: string;
    productName: string;
    sku: string | null;
    unitPrice: number;
    quantity: number;
    subtotal: number;
    shippingPerUnit: number;
    freeShipping?: boolean;
  }[];
  coupon: { id: string; code: string } | null;
  /** Limited flash-sale units in this cart, fixed when the cart was priced. */
  flashClaims?: FlashSaleCartClaim[];
  shipping: number;
  subtotal: number;
  discount: number;
  total: number;
  address: {
    full_name: string;
    phone: string;
    email: string;
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    postal_code: string;
    country: string;
  };
  isGift: boolean;
  giftMessage: string | null;
};

export async function buildCheckoutContext(input: {
  body: Record<string, unknown>;
  session: SessionLike;
}) {
  const { body, session } = input;
  const items = (Array.isArray(body.items) ? body.items : []) as CheckoutItem[];
  const address = (body.address ?? {}) as Record<string, unknown>;
  const isGift = Boolean(body.isGift);
  const giftMessage = cleanOptionalText(body.giftMessage, 500);
  const email = normalizeEmail(address.email);
  const couponCode = cleanText(body.couponCode, 80);

  if (items.length === 0) throw new Error("CART_EMPTY");

  const addressValidated = validateShippingAddress(address as Record<string, unknown>);
  if (!addressValidated.ok) throw new Error(addressValidated.error);

  if (!email) throw new Error("ADDRESS_INCOMPLETE");
  if (!validateCommonEmailProvider(email)) {
    throw new Error("EMAIL_PROVIDER_INVALID");
  }
  if (hasSuspiciousInput(email)) throw new Error("INVALID_INPUT");

  const {
    full_name,
    phone,
    line1,
    line2,
    city,
    state,
    postal_code,
    country,
  } = addressValidated.address;

  if (couponCode && hasSuspiciousInput(couponCode)) {
    throw new Error("INVALID_INPUT");
  }

  const productIds = items.map((i) => i.productId);
  const dbProducts = await prisma.products.findMany({
    where: { id: { in: productIds }, is_active: true },
    select: {
      id: true,
      name: true,
      sku: true,
      base_price: true,
      discounted_price: true,
      ...PRODUCT_SHIPPING_SELECT,
      max_order_quantity: true,
      category_id: true,
      brand_id: true,
    },
  });
  const productMap = new Map(dbProducts.map((p) => [p.id, p]));
  for (const item of items) {
    if (!isUuid(String(item.productId ?? "")) || !productMap.has(item.productId)) {
      throw new Error("INVALID_ITEMS");
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new Error("INVALID_QUANTITY");
    }
  }
  assertMaxOrderQuantities(items, productMap);

  let checkoutUserId: string | null = null;
  let checkoutEmail = email;
  let accountEmail: string | null = null;
  let checkoutLinkedAs: "session" | "existing_customer" | "new_customer";

  const guestCheckoutRequested = body.guestCheckout === true || body.guestCheckout === "true";
  let sessionEmailNorm = "";
  if (session?.sub) {
    const sessionCustomer = await prisma.customers.findUnique({
      where: { id: session.sub },
      select: { email: true },
    });
    if (sessionCustomer?.email && !isSyntheticPhoneSignupEmail(sessionCustomer.email)) {
      sessionEmailNorm = normalizeEmail(sessionCustomer.email);
    }
  }
  const emailMismatch =
    Boolean(session?.sub) && sessionEmailNorm.length > 0 && sessionEmailNorm !== email;
  // Logged-out checkout (and signed-in checkout with a different email) attaches to the form email.
  const guestCheckout = guestCheckoutRequested || emailMismatch || !session?.sub;

  if (!guestCheckout && session?.sub) {
    checkoutLinkedAs = "session";
    checkoutUserId = session.sub;
    const registered = await prisma.customers.findUnique({
      where: { id: session.sub },
      select: { email: true },
    });
    const registeredEmail = registered?.email ?? null;
    if (registeredEmail && !isSyntheticPhoneSignupEmail(registeredEmail)) {
      accountEmail = normalizeEmail(registeredEmail);
    }
  } else {
    checkoutLinkedAs = "existing_customer";
  }

  let newAccountPasswordSetup: { setupUrl: string } | null = null;
  if (!checkoutUserId) {
    const existingUser = await prisma.customers.findUnique({
      where: { email },
      select: { id: true, email: true },
    });
    if (existingUser) {
      checkoutUserId = existingUser.id;
      checkoutEmail = existingUser.email;
      checkoutLinkedAs = "existing_customer";
    } else {
      checkoutLinkedAs = "new_customer";
      const { raw: autoAccountSecret } = generatePasswordSetupSecret();
      const randomPasswordHash = await bcrypt.hash(autoAccountSecret, 12);
      const createdUser = await prisma.customers.create({
        data: {
          email,
          password_hash: randomPasswordHash,
          name: full_name || null,
          phone: phone || null,
          is_active: true,
        },
        select: { id: true, email: true },
      });
      checkoutUserId = createdUser.id;
      checkoutEmail = createdUser.email;

      // Password-setup link is best-effort. If this fails (for example missing migration on an
      // environment), do not block paid order creation.
      try {
        const { raw: setupRaw, token_hash } = generatePasswordSetupSecret();
        await prisma.customer_password_setup_tokens.deleteMany({
          where: { customer_id: createdUser.id, used_at: null },
        });
        await prisma.customer_password_setup_tokens.create({
          data: {
            customer_id: createdUser.id,
            token_hash,
            expires_at: new Date(Date.now() + PASSWORD_SETUP_TTL_MS),
          },
        });
        newAccountPasswordSetup = {
          setupUrl: `${getSiteBaseUrl()}/set-password?token=${encodeURIComponent(setupRaw)}`,
        };
      } catch (tokenErr) {
        console.error(
          "[checkout-context] password setup token failed (run prisma migrate deploy?)",
          tokenErr
        );
      }
    }
  }

  const coupon = couponCode ? await fetchCouponForCart(couponCode) : null;
  const flashCart = await resolveFlashSaleCart(
    items.map((i) => ({ productId: i.productId, quantity: i.quantity }))
  );
  if (!flashCart.ok) {
    throw new FlashSaleClaimError(flashCart.error);
  }
  if (!checkoutUserId) {
    throw new Error("Customer account is required");
  }
  await assertCustomerCanClaimFlashSales({ customerId: checkoutUserId, phone }, flashCart.claims);

  const lineItems = items.map((i) => {
    const p = productMap.get(i.productId)!;
    const unit =
      flashCart.unitPrices.get(p.id) ?? Number(p.discounted_price ?? p.base_price);
    return {
      productId: p.id,
      productName: p.name,
      sku: p.sku ?? null,
      unitPrice: unit,
      quantity: i.quantity,
      subtotal: unit * i.quantity,
      ...resolveProductShipping(p),
      brandId: p.brand_id,
      categoryId: p.category_id,
    };
  });

  // Validate product-level inventory before creating a payment order so users do not pay for
  // items that cannot be reserved/confirmed later.
  await assertCartItemsInStock(
    lineItems.map((li) => ({ productId: li.productId, quantity: li.quantity })),
    new Map(lineItems.map((li) => [li.productId, li.productName]))
  );

  const subtotal = lineItems.reduce((s, li) => s + li.subtotal, 0);
  let discount = 0;

  if (coupon) {
    const now = new Date();
    const timeErr = couponTimingError(coupon, now);
    if (timeErr) throw new Error(timeErr);
    const couponLines = lineItems.map((li) => {
      const p = productMap.get(li.productId)!;
      return {
        productId: p.id,
        categoryId: p.category_id,
        brandId: p.brand_id,
        subtotal: li.subtotal,
      };
    });
    const { discount: scopedDiscount, error: discountErr } = couponDiscountFromLines(
      couponLines,
      coupon
    );
    if (discountErr) throw new Error(discountErr);
    const usageErr = await couponUsageErrors(coupon, checkoutUserId);
    if (usageErr) throw new Error(usageErr);

    if (checkoutUserId) {
      const settings = await safeSiteMarketingSettingsFindUnique({
        where: { id: SITE_MARKETING_SETTINGS_ID },
        select: { first_visit_coupon_code: true },
      });
      const firstVisitCode = (settings?.first_visit_coupon_code ?? "").trim().toUpperCase();
      if (firstVisitCode && coupon.code.toUpperCase() === firstVisitCode) {
        const usedFirstVisit = await prisma.coupon_usages.count({
          where: { coupon_id: coupon.id, customer_id: checkoutUserId },
        });
        if (usedFirstVisit > 0) {
          throw new Error("First-visit offer already used for this email");
        }
      }
    }

    discount = scopedDiscount;
  }

  const [freeShippingThresholdInr, freeShippingExcludedBrandIds, freeShippingExcludedCategoryIds] =
    await Promise.all([
    getFreeShippingThresholdInr(),
    getFreeShippingExcludedBrandIds(),
    getFreeShippingExcludedCategoryIds(),
  ]);
  const shipping = orderShippingInrFromLines({
    subtotalBeforeDiscount: subtotal,
    lines: lineItems.map((li) => ({
      quantity: li.quantity,
      shippingPerUnit: li.shippingPerUnit,
      freeShipping: li.freeShipping,
      lineSubtotal: li.subtotal,
      brandId: li.brandId,
      categoryId: li.categoryId,
    })),
    freeShippingThresholdInr,
    freeShippingExcludedBrandIds,
    freeShippingExcludedCategoryIds,
  });
  const total = Math.max(0, subtotal - discount) + shipping;

  return {
    checkoutUserId,
    checkoutEmail,
    accountEmail,
    checkoutLinkedAs,
    newAccountPasswordSetup,
    lineItems,
    coupon: coupon ? { id: coupon.id, code: coupon.code } : null,
    flashClaims: flashCart.claims,
    shipping,
    subtotal,
    discount,
    total,
    address: { full_name, phone, email, line1, line2, city, state, postal_code, country },
    isGift,
    giftMessage,
  } satisfies CheckoutContext;
}
