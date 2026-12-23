import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { API_BASE, api } from "../lib/api";
import { cls, fdt, fm, rawNum, titleCase } from "../lib/format";
import {
  Badge,
  Button,
  Icon,
  Input,
  Modal,
  Spinner,
  Thumb,
  toast,
} from "../components/ui";

/*
 * Product image URLs may come back as bare backend paths ("/uploads/…").
 * An <img> resolves those against the storefront's own origin, which 404s —
 * prefix them with the API host so they actually load.
 */
function resolveImg(src?: string | null): string | null {
  const s = (src || "").trim();
  if (!s) return null;
  if (/^\/(?!\/)/.test(s)) return `${API_BASE}${s}`;
  return s;
}

/*
 * Storefront image with an intentional loading shimmer and a designed
 * fallback tile (the product's initial on an accent wash) — so a missing
 * or broken photo never renders as an empty box or a broken-image icon.
 */
function StoreImage({
  src,
  alt,
  className,
  imgClassName,
  accent,
  label,
  fallbackClass = "text-5xl",
}: {
  src?: string | null;
  alt?: string;
  /** Sizing classes for the tile, e.g. "h-40 w-full" or "aspect-square w-full". */
  className?: string;
  /** Extra classes for the <img> itself (e.g. hover zoom). */
  imgClassName?: string;
  /** Accent colour used to tint the fallback tile. */
  accent?: string;
  /** Name used for the fallback tile's initial. */
  label?: string;
  /** Font-size class for the fallback initial. */
  fallbackClass?: string;
}) {
  const resolved = resolveImg(src);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  // Reset bookkeeping when the source changes (gallery switching, variants).
  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [resolved]);

  const broken = !resolved || failed;
  const initial = (label || "").trim().charAt(0).toUpperCase() || "*";
  const tint = accent || "#b45309";

  return (
    <div className={cls("relative overflow-hidden bg-cream-100", className)}>
      {broken ? (
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{ background: `linear-gradient(135deg, ${tint}26, ${tint}59)` }}
        >
          <span
            className={cls("select-none font-display font-black leading-none", fallbackClass)}
            style={{ color: tint, opacity: 0.8 }}
          >
            {initial}
          </span>
        </div>
      ) : (
        <>
          {!loaded && (
            <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-cream-100 via-cream-200/70 to-brand-50" />
          )}
          <img
            src={resolved || undefined}
            alt={alt || ""}
            loading="lazy"
            onLoad={() => setLoaded(true)}
            onError={() => {
              setFailed(true);
              setLoaded(false);
            }}
            className={cls("absolute inset-0 h-full w-full object-cover", imgClassName)}
          />
        </>
      )}
    </div>
  );
}

interface StorefrontCategory {
  id: string;
  name: string;
}

interface StorefrontVariant {
  id: string;
  name: string;
  sellingPrice: string | null;
  stockStatus: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
  options?: Array<{ name: string; value: string }>;
}

interface StorefrontOption {
  name: string;
  values: string[];
}

interface StorefrontProduct {
  id: string;
  name: string;
  description: string | null;
  price: string;
  shippingWeightKg?: string | number | null;
  shipbubbleCategoryId?: number | null;
  shipbubbleBoxSizeId?: number | null;
  discountPrice: string | null;
  coverImageUrl: string | null;
  images: string[];
  category: StorefrontCategory | null;
  unit: { id: string; name: string } | null;
  options?: StorefrontOption[];
  variants: StorefrontVariant[];
  stockStatus: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
}

interface DeliveryOption {
  id: string;
  name: string;
  kind: "PICKUP" | "DELIVERY";
  provider?: "MANUAL" | "SHIPBUBBLE";
  description: string | null;
  baseFee: string;
  isActive?: boolean;
  pickupLocationId?: string | null;
  pickupAddressText?: string | null;
  pickupAddress?: string | null;
  pickupInstructions?: string | null;
  pickupHours?: string | null;
  pickupLocation?: { id: string; name: string; address: string } | null;
}

interface StorefrontCampaign {
  bannerTitle?: string | null;
  bannerSubtitle?: string | null;
  ctaLabel?: string | null;
  name?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
}

interface AnnouncementBar {
  enabled: boolean;
  text: string;
}

interface StorefrontResponse {
  storeName: string;
  subdomain: string;
  template: string;
  tagline: string | null;
  heroTitle: string | null;
  heroSubtitle: string | null;
  accentColor: string;
  whatsappButtonEnabled: boolean;
  whatsappNumber: string | null;
  showPoweredByBadge: boolean;
  ga4MeasurementId: string | null;

  socialLinks: {
    instagram: string | null;
    facebook: string | null;
    tiktok: string | null;
  };

  campaign: StorefrontCampaign | null;

  /*
   * Store's active fulfilment choices (PICKUP / DELIVERY, flat base fee).
   * May not exist on older backend deployments — read defensively.
   */
  deliveryOptions?: DeliveryOption[];
  marketplaceCommission?: { feePayer: "CUSTOMER" | "MERCHANT"; rateBasisPoints: number };

  /*
   * IMPORTANT: these two may not exist on older backend deployments,
   * same as availablePaymentMethods below — read defensively.
   */
  logoUrl?: string | null;
  announcementBar?: AnnouncementBar | null;

  /*
   * IMPORTANT:
   * This property may not exist on older backend deployments.
   */
  availablePaymentMethods?: Array<"flutterwave" | "bank_transfer">;
}

interface StorefrontProductsResponse {
  items: StorefrontProduct[];
  nextCursor: string | null;
  total: number;
  message?: string;
}

interface BankDetails {
  bankName: string;
  accountName: string;
  accountNumber: string;
  reference: string;
}

interface PublicOrderView {
  id: string;
  status:
    | "PENDING"
    | "AWAITING_PAYMENT"
    | "PAID"
    | "SHIPPED"
    | "CANCELLED"
    | "REFUNDED"
    | "FAILED";
  paymentProvider: "flutterwave" | "bank_transfer";
  paymentReference: string;
  bankDetails: BankDetails | null;
  fulfillmentStatus?: string | null;
  fulfillment?: {
    status?: string | null;
    courierName?: string | null;
    courierPhone?: string | null;
    shipmentReference?: string | null;
    trackingUrl?: string | null;
    history?: Array<{ id?: string; status?: string; note?: string | null; createdAt?: string; at?: string }>;
    statusHistory?: Array<{ id?: string; status?: string; note?: string | null; createdAt?: string; at?: string }>;
    events?: Array<{ id?: string; status?: string; note?: string | null; createdAt?: string; at?: string; courierName?: string | null; shipmentReference?: string | null }>;
  } | null;
  fulfillmentHistory?: Array<{ id?: string; status?: string; note?: string | null; createdAt?: string; at?: string }>;
  fulfillmentStatusHistory?: Array<{ id?: string; status?: string; note?: string | null; createdAt?: string; at?: string }>;
  delivery?: { optionName?: string | null; kind?: string | null; pickupAddressText?: string | null; address?: string | null; city?: string | null; state?: string | null; fee?: string | null } | null;
}

interface CartLine {
  key: string;
  productId: string;
  variantId?: string;
  name: string;
  variantName?: string;
  price: number;
  originalPrice?: number;
  shippingWeightKg?: number | null;
  shipbubbleCategoryId?: number | null;
  shipbubbleBoxSizeId?: number | null;
  qty: number;
  image?: string;
  stockStatus: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
}

type PaymentMethod = "flutterwave" | "bank_transfer";
type TemplateSlug = "classic" | "modern" | "bold";

const DEFAULT_CURRENCY = "NGN";

/*
 * ------------------------------------------------------------
 * Template selection
 * ------------------------------------------------------------
 *
 * The backend stores the storefront template as an UPPERCASE enum
 * (CLASSIC / MODERN / BOLD — exactly what the dashboard's template
 * dropdown writes), so matching has to be case-insensitive and
 * keyword-based, not an exact slug comparison. Legacy seeded slugs
 * ("modern-grid", "minimal-boutique") are aliased too. Anything
 * unknown falls back to "classic" so old stores still render.
 */
function normalizeTemplate(slug?: string | null): TemplateSlug {
  const s = (slug ?? "").trim().toLowerCase().replace(/[_\s]+/g, "-");
  if (s.includes("modern")) return "modern";
  if (s.includes("bold") || s.includes("boutique")) return "bold";
  return "classic";
}

const TEMPLATE_TOKENS: Record<
  TemplateSlug,
  {
    pageBg: string;
    headerBg: string;
    headerText: string;
    headerBorder: string;
    logoBoxRadius: string;
    cardRadius: string;
    cardBorder: string;
    cardShadow: string;
    thumbRadius: string;
    ctaRadius: string;
    ctaCase: string;
    chipStyle: (active: boolean) => string;
    gridCols: string;
    gridGap: string;
    heroAlign: string;
    heroEyebrowCase: string;
    heroTitleClass: string;
    heroWrap: string;
    heroFrame: string;
    heroImgRadius: string;
    ctaHover: string;
    footerBg: string;
    footerText: string;
    footerBorder: string;
    productNameClass: string;
  }
> = {
  classic: {
    pageBg: "bg-cream-50",
    headerBg: "bg-white/90 backdrop-blur",
    headerText: "text-ink-900",
    headerBorder: "border-cream-200",
    logoBoxRadius: "rounded-xl",
    cardRadius: "rounded-2xl",
    cardBorder: "",
    cardShadow: "hover:-translate-y-0.5 hover:shadow-md",
    thumbRadius: "",
    ctaRadius: "rounded-lg",
    ctaCase: "uppercase tracking-wide",
    chipStyle: (active) => cls("chip", active && "chip-on"),
    gridCols: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
    gridGap: "gap-4",
    heroAlign: "text-left",
    heroEyebrowCase: "uppercase tracking-[0.16em]",
    heroTitleClass: "font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl",
    heroWrap: "max-w-2xl",
    heroFrame:
      "rounded-[1.4rem] border border-cream-200 bg-white p-2 shadow-2xl shadow-ink-900/10",
    heroImgRadius: "rounded-2xl",
    ctaHover: "hover:brightness-95",
    footerBg: "bg-white",
    footerText: "text-ink-900",
    footerBorder: "border-cream-200",
    productNameClass: "text-sm font-bold",
  },
  "modern": {
    pageBg: "bg-white",
    headerBg: "bg-ink-900",
    headerText: "text-white",
    headerBorder: "border-ink-800",
    logoBoxRadius: "rounded-none",
    cardRadius: "rounded-none",
    cardBorder: "border border-ink-100",
    cardShadow: "hover:shadow-lg",
    thumbRadius: "rounded-none",
    ctaRadius: "rounded-none",
    ctaCase: "uppercase tracking-[0.1em]",
    chipStyle: (active) =>
      cls(
        "rounded-none border px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wide transition-colors",
        active
          ? "border-ink-900 bg-ink-900 text-white"
          : "border-ink-200 text-ink-500 hover:border-ink-900"
      ),
    gridCols: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
    gridGap: "gap-3",
    heroAlign: "text-left",
    heroEyebrowCase: "uppercase tracking-[0.25em]",
    heroTitleClass:
      "font-display text-5xl font-black uppercase leading-[0.95] tracking-tight sm:text-7xl",
    heroWrap: "max-w-3xl",
    heroFrame: "rounded-none border border-white/15 bg-white/5 p-1.5 backdrop-blur",
    heroImgRadius: "rounded-sm",
    ctaHover: "hover:brightness-110",
    footerBg: "bg-ink-900",
    footerText: "text-white",
    footerBorder: "border-ink-800",
    productNameClass: "text-xs font-extrabold uppercase tracking-wide",
  },
  "bold": {
    pageBg: "bg-white",
    headerBg: "bg-white",
    headerText: "text-ink-900",
    headerBorder: "border-b-2 border-ink-900",
    logoBoxRadius: "rounded-none",
    cardRadius: "rounded-none",
    cardBorder: "border-2 border-ink-900",
    cardShadow:
      "shadow-[5px_5px_0_0_#111827] hover:shadow-[8px_8px_0_0_#111827] hover:-translate-y-0.5",
    thumbRadius: "rounded-none",
    ctaRadius: "rounded-none",
    ctaCase: "uppercase tracking-wide",
    chipStyle: (active) =>
      cls(
        "border-2 px-3.5 py-1.5 text-xs font-black uppercase tracking-wide transition-all",
        active
          ? "border-ink-900 bg-ink-900 text-white shadow-[3px_3px_0_0_#111827]"
          : "border-ink-200 bg-white text-ink-600 shadow-[3px_3px_0_0_rgba(17,24,39,0.15)] hover:border-ink-900"
      ),
    gridCols: "grid-cols-2 lg:grid-cols-3",
    gridGap: "gap-5 sm:gap-6",
    heroAlign: "text-left",
    heroEyebrowCase: "uppercase tracking-[0.2em]",
    heroTitleClass:
      "font-display text-5xl font-black uppercase leading-[0.95] tracking-tight sm:text-6xl lg:text-7xl",
    heroWrap: "max-w-2xl",
    heroFrame:
      "rounded-none border-2 border-white bg-white p-2 shadow-[12px_12px_0_0_#111827]",
    heroImgRadius: "rounded-none",
    ctaHover: "hover:brightness-95",
    footerBg: "bg-ink-900",
    footerText: "text-white",
    footerBorder: "border-ink-800",
    productNameClass: "text-sm font-black uppercase tracking-wide",
  },
};

/*
 * ------------------------------------------------------------
 * Payment-method normalization
 * ------------------------------------------------------------
 *
 * This is the important fix.
 *
 * We distinguish between:
 *
 * 1. availablePaymentMethods exists and is []
 *    -> backend explicitly says no methods.
 *
 * 2. availablePaymentMethods does not exist
 *    -> older backend contract/deployment.
 *
 * In case #2 we keep Flutterwave visible because Flutterwave is the
 * established Brikoh online checkout provider.
 *
 * The backend remains the final authority when checkout runs.
 */
function normalizePaymentMethods(response: any): PaymentMethod[] {
  const source =
    response?.availablePaymentMethods !== undefined ? response : response?.data;

  const fieldExists =
    source && Object.prototype.hasOwnProperty.call(source, "availablePaymentMethods");

  if (fieldExists) {
    if (!Array.isArray(source.availablePaymentMethods)) return [];
    return source.availablePaymentMethods.filter(
      (method: any): method is PaymentMethod =>
        method === "flutterwave" || method === "bank_transfer"
    );
  }

  // Backwards compatibility: expose Flutterwave instead of silently hiding checkout.
  return [];
}

function paymentAttemptId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function checkoutErrorMessage(e: any): string {
  const code = e?.code || e?.body?.error?.code || e?.body?.code;

  const map: Record<string, string> = {
    VALIDATION_ERROR: "Please check your details and make sure everything is valid.",
    VARIANT_REQUIRED: "Please pick an option for that item.",
    VARIANT_NOT_FOUND: "That option isn't available anymore.",
    STORE_NOT_FOUND: "This store isn't available right now.",
    STORE_NOT_CONFIGURED: "This store isn't set up to take orders yet.",
    PRODUCT_UNAVAILABLE: "Something in your basket is no longer available.",
    INSUFFICIENT_STOCK: "One of your items just sold out — check your basket and try again.",
    DISCOUNT_UNAVAILABLE: "That discount code isn't active right now.",
    DISCOUNT_NOT_FOUND: "That discount code doesn't exist for this store.",
    PAYMENT_NOT_CONFIGURED: "This store hasn't configured Flutterwave payments yet.",
    PAYMENT_PROVIDER_ERROR: "Payment couldn't be started — please try again.",
    MERCHANT_PAYMENT_ACCOUNT_REQUIRED: "The seller needs to complete bank setup before accepting online payments.",
    MARKETPLACE_PAYMENTS_DISABLED: "Online payments are temporarily unavailable.",
    IDEMPOTENCY_KEY_REQUIRED: "The payment attempt could not be identified. Please try again.",
    SHIPBUBBLE_ADDRESS_VALIDATION_UNAVAILABLE: "Address validation is temporarily unavailable. Try again or choose manual delivery or pickup.",
    BANK_ACCOUNT_NOT_CONFIGURED: "This store hasn't configured bank-transfer payments yet.",
    INVALID_PAYMENT_METHOD: "This payment method isn't available for this store.",
    SHIPBUBBLE_PICKUP_ADDRESS_INVALID: "The seller needs to correct the store's Main Branch pickup address. Choose manual delivery or pickup for now.",
    SHIPBUBBLE_CUSTOMER_ADDRESS_INVALID: "Check the delivery street, city, state and phone, then update the address to request rates again.",
    SHIPBUBBLE_NO_RATES: "No Shipbubble couriers are available for this route. Choose manual delivery or pickup.",
    SHIPPING_WEIGHT_REQUIRED: "Live courier rates aren't available because a product is missing its shipping weight. Choose manual delivery or pickup.",
    SHIPBUBBLE_PRODUCT_DETAILS_REQUIRED: "Live courier rates aren't available because a product is missing its Shipbubble details. Choose manual delivery or pickup.",
    SHIPBUBBLE_MIXED_CATEGORIES: "This cart contains different Shipbubble categories. Choose manual delivery or pickup.",
    SHIPBUBBLE_UNAVAILABLE: "Shipbubble is temporarily unavailable. Choose manual delivery or pickup, or try again later.",
    SHIPBUBBLE_RATES_FAILED: "Shipbubble couldn't return rates for this route. Choose manual delivery or pickup, or try again later.",
    SHIPBUBBLE_QUOTE_EXPIRED: "These courier prices expired. Fresh rates are loading; choose a courier again.",
    SHIPBUBBLE_QUOTE_MISMATCH: "The cart or delivery details changed. Fresh rates are loading; choose a courier again.",
    SHIPBUBBLE_RATE_NOT_FOUND: "That courier price is no longer available. Fresh rates are loading; choose a courier again.",
    ORDER_ALREADY_PAID: "This order has already been paid.",
    ORDER_NOT_PENDING: "This order can no longer be marked as awaiting payment.",
    ORDER_NOT_FOUND: "We couldn't find that order.",
    RATE_LIMITED: "Too many attempts — please wait a moment and try again.",
    ORDER_LIMIT_REACHED: "You have reached your plan's order limit for this billing period.",
  };

  if (e?.status === 429 || code === "RATE_LIMITED") return map.RATE_LIMITED;

  return map[code] || e?.message || "Checkout failed — please try again.";
}

function isAvailableStatus(status?: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK") {
  return status === "IN_STOCK" || status === "LOW_STOCK";
}

function stockLabel(status?: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK") {
  if (status === "OUT_OF_STOCK") return "Out";
  if (status === "LOW_STOCK") return "Low";
  return "In stock";
}

/* ----------------------------------------------------------
 * Product detail view — shown at #/s/:subdomain/p/:productId
 * Reuses the parent's `add()` so cart + checkout keep working.
 * ---------------------------------------------------------- */
function ProductDetail({
  product,
  accent,
  currency,
  onAdd,
  onBack,
}: {
  product: StorefrontProduct;
  accent: string;
  currency: string;
  onAdd: (p: StorefrontProduct, v?: StorefrontVariant) => void;
  onBack: () => void;
}) {
  const hasVariants = product.variants?.length > 0;
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    hasVariants ? (product.variants[0]?.id ?? null) : null
  );
  const [qty, setQty] = useState(1);

  const selectedVariant = hasVariants
    ? product.variants.find((v) => v.id === selectedVariantId)
    : undefined;

  const stock = selectedVariant ? selectedVariant.stockStatus : product.stockStatus;
  const out = stock === "OUT_OF_STOCK";
  const low = stock === "LOW_STOCK";

  const price = rawNum(
    selectedVariant?.sellingPrice ?? product.discountPrice ?? product.price
  );
  const original = rawNum(product.price);

  const images = product.images?.length
    ? product.images
    : product.coverImageUrl
    ? [product.coverImageUrl]
    : [];
  const [activeImg, setActiveImg] = useState(images[0] || "");

  const handleAdd = () => {
    if (out) return;
    if (hasVariants && !selectedVariant) return;
    for (let i = 0; i < qty; i++) onAdd(product, selectedVariant);
  };

  return (
    <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <button
        onClick={onBack}
        className="anim-rise mb-6 inline-flex items-center gap-1.5 text-sm font-bold text-ink-500 transition-colors hover:text-ink-900"
      >
        <Icon name="chevronLeft" size={16} />
        Back to shop
      </button>

      <div className="anim-rise grid gap-8 lg:grid-cols-2 lg:gap-12">
        {/* Gallery */}
        <div>
          <div className="group relative overflow-hidden rounded-3xl border border-cream-200 bg-white shadow-[0_20px_60px_-24px_rgba(20,15,10,0.18)]">
            <div
              className="pointer-events-none absolute -inset-10 -z-10 opacity-[0.08] blur-2xl"
              style={{ background: accent }}
            />
            <StoreImage
              src={activeImg}
              alt={product.name}
              label={product.name}
              accent={accent}
              className="aspect-square w-full"
              imgClassName="transition-transform duration-700 group-hover:scale-[1.03]"
              fallbackClass="text-6xl"
            />
          </div>
          {images.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {images.map((img, i) => (
                <button
                  key={i}
                  onClick={() => setActiveImg(img)}
                  className={cls(
                    "h-16 w-16 shrink-0 cursor-pointer overflow-hidden rounded-xl border-2 bg-white transition-all duration-200",
                    activeImg === img
                      ? "shadow-md"
                      : "border-cream-200 opacity-70 hover:opacity-100 hover:border-ink-300"
                  )}
                  style={activeImg === img ? { borderColor: accent } : undefined}
                >
                  <StoreImage src={img} alt="" label={product.name} accent={accent} className="h-full w-full" fallbackClass="text-base" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Info */}
        <div>
          {product.category?.name && (
            <p
              className="text-xs font-extrabold uppercase tracking-[0.16em]"
              style={{ color: accent }}
            >
              {product.category.name}
            </p>
          )}

          <h1 className="mt-1.5 font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {product.name}
          </h1>

          <div className="mt-4 flex items-baseline gap-2.5">
            <span className="text-3xl font-extrabold tabular-nums" style={{ color: accent }}>
              {fm(price, currency)}
            </span>
            {product.discountPrice != null && (
              <span className="text-sm font-semibold text-ink-300 line-through">
                {fm(original, currency)}
              </span>
            )}
          </div>

          <div className="mt-4">
            {out ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-100 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-ink-600">
                <span className="h-1.5 w-1.5 rounded-full bg-ink-400" />
                Sold out
              </span>
            ) : low ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-amber-700">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Low stock
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf-50 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-leaf-700">
                <span className="h-1.5 w-1.5 rounded-full bg-leaf-500" />
                In stock
              </span>
            )}
          </div>

          {hasVariants && (
            <div className="mt-6">
              <p className="text-sm font-extrabold">Select option</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {product.variants.map((v) => {
                  const vOut = v.stockStatus === "OUT_OF_STOCK";
                  const active = selectedVariantId === v.id;
                  return (
                    <button
                      key={v.id}
                      disabled={vOut}
                      onClick={() => setSelectedVariantId(v.id)}
                      className={cls(
                        "rounded-xl border-2 px-4 py-2.5 text-sm font-bold transition-all duration-150",
                        active
                          ? "text-white shadow-md"
                          : "border-cream-300 text-ink-600 hover:border-ink-900",
                        vOut && "cursor-not-allowed opacity-40"
                      )}
                      style={active ? { background: accent, borderColor: accent } : undefined}
                    >
                      {v.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-7 flex items-center gap-3">
            <div className="flex items-center rounded-xl border border-cream-300 bg-white">
              <button
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="px-3.5 py-2.5 text-lg font-bold text-ink-500 transition-colors hover:text-ink-900"
                aria-label="Decrease quantity"
              >
                −
              </button>
              <span className="w-10 text-center font-bold tabular-nums">{qty}</span>
              <button
                onClick={() => setQty((q) => Math.min(9999, q + 1))}
                className="px-3.5 py-2.5 text-lg font-bold text-ink-500 transition-colors hover:text-ink-900"
                aria-label="Increase quantity"
              >
                +
              </button>
            </div>

            <button
              onClick={handleAdd}
              disabled={out}
              className="relative flex flex-1 items-center justify-center gap-2 overflow-hidden rounded-xl py-3.5 text-[15px] font-extrabold text-white shadow-lg transition-all active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-50"
              style={{ background: accent, boxShadow: `0 14px 30px -12px ${accent}` }}
            >
              <Icon name="cart" size={17} />
              {out ? "Sold out" : "Add to cart"}
            </button>
          </div>

          {product.description && (
            <div className="mt-8 border-t border-cream-200 pt-6">
              <p className="text-xs font-extrabold uppercase tracking-wide text-ink-400">
                Details
              </p>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-600">
                {product.description}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default function StoreView() {
  const { subdomain = "", productId } = useParams();
  const navigate = useNavigate();

  const [store, setStore] = useState<{ name: string; subdomain: string } | null>(null);
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [categories, setCategories] = useState<StorefrontCategory[]>([]);
  const [campaign, setCampaign] = useState<StorefrontCampaign | null>(null);

  const [settings, setSettings] = useState<{
    template?: string;
    tagline?: string | null;
    heroTitle?: string | null;
    heroSubtitle?: string | null;
    accentColor?: string;
    logoUrl?: string | null;
    announcementBar?: AnnouncementBar | null;
    whatsappButtonEnabled?: boolean;
    whatsappNumber?: string | null;
    showPoweredByBadge?: boolean;
    ga4MeasurementId?: string | null;
    socialLinks?: {
      instagram?: string | null;
      facebook?: string | null;
      tiktok?: string | null;
    };
  }>({});

  const [availablePaymentMethods, setAvailablePaymentMethods] = useState<PaymentMethod[]>([]);
  const [commission, setCommission] = useState<StorefrontResponse["marketplaceCommission"]>();
  const paymentAttempt = useRef<{ payload: string; key: string } | null>(null);
  const [deliveryOptions, setDeliveryOptions] = useState<DeliveryOption[]>([]);
  const [deliveryOptionId, setDeliveryOptionId] = useState<string>("");
  const [shipbubbleQuote, setShipbubbleQuote] = useState<any | null>(null);
  const [shipbubbleChoice, setShipbubbleChoice] = useState<any | null>(null);
  const [shipbubbleUnavailable, setShipbubbleUnavailable] = useState(false);
  const [shipbubblePickupAddressInvalid, setShipbubblePickupAddressInvalid] = useState(false);
  const [shipbubbleQuoteCleared, setShipbubbleQuoteCleared] = useState(false);
  const [shipbubbleRateError, setShipbubbleRateError] = useState("");
  const [ratesBusy, setRatesBusy] = useState(false);
  const shipbubbleRateRequestId = useRef(0);

  const [loading, setLoading] = useState(true);
  const [productsLoading, setProductsLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);

  const [productsCursor, setProductsCursor] = useState<string | null>(null);
  const [productsTotal, setProductsTotal] = useState(0);
  const [productsMessage, setProductsMessage] = useState<string | null>(null);

  const [catF, setCatF] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [variantPick, setVariantPick] = useState<StorefrontProduct | null>(null);
  const [code, setCode] = useState("");
  const [customer, setCustomer] = useState({ name: "", phone: "", email: "" });
  // Buyer-typed delivery address — only collected for DELIVERY options.
  const [addr, setAddr] = useState({
    address: "",
    city: "",
    state: "",
    phone: "",
    instructions: "",
  });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("flutterwave");
  const [checkingOut, setCheckingOut] = useState(false);

  const [result, setResult] = useState<{
    number: string;
    orderId: string;
    total: string | number;
    provider: PaymentMethod;
    reference: string;
    redirectUrl: string | null;
    bankDetails: BankDetails | null;
    status: string;
    brikohFee?: string;
    brikohFeePayer?: string | null;
    discountAmount?: string;
    deliveryFee?: string;
  } | null>(null);

  const [orderView, setOrderView] = useState<PublicOrderView | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(`brikoh.checkout.${subdomain}`);
      if (!saved) return;
      const receipt = JSON.parse(saved);
      if (receipt.orderId && receipt.provider === "flutterwave") {
        setResult(receipt);
        setCartOpen(true);
      }
    } catch { /* Storage may be unavailable. */ }
  }, [subdomain]);

  /* ------------------------------------------------------------ Load storefront */

  const loadStorefront = useCallback(async () => {
    if (!subdomain.trim()) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setNotFound(false);
    setRateLimited(false);

    try {
      const rawResponse: any = await api.publicGet(
        `/api/public/storefront/${encodeURIComponent(subdomain)}`
      );

      // Some API clients return the body directly; others wrap it in { data }.
      const res: StorefrontResponse = rawResponse?.storeName ? rawResponse : rawResponse?.data;

      if (!res?.storeName) throw new Error("Store not found");

      setStore({ name: res.storeName, subdomain: res.subdomain || subdomain });

      setSettings({
        template: res.template,
        tagline: res.tagline,
        heroTitle: res.heroTitle,
        heroSubtitle: res.heroSubtitle,
        accentColor: res.accentColor,
        logoUrl: res.logoUrl ?? null,
        announcementBar: res.announcementBar ?? null,
        whatsappButtonEnabled: res.whatsappButtonEnabled,
        whatsappNumber: res.whatsappNumber,
        showPoweredByBadge: res.showPoweredByBadge,
        ga4MeasurementId: res.ga4MeasurementId,
        socialLinks: res.socialLinks || {},
      });

      setCampaign(res.campaign ?? null);

      // Do NOT do `Array.isArray(...) ? ... : []` — that hides Flutterwave
      // whenever an older backend doesn't yet return the new field.
      const methods = normalizePaymentMethods(rawResponse);
      setAvailablePaymentMethods(methods);
      setCommission(res.marketplaceCommission);

      // Fulfilment options — defensive: absent on older deployments.
      setDeliveryOptions(Array.isArray(res?.deliveryOptions) ? res.deliveryOptions : []);
      setDeliveryOptionId("");

      if (methods.includes("flutterwave")) {
        setPaymentMethod("flutterwave");
      } else if (methods.includes("bank_transfer")) {
        setPaymentMethod("bank_transfer");
      } else {
        setPaymentMethod("flutterwave");
      }
    } finally {
      setLoading(false);
    }
  }, [subdomain]);

  /* ------------------------------------------------------------ Categories */

  const loadCategories = useCallback(async () => {
    try {
      const res: StorefrontCategory[] = await api.publicGet(
        `/api/public/storefront/${encodeURIComponent(subdomain)}/categories`
      );
      setCategories(Array.isArray(res) ? res : []);
    } catch (e: any) {
      if (e?.status === 429) setRateLimited(true);
      setCategories([]);
    }
  }, [subdomain]);

  /* ------------------------------------------------------------ Products */

  const loadProducts = useCallback(
    async (categoryId?: string, q?: string) => {
      setProductsLoading(true);
      setProductsMessage(null);
      setProductsCursor(null);

      try {
        const params = new URLSearchParams();
        params.set("limit", "200");
        if (categoryId) params.set("categoryId", categoryId);
        if (q) params.set("q", q);

        const rawResponse: any = await api.publicGet(
          `/api/public/storefront/${encodeURIComponent(subdomain)}/products?${params.toString()}`
        );

        const res: StorefrontProductsResponse = rawResponse?.items
          ? rawResponse
          : rawResponse?.data || rawResponse;

        setProducts(Array.isArray(res?.items) ? res.items : []);
        setProductsCursor(res?.nextCursor ?? null);
        setProductsTotal(Number(res?.total ?? 0));
        setProductsMessage(res?.message ?? null);
      } catch (e: any) {
        if (e?.status === 429) setRateLimited(true);
        setProducts([]);
        setProductsCursor(null);
        setProductsTotal(0);
      } finally {
        setProductsLoading(false);
      }
    },
    [subdomain]
  );

  /* ------------------------------------------------------------ Load more products */

  const loadMoreProducts = useCallback(async () => {
    if (!productsCursor || loadingMore) return;
    setLoadingMore(true);

    try {
      const params = new URLSearchParams();
      params.set("limit", "200");
      params.set("cursor", productsCursor);
      if (searchQ.trim()) params.set("q", searchQ.trim());

      const rawResponse: any = await api.publicGet(
        `/api/public/storefront/${encodeURIComponent(subdomain)}/products?${params.toString()}`
      );

      const res: StorefrontProductsResponse = rawResponse?.items
        ? rawResponse
        : rawResponse?.data || rawResponse;

      const incoming = Array.isArray(res?.items) ? res.items : [];
      setProducts((current) => [...current, ...incoming]);
      setProductsCursor(res?.nextCursor ?? null);
      setProductsTotal(Number(res?.total ?? productsTotal));
      setProductsMessage(res?.message ?? null);
    } catch (e: any) {
      if (e?.status === 429) setRateLimited(true);
      toast.error("Couldn't load more products.");
    } finally {
      setLoadingMore(false);
    }
  }, [subdomain, productsCursor, loadingMore, productsTotal, searchQ]);

  /* ------------------------------------------------------------ Initial loading */

  useEffect(() => {
    loadStorefront();
    loadCategories();
    loadProducts();
  }, [loadStorefront, loadCategories, loadProducts]);

  useEffect(() => {
    if (shipbubbleQuote) setShipbubbleQuoteCleared(true);
    setShipbubbleQuote(null);
    setShipbubbleChoice(null);
    if (!shipbubblePickupAddressInvalid) {
      setShipbubbleUnavailable(false);
      setShipbubbleRateError("");
    }
  }, [cart, addr.address, addr.city, addr.state, addr.phone, addr.instructions, customer.name, customer.email, customer.phone, shipbubblePickupAddressInvalid]);

  useEffect(() => {
    if (!shipbubbleQuote?.expiresAt) return;
    const delay = Date.parse(shipbubbleQuote.expiresAt) - Date.now();
    if (!Number.isFinite(delay)) return;
    const timer = window.setTimeout(() => {
      setShipbubbleQuote(null);
      setShipbubbleChoice(null);
      setShipbubbleQuoteCleared(true);
    }, Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [shipbubbleQuote]);

  // Fetch live courier prices automatically once the buyer has selected
  // Shipbubble and completed the required customer and delivery fields.
  // Debouncing avoids a request on every keystroke; request IDs ignore stale
  // responses when the cart or destination changes while a request is running.
  useEffect(() => {
    const option = deliveryOptions.find((item) => item.id === deliveryOptionId);
    const requestId = ++shipbubbleRateRequestId.current;
    if (!option || option.provider !== "SHIPBUBBLE" || shipbubbleUnavailable) return;
    if (shipbubbleQuote?.quoteId && (!shipbubbleQuote.expiresAt || Date.parse(shipbubbleQuote.expiresAt) > Date.now())) return;
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim());
    if (!customer.name.trim() || !validEmail || !cart.length || !addr.address.trim() || !addr.city.trim() || !addr.state.trim() || !addr.phone.trim()) return;

    const timeout = window.setTimeout(async () => {
      setRatesBusy(true);
      setErr("");
      setShipbubbleRateError("");
      try {
        const response: any = await api.publicPost(`/api/public/checkout/${encodeURIComponent(subdomain)}/shipping-rates`, {
          customer: { name: customer.name.trim(), email: customer.email.trim(), ...(customer.phone.trim() ? { phone: customer.phone.trim() } : {}) },
          items: cart.map((line) => ({ productId: line.productId, ...(line.variantId ? { variantId: line.variantId } : {}), quantity: line.qty })),
          deliveryOptionId: option.id,
          deliveryAddress: addr.address.trim(),
          deliveryCity: addr.city.trim(),
          deliveryState: addr.state.trim(),
          deliveryPhone: addr.phone.trim(),
          ...(addr.instructions.trim() ? { deliveryInstructions: addr.instructions.trim() } : {}),
        });
        if (shipbubbleRateRequestId.current !== requestId) return;
        const quote = response?.data || response;
        setShipbubbleQuote(quote);
        setShipbubbleQuoteCleared(false);
        if (!quote?.quoteId || !Array.isArray(quote?.options) || quote.options.length === 0) {
          setShipbubbleRateError("No courier services are available for this address. Choose manual delivery or pickup if available.");
        }
      } catch (e: any) {
        if (shipbubbleRateRequestId.current !== requestId) return;
        const errorCode = e?.code || e?.body?.error?.code;
        const messages: Record<string, string> = {
          SHIPBUBBLE_PICKUP_ADDRESS_INVALID: "Shipbubble couldn't validate the seller's Main Branch pickup address. The seller needs to correct it; choose manual delivery or pickup for now.",
          SHIPBUBBLE_CUSTOMER_ADDRESS_INVALID: "Shipbubble couldn't validate this delivery address. Check the street, city, state and phone, then edit the address to try again; manual delivery or pickup is also available.",
          DELIVERY_ADDRESS_UNSUPPORTED: "Shipbubble couldn't validate an address. Check your delivery details; if they are correct, the seller needs to check the Main Branch pickup address. Manual delivery or pickup is available.",
          SHIPBUBBLE_NO_RATES: "There are no Shipbubble couriers available for this route. Choose manual delivery or pickup instead.",
          SHIPBUBBLE_UNAVAILABLE: "Shipbubble is temporarily unavailable. Choose manual delivery or pickup, or try again later.",
          SHIPBUBBLE_ADDRESS_VALIDATION_UNAVAILABLE: "Address validation is temporarily unavailable. Try again or choose manual delivery or pickup.",
          SHIPBUBBLE_RATES_FAILED: "Shipbubble couldn't return prices for this route. Choose manual delivery or pickup, or try again later.",
          SHIPPING_WEIGHT_REQUIRED: "Live rates need a shipping weight for every product. Choose manual delivery or pickup instead.",
          SHIPBUBBLE_PRODUCT_DETAILS_REQUIRED: "Add a Shipbubble category and package size to every product, or choose manual delivery or pickup.",
          SHIPBUBBLE_MIXED_CATEGORIES: "This cart has products from different Shipbubble categories. Choose manual delivery or pickup instead.",
          SHIPBUBBLE_PACKAGE_SIZE_UNAVAILABLE: "A selected package is unavailable for live rates. Choose manual delivery or pickup instead.",
          SHIPBUBBLE_PACKAGE_WEIGHT_EXCEEDED: "A product is too heavy for its selected package. Choose manual delivery or pickup instead.",
        };
        const message = messages[errorCode] || e?.message || "Live courier rates could not be loaded. Choose a manual delivery or pickup option instead.";
        setShipbubbleRateError(errorCode ? `${errorCode}: ${message}` : message);
        if (errorCode === "SHIPBUBBLE_PICKUP_ADDRESS_INVALID") setShipbubblePickupAddressInvalid(true);
        setShipbubbleUnavailable(true);
      } finally {
        if (shipbubbleRateRequestId.current === requestId) setRatesBusy(false);
      }
    }, 500);

    return () => {
      window.clearTimeout(timeout);
      if (shipbubbleRateRequestId.current === requestId) shipbubbleRateRequestId.current += 1;
      setRatesBusy(false);
    };
  }, [deliveryOptions, deliveryOptionId, shipbubbleUnavailable, shipbubbleQuote, customer.name, customer.email, customer.phone, cart, addr.address, addr.city, addr.state, addr.phone, addr.instructions, subdomain]);

  /* ------------------------------------------------------------ Category + search filtering */

  useEffect(() => {
    if (!store) return;
    const categoryId = categories.find((category) => category.name === catF)?.id || "";
    loadProducts(categoryId || undefined, searchQ.trim() || undefined);
  }, [catF, searchQ, categories, store, loadProducts]);

  // Debounce the search box so typing doesn't fire a request per keystroke.
  useEffect(() => {
    const handle = setTimeout(() => setSearchQ(searchInput.trim()), 350);
    return () => clearTimeout(handle);
  }, [searchInput]);

  /* ------------------------------------------------------------ Product detail (deep link) */

  /*
   * A shared product link (/s/:subdomain/p/:productId) must work even when
   * the product isn't in the first grid page — fetch the dedicated public
   * product endpoint in that case and merge it into the grid.
   */
  useEffect(() => {
    if (!productId || !store) return;
    if (products.some((p) => p.id === productId)) return;

    let cancelled = false;
    setDetailLoading(true);

    api
      .publicGet(
        `/api/public/storefront/${encodeURIComponent(subdomain)}/products/${encodeURIComponent(productId)}`
      )
      .then((raw: any) => {
        const p: StorefrontProduct | undefined = raw?.id ? raw : raw?.data?.id ? raw.data : undefined;
        if (cancelled || !p?.id) return;
        setProducts((current) =>
          current.some((x) => x.id === p.id) ? current : [p, ...current]
        );
      })
      .catch(() => {
        /* 404 etc. — the product simply won't render; the not-found panel shows. */
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [productId, store, subdomain, products]);

  /* ------------------------------------------------------------ GA4 */

  useEffect(() => {
    const id = settings.ga4MeasurementId;
    if (!id || (window as any).gtag) return;

    const s1 = document.createElement("script");
    s1.async = true;
    s1.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
    document.head.appendChild(s1);

    const s2 = document.createElement("script");
    s2.innerHTML = `
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('js', new Date());
      gtag('config', '${String(id).replace(/'/g, "\\'")}');
    `;
    document.head.appendChild(s2);

    return () => {
      s1.remove();
      s2.remove();
    };
  }, [settings.ga4MeasurementId]);

  /*
   * ------------------------------------------------------------
   * Payment-method self-heal
   * ------------------------------------------------------------
   * MOVED ABOVE THE EARLY RETURNS BELOW — this used to live after
   * the `notFound`/`loading`/`rateLimited` early `return`s, which
   * meant React skipped this hook on some renders and called it on
   * others ("Rendered more hooks than during the previous render").
   * Every hook must run unconditionally, on every render, in the
   * same order — so it lives here with the rest.
   */
  useEffect(() => {
    if (availablePaymentMethods.length === 0) return;
    if (availablePaymentMethods.includes(paymentMethod)) return;

    if (availablePaymentMethods.includes("flutterwave")) {
      setPaymentMethod("flutterwave");
      return;
    }
    if (availablePaymentMethods.includes("bank_transfer")) {
      setPaymentMethod("bank_transfer");
    }
  }, [availablePaymentMethods, paymentMethod]);

  const accent: string = settings.accentColor || "#D9532A";
  const tpl = normalizeTemplate(settings.template);
  const t = TEMPLATE_TOKENS[tpl];

  /* ------------------------------------------------------------ Stock helpers */

  const stockOf = (
    p: StorefrontProduct,
    variantId?: string
  ): "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" => {
    if (p.variants?.length && variantId) {
      const variant = p.variants.find((v) => v.id === variantId);
      return variant?.stockStatus || "OUT_OF_STOCK";
    }
    return p.stockStatus;
  };

  const effPrice = (p: StorefrontProduct) => rawNum(p.discountPrice ?? p.price);

  const variantPrice = (p: StorefrontProduct, variant?: StorefrontVariant) =>
    rawNum(variant?.sellingPrice ?? p.discountPrice ?? p.price);

  /* ------------------------------------------------------------ Add to cart */

  const add = (p: StorefrontProduct, variant?: StorefrontVariant) => {
    const status = stockOf(p, variant?.id);

    if (!isAvailableStatus(status)) {
      toast.error("That's out of stock right now.");
      return;
    }

    const price = variant ? variantPrice(p, variant) : effPrice(p);
    const key = `${p.id}:${variant?.id || "base"}`;

    setCart((current) => {
      const existing = current.find((line) => line.key === key);

      if (existing) {
        if (existing.qty >= 9999) {
          toast.error("You can't add more than 9,999 of an item.");
          return current;
        }
        return current.map((line) =>
          line.key === key ? { ...line, qty: line.qty + 1 } : line
        );
      }

      return [
        ...current,
        {
          key,
          productId: p.id,
          variantId: variant?.id,
          name: p.name,
          variantName: variant?.name,
          price,
          originalPrice: variant?.sellingPrice != null ? price : rawNum(p.price),
          shippingWeightKg: p.shippingWeightKg == null ? null : rawNum(p.shippingWeightKg),
          shipbubbleCategoryId: p.shipbubbleCategoryId ?? null,
          shipbubbleBoxSizeId: p.shipbubbleBoxSizeId ?? null,
          qty: 1,
          image: p.coverImageUrl || p.images?.[0],
          stockStatus: status,
        },
      ];
    });

    if (!variant) setCartOpen(true);
  };

  /* ------------------------------------------------------------ Quantity */

  const bump = (key: string, d: number) => {
    setCart((current) =>
      current
        .map((line) => {
          if (line.key !== key) return line;
          const nextQty = Math.min(9999, Math.max(0, line.qty + d));
          return { ...line, qty: nextQty };
        })
        .filter((line) => line.qty > 0)
    );
  };

  const subtotal = cart.reduce((total, line) => total + line.price * line.qty, 0);
  const productDiscount = cart.reduce((total, line) => total + Math.max(0, (line.originalPrice ?? line.price) - line.price) * line.qty, 0);
  const count = cart.reduce((total, line) => total + line.qty, 0);

  /* ------------------------------------------------------------ Campaign */

  const campaignLive = useMemo(() => {
    if (!campaign) return false;
    const now = Date.now();
    if (campaign.startsAt && new Date(campaign.startsAt).getTime() > now) return false;
    if (campaign.endsAt && new Date(campaign.endsAt).getTime() < now) return false;
    return true;
  }, [campaign]);

  /* ------------------------------------------------------------ Get order */

  const fetchOrder = useCallback(async (orderId: string) => {
    setLoadingOrder(true);
    try {
      const rawResponse: any = await api.publicGet(
        `/api/public/orders/${encodeURIComponent(orderId)}`
      );
      const res: PublicOrderView = rawResponse?.id ? rawResponse : rawResponse?.data;
      setOrderView(res);
      setResult((current) => (current ? { ...current, status: res.status } : current));
      return res;
    } catch (e: any) {
      const errorCode = e?.code || e?.body?.error?.code;
      if (["SHIPBUBBLE_QUOTE_EXPIRED", "SHIPBUBBLE_QUOTE_MISMATCH", "SHIPBUBBLE_RATE_NOT_FOUND"].includes(errorCode)) {
        setShipbubbleQuote(null);
        setShipbubbleChoice(null);
        setShipbubbleQuoteCleared(true);
        setShipbubbleUnavailable(false);
        setShipbubbleRateError(`${errorCode}: ${checkoutErrorMessage(e)}`);
      }
      setErr(checkoutErrorMessage(e));
      return null;
    } finally {
      setLoadingOrder(false);
    }
  }, []);

  // Keep the receipt current after Flutterwave confirms payment or the merchant
  // adds fulfillment/tracking updates. The customer can still refresh manually.
  useEffect(() => {
    if (!cartOpen || !result?.orderId) return;
    const timer = window.setInterval(() => {
      void fetchOrder(result.orderId);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [cartOpen, result?.orderId, fetchOrder]);

  /* ------------------------------------------------------------ Mark bank transfer paid */

  const markPaid = async () => {
    if (!result?.orderId) return;
    setMarkingPaid(true);
    setErr("");

    try {
      const rawResponse: any = await api.publicPost(
        `/api/public/orders/${encodeURIComponent(result.orderId)}/mark-paid`,
        {}
      );
      const res: PublicOrderView = rawResponse?.id ? rawResponse : rawResponse?.data;
      setOrderView(res);
      setResult((current) => (current ? { ...current, status: res.status } : current));
      toast.success("Payment marked as sent.");
    } catch (e: any) {
      setErr(checkoutErrorMessage(e));
      const code = e?.code || e?.body?.error?.code;
      if (code === "ORDER_ALREADY_PAID") await fetchOrder(result.orderId);
    } finally {
      setMarkingPaid(false);
    }
  };

  /* ------------------------------------------------------------ Checkout */

  const checkout = async () => {
    if (!cart.length) return;
    setErr("");

    if (!customer.name.trim()) return setErr("Please enter your name.");
    if (!customer.email.trim()) return setErr("Please enter your email.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())) {
      return setErr("Please enter a valid email address.");
    }

    // Only block when the backend explicitly said there are no payment methods.
    // If Flutterwave was supplied as the backwards-compatible default, proceed.
    if (availablePaymentMethods.length === 0) {
      return setErr("This store hasn't configured a payment method yet.");
    }
    if (!availablePaymentMethods.includes(paymentMethod)) {
      return setErr("That payment method isn't currently available for this store.");
    }

    // When the store publishes fulfilment options, one must be chosen —
    // and a DELIVERY option needs the buyer's address (and phone) to ship to.
    if (deliveryOptions.length === 0) {
      return setErr("This store has no delivery or pickup option enabled yet. Please contact the seller before placing your order.");
    }
    if (!selectedDelivery || !visibleDeliveryOptions.some((option) => option.id === selectedDelivery.id)) {
      return setErr("Please choose a delivery or pickup option.");
    }
    if (selectedDelivery?.kind === "DELIVERY") {
      if (!addr.phone.trim()) {
        return setErr(
          "Please enter a delivery phone number — the seller needs it to deliver."
        );
      }
      if (!addr.address.trim()) return setErr("Please enter your delivery address.");
      if (!addr.city.trim()) return setErr("Please enter your city.");
      if (!addr.state.trim()) return setErr("Please enter your state.");
    }
    if (selectedDelivery?.provider === "SHIPBUBBLE" && (!shipbubbleQuote?.quoteId || !shipbubbleChoice)) return setErr("Live courier rates are loading. Please wait for the prices, then choose a delivery service.");
    if (selectedDelivery?.provider === "SHIPBUBBLE" && shipbubbleQuote?.expiresAt && Date.parse(shipbubbleQuote.expiresAt) <= Date.now()) {
      setShipbubbleQuote(null);
      setShipbubbleChoice(null);
      setShipbubbleQuoteCleared(true);
      return setErr("These courier rates have expired. Current prices are being requested automatically.");
    }

    setCheckingOut(true);

    try {
      const payload = {
        customer: {
          name: customer.name.trim(),
          email: customer.email.trim(),
          ...(customer.phone.trim() ? { phone: customer.phone.trim() } : {}),
        },
        items: cart.map((line) => ({
          productId: line.productId,
          ...(line.variantId ? { variantId: line.variantId } : {}),
          quantity: line.qty,
        })),
        ...(code.trim() ? { discountCode: code.trim().toUpperCase() } : {}),
        ...(selectedDelivery ? { deliveryOptionId: selectedDelivery.id } : {}),
        ...(selectedDelivery?.kind === "DELIVERY"
          ? {
              deliveryAddress: addr.address.trim(),
              deliveryCity: addr.city.trim(),
              deliveryState: addr.state.trim(),
              deliveryPhone: addr.phone.trim(),
              ...(addr.instructions.trim()
                ? { deliveryInstructions: addr.instructions.trim() }
                : {}),
            }
          : {}),
        ...(selectedDelivery?.provider === "SHIPBUBBLE" ? {
          shipbubbleQuoteId: shipbubbleQuote.quoteId,
          shipbubbleCourierId: shipbubbleChoice.courierId,
          shipbubbleServiceCode: shipbubbleChoice.serviceCode,
        } : {}),
        origin: "DIRECT",
        paymentMethod,
      };

      const serialized = JSON.stringify(payload);
      if (paymentMethod === "flutterwave" && paymentAttempt.current?.payload !== serialized) {
        paymentAttempt.current = { payload: serialized, key: paymentAttemptId() };
      }
      const rawResponse: any = await api.publicPost(
        `/api/public/checkout/${encodeURIComponent(subdomain)}`,
        payload,
        paymentMethod === "flutterwave" && paymentAttempt.current ? { "Idempotency-Key": paymentAttempt.current.key } : undefined
      );

      const res = rawResponse?.order ? rawResponse : rawResponse?.data || rawResponse;
      const order = res?.order;
      const payment = res?.payment;

      if (!order?.id || !order?.orderNumber) {
        throw new Error("Invalid checkout response.");
      }

      const provider: PaymentMethod =
        payment?.provider === "bank_transfer" ? "bank_transfer" : "flutterwave";

      const receipt = {
        number: order.orderNumber,
        orderId: order.id,
        total: order.total,
        provider,
        reference: payment?.reference || "",
        redirectUrl: payment?.redirectUrl || null,
        bankDetails: payment?.bankDetails || null,
        status: order.status || "PENDING",
        brikohFee: order.brikohFee,
        brikohFeePayer: order.brikohFeePayer,
        discountAmount: order.discountAmount,
        deliveryFee: order.delivery?.fee,
      };
      setResult(receipt);

      setOrderView(null);
      paymentAttempt.current = null;
      setCart([]);
      setCode("");

      // Save the receipt so it can be restored when the buyer returns.
      setCartOpen(true);
      void fetchOrder(order.id);
      if (provider === "flutterwave" && payment?.redirectUrl) {
        try { sessionStorage.setItem(`brikoh.checkout.${subdomain}`, JSON.stringify(receipt)); } catch { /* Storage may be unavailable. */ }
        try { window.location.assign(payment.redirectUrl); }
        catch { setErr("Your order was created. Use Continue to Flutterwave to open the payment page."); }
      }
      if (provider === "flutterwave" && !payment?.redirectUrl) {
        setErr("Flutterwave checkout was created, but no payment URL was returned. Please contact the seller.");
      }
    } catch (e: any) {
      if (["SHIPBUBBLE_QUOTE_EXPIRED", "SHIPBUBBLE_QUOTE_MISMATCH", "SHIPBUBBLE_RATE_NOT_FOUND"].includes(e?.code)) {
        setShipbubbleQuote(null);
        setShipbubbleChoice(null);
        setShipbubbleQuoteCleared(true);
      }
      setErr(checkoutErrorMessage(e));
    } finally {
      setCheckingOut(false);
    }
  };

  /* ------------------------------------------------------------ Loading */

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-cream-50 to-cream-100">
        <div className="flex flex-col items-center gap-4">
          <span
            className="flex h-14 w-14 items-center justify-center rounded-2xl shadow-xl"
            style={{ background: "#D9532A", boxShadow: "0 16px 40px -16px #D9532A" }}
          >
            <Icon name="logo" size={28} className="text-white" />
          </span>
          <Spinner size={20} className="text-ink-300" />
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------ Rate limit */

  if (rateLimited) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-gradient-to-b from-cream-50 to-cream-100 px-6 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-50 text-amber-600 shadow-sm">
          <Icon name="clock" size={26} />
        </span>
        <h1 className="font-display text-2xl font-extrabold">Hold on a moment</h1>
        <p className="max-w-sm text-sm text-ink-400">
          This page is getting a lot of traffic — try again in a few seconds.
        </p>
        <Button
          onClick={() => {
            loadStorefront();
            loadCategories();
            loadProducts();
          }}
        >
          Retry
        </Button>
      </div>
    );
  }

  /* ------------------------------------------------------------ Not found */

  if (notFound || !store) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-gradient-to-b from-cream-50 to-cream-100 px-6 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-500 shadow-sm">
          <Icon name="store" size={28} />
        </span>
        <h1 className="font-display text-3xl font-extrabold">This store isn't here</h1>
        <p className="max-w-sm text-sm text-ink-400">
          The store "{subdomain}" doesn't exist or isn't live yet. Ask the seller for the right
          link.
        </p>
        <Link to="/" className="mt-2 text-sm font-bold text-brand-600 hover:underline">
          ← Back to brikoh.com
        </Link>
      </div>
    );
  }

  const social = settings.socialLinks || {};
  const hasSocial = !!(social.instagram || social.facebook || social.tiktok);

  const filtered = products.filter((product) => {
    if (!catF) return true;
    return product.category?.name === catF;
  });

  const showDetail = !!productId;
  const detail = productId ? products.find((p) => p.id === productId) : undefined;

  /* ------------------------------------------------------------ Delivery (checkout) */

  const selectedDelivery =
    deliveryOptions.find((option) => option.id === deliveryOptionId) || null;
  const visibleDeliveryOptions = deliveryOptions;

  // Fee = the option's flat base fee (read server-side from the option —
  // the client never sends a fee).
  const deliveryFee = selectedDelivery?.provider === "SHIPBUBBLE"
    ? rawNum(shipbubbleChoice?.fee)
    : selectedDelivery ? rawNum(selectedDelivery.baseFee) : 0;
  const commissionFee = paymentMethod === "flutterwave" && commission?.feePayer === "CUSTOMER"
    ? Math.round(subtotal * commission.rateBasisPoints / 10000 * 100) / 100 : 0;
  const cartTotal = subtotal + deliveryFee + commissionFee;

  const flutterwaveAvailable = availablePaymentMethods.includes("flutterwave");
  const bankTransferAvailable = availablePaymentMethods.includes("bank_transfer");
  const announcement = settings.announcementBar;
  const showAnnouncement = !!(announcement?.enabled && announcement?.text?.trim());

  const scrollToProducts = () =>
    document.getElementById("products")?.scrollIntoView({ behavior: "smooth", block: "start" });

  const heroProducts = products.filter((p) => p.coverImageUrl || p.images?.[0]);
  const heroImg = heroProducts[0]?.coverImageUrl || heroProducts[0]?.images?.[0] || "";
  const heroProd = heroImg ? heroProducts[0] : undefined;
  const heroPrice = heroProd ? rawNum(heroProd.discountPrice ?? heroProd.price) : null;
  const productsOnSale = products.filter((p) => p.discountPrice != null).length;
  const heroUnit = heroProd?.unit?.name || "";

  return (
    <div className={cls("min-h-screen", t.pageBg, `storefront-theme-${tpl}`)}>
      <style>{`
        @keyframes storefrontShine {
          0% { transform: translateX(-120%) skewX(-12deg); }
          100% { transform: translateX(220%) skewX(-12deg); }
        }
        @keyframes storefrontFloat {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-8px); }
        }
        @keyframes storefrontDrift {
          0% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(2%, -3%) scale(1.05); }
          100% { transform: translate(0, 0) scale(1); }
        }
        .sf-shine { position: relative; overflow: hidden; }
        .sf-shine::after {
          content: "";
          position: absolute;
          top: 0; left: 0;
          height: 100%; width: 40%;
          background: linear-gradient(115deg, transparent, rgba(255,255,255,0.32), transparent);
          transform: translateX(-120%) skewX(-12deg);
          pointer-events: none;
        }
        .sf-shine:hover::after { animation: storefrontShine 1.1s ease; }
        .sf-float { animation: storefrontFloat 4.5s ease-in-out infinite; }
        .sf-drift { animation: storefrontDrift 14s ease-in-out infinite; }
        @keyframes storefrontMarquee {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        .sf-marquee { animation: storefrontMarquee 22s linear infinite; }
        @media (prefers-reduced-motion: reduce) {
          .sf-shine::after, .sf-float, .sf-drift, .sf-marquee { animation: none !important; }
        }
      `}</style>

      {/* ANNOUNCEMENT BAR */}
      {showAnnouncement && (
        <div
          className="sf-shine px-4 py-2.5 text-center text-xs font-extrabold uppercase tracking-wide text-white"
          style={{ background: `linear-gradient(90deg, ${accent}, ${accent}CC)` }}
        >
          {announcement!.text}
        </div>
      )}

      {/* HEADER */}
      <header
        className={cls(
          "sticky top-0 z-30 border-b shadow-[0_1px_0_rgba(0,0,0,0.02)]",
          t.headerBg,
          t.headerText,
          t.headerBorder
        )}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          {settings.logoUrl ? (
            <img
              src={resolveImg(settings.logoUrl) || undefined}
              alt={store.name}
              className={cls("h-10 w-10 object-cover ring-1 ring-black/5", t.logoBoxRadius)}
            />
          ) : (
            <span
              className={cls(
                "flex h-10 w-10 items-center justify-center text-white shadow-sm",
                t.logoBoxRadius
              )}
              style={{ background: `linear-gradient(135deg, ${accent}, ${accent}CC)` }}
            >
              <span className="font-display text-lg font-extrabold">
                {(store.name || "S").slice(0, 1).toUpperCase()}
              </span>
            </span>
          )}

          <div className="leading-tight">
            <p
              className={cls(
                "font-display text-lg font-extrabold",
                tpl === "modern"
                  ? "uppercase tracking-[0.08em]"
                  : tpl === "bold" && "font-black uppercase tracking-tight"
              )}
            >
              {store.name}
            </p>
          </div>

          <button
            onClick={() => setCartOpen(true)}
            className={cls(
              "sf-shine relative ml-auto flex items-center gap-2 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition-transform active:scale-[.97]",
              t.ctaRadius
            )}
            style={{ background: `linear-gradient(135deg, ${accent}, ${accent}DD)` }}
          >
            <Icon name="cart" size={17} />
            Cart
            {count > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink-900 px-1 text-[10px] font-extrabold text-white shadow-sm ring-2 ring-white">
                {count}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* PRODUCT DETAIL (when a product is opened) */}
      {showDetail ? (
        detail ? (
          <ProductDetail
            key={detail.id}
            product={detail}
            accent={accent}
            currency={DEFAULT_CURRENCY}
            onAdd={add}
            onBack={() => navigate(`/s/${store.subdomain}`)}
          />
        ) : detailLoading || productsLoading ? (
          <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <div className="card flex flex-col items-center gap-3 px-6 py-16 text-center">
              <Spinner size={24} className="text-ink-400" />
              <p className="text-sm font-bold text-ink-500">Loading product…</p>
            </div>
          </section>
        ) : (
          <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <div className="card flex flex-col items-center gap-2 px-6 py-16 text-center">
              <Icon name="box" size={28} className="text-brand-300" />
              <p className="font-display text-lg font-extrabold">That product isn't here</p>
              <p className="text-sm text-ink-400">
                We couldn't find that product. It may have been removed or isn't available yet.
              </p>
              <button
                onClick={() => navigate(`/s/${store.subdomain}`)}
                className="mt-2 text-sm font-bold text-brand-600 hover:underline"
              >
                ← Back to the shop
              </button>
            </div>
          </section>
        )
      ) : (
        <>
      {/* HERO */}
      <section
        className={cls(
          "storefront-hero relative overflow-hidden",
          `storefront-hero-${tpl}`,
          tpl === "modern" && "bg-ink-900",
          tpl === "classic" ? "pt-12 pb-10" : "pt-14 pb-14"
        )}
        style={
          tpl === "bold"
            ? { background: `linear-gradient(120deg, ${accent}, ${accent}CC)` }
            : undefined
        }
      >
        {/* soft page wash behind the hero */}
        {tpl !== "bold" && (
          <div
            className="sf-drift pointer-events-none absolute -right-24 -top-24 -z-10 h-[26rem] w-[26rem] rounded-full opacity-[0.14] blur-3xl"
            style={{ background: accent }}
          />
        )}
        {tpl === "classic" && (
          <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-brand-50/60 via-transparent to-transparent" />
        )}

        <div
          className={cls(
            "storefront-hero-content relative z-10 mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:gap-14"
          )}
        >
          {/* LEFT — copy */}
          <div className={cls("anim-rise relative", t.heroAlign)}>
            {settings.tagline && (
              <p
                className={cls(
                  "inline-flex items-center gap-1.5 text-xs font-extrabold",
                  t.heroEyebrowCase
                )}
                style={{ color: tpl === "classic" ? accent : "rgba(255,255,255,0.85)" }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: tpl === "classic" ? accent : "rgba(255,255,255,0.85)" }}
                />
                {settings.tagline}
              </p>
            )}

            <h1 className={cls("mt-2", t.heroTitleClass, tpl !== "classic" && "text-white")}>
              {settings.heroTitle || `Shop ${store.name}`}
            </h1>

            <p
              className={cls(
                "mt-3 leading-relaxed text-[15px]",
                tpl === "classic" ? "text-ink-500" : "text-white/75"
              )}
            >
              {settings.heroSubtitle || "Browse the shelf, fill your basket, pay your way."}
            </p>

            {/* CTA row */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              {tpl === "bold" ? (
                <button
                  onClick={scrollToProducts}
                  className={cls(
                    "sf-shine inline-flex items-center gap-2 border-2 border-ink-900 bg-white px-6 py-3.5 text-sm font-black uppercase tracking-wide text-ink-900 shadow-[6px_6px_0_0_#111827] transition-all active:scale-[.99]",
                    t.ctaRadius
                  )}
                >
                  Shop now
                  <Icon name="arrowRight" size={16} />
                </button>
              ) : (
                <button
                  onClick={scrollToProducts}
                  className={cls(
                    "sf-shine inline-flex items-center gap-2 px-6 py-3.5 text-sm font-extrabold text-white shadow-lg transition-all active:scale-[.99]",
                    t.ctaRadius,
                    t.ctaCase,
                    t.ctaHover
                  )}
                  style={{
                    background: `linear-gradient(135deg, ${accent}, ${accent}DD)`,
                    boxShadow: `0 14px 32px -10px ${accent}`,
                  }}
                >
                  Shop now
                  <Icon name="arrowRight" size={16} />
                </button>
              )}
              <button
                onClick={scrollToProducts}
                className={cls(
                  "inline-flex items-center gap-2 border px-6 py-3.5 text-sm font-extrabold backdrop-blur transition-colors",
                  tpl === "classic"
                    ? "rounded-xl border-cream-300 bg-white/60 text-ink-700 hover:border-ink-900"
                    : "border-white/40 text-white hover:bg-white/10"
                )}
              >
                Browse categories
              </button>
            </div>

            {/* Trust row */}
            <div
              className={cls(
                "mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] font-semibold",
                tpl === "classic" ? "text-ink-500" : "text-white/75"
              )}
            >
              <span className="inline-flex items-center gap-1.5">
                <Icon
                  name="shield"
                  size={14}
                  className={tpl === "classic" ? "text-leaf-600" : "text-white/70"}
                />
                Secure checkout
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Icon
                  name="wallet"
                  size={14}
                  className={tpl === "classic" ? "text-leaf-600" : "text-white/70"}
                />
                Pay your way
              </span>
              {productsTotal > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Icon
                    name="box"
                    size={14}
                    className={tpl === "classic" ? "text-leaf-600" : "text-white/70"}
                  />
                  {productsTotal} on the shelf
                </span>
              )}
            </div>
          </div>

          {/* RIGHT — featured product visual */}
          <div
            className={cls(
              "anim-rise",
              tpl === "bold" ? "order-first lg:order-none" : ""
            )}
          >
            <div className={cls("sf-float relative mx-auto max-w-md", t.heroFrame)}>
              <div
                className="pointer-events-none absolute -inset-6 -z-10 rounded-[2rem] opacity-30 blur-2xl"
                style={{ background: accent }}
              />
              {heroImg ? (
                <>
                  <StoreImage
                    src={heroImg}
                    alt={store.name}
                    label={store.name}
                    accent={accent}
                    className={cls("aspect-[4/3] w-full", t.heroImgRadius)}
                    fallbackClass="text-7xl"
                  />
                  {heroPrice != null && (
                    <span
                      className={cls(
                        "absolute -bottom-4 left-4 inline-flex items-baseline gap-1 rounded-xl bg-white px-3.5 py-2 shadow-xl ring-1 ring-black/5",
                        tpl !== "classic" && "rounded-none"
                      )}
                    >
                      <span className="text-sm font-extrabold tabular-nums" style={{ color: accent }}>
                        {fm(heroPrice, DEFAULT_CURRENCY)}
                      </span>
                      {heroUnit && (
                        <span className="text-[11px] font-semibold text-ink-400">/ {heroUnit}</span>
                      )}
                    </span>
                  )}
                  {heroProd?.discountPrice != null && (
                    <span
                      className="absolute right-3 top-3 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase text-white shadow-md"
                      style={{ background: `linear-gradient(135deg, ${accent}, ${accent}DD)` }}
                    >
                      Sale
                    </span>
                  )}
                </>
              ) : (
                /* No product photos yet — show a deliberate, on-theme tile. */
                <div
                  className={cls(
                    "flex aspect-[4/3] w-full items-center justify-center",
                    tpl === "modern" && "bg-ink-800"
                  )}
                  style={
                    tpl === "modern"
                      ? undefined
                      : { background: `linear-gradient(135deg, ${accent}, ${accent}CC)` }
                  }
                >
                  <Icon
                    name="store"
                    size={56}
                    className={cls(tpl === "modern" ? "text-white/35" : "text-white")}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* CAMPAIGN */}
{campaignLive && (
  <section className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
    <div
      className={cls(
        "sf-shine anim-rise relative overflow-hidden px-6 py-8 text-white shadow-xl",
        tpl === "modern" ? "rounded-none bg-ink-900" : "rounded-2xl",
        tpl === "modern" && "border border-white/10"
      )}
      style={
        tpl === "modern"
          ? undefined
          : {
              background: `linear-gradient(120deg, ${accent}, ${accent}CC 60%, ${accent})`,
              boxShadow: `0 24px 50px -20px ${accent}`,
            }
      }
    >
      <div className="pointer-events-none absolute -right-8 -top-10 h-52 w-52 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -bottom-16 -left-10 h-40 w-40 rounded-full bg-black/10" />
      <div className="relative">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.18em] opacity-90">
          <span className="h-1.5 w-1.5 rounded-full bg-white" />
          Limited offer
        </p>
        <p className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">
          {campaign?.bannerTitle || campaign?.name}
        </p>
        {campaign?.bannerSubtitle && (
          <p className="mt-1 max-w-xl text-sm font-semibold opacity-90">{campaign.bannerSubtitle}</p>
        )}
        {campaign?.ctaLabel && (
          <div className="mt-5">
            <button
              onClick={scrollToProducts}
              className={cls(
                "inline-flex items-center gap-2 bg-white px-5 py-2.5 text-sm font-extrabold shadow-lg transition-transform hover:scale-105 active:scale-[.98]",
                tpl === "modern" ? "rounded-none" : "rounded-xl"
              )}
              style={{ color: accent }}
            >
              {campaign.ctaLabel}
              <Icon name="arrowRight" size={15} />
            </button>
          </div>
        )}
      </div>
    </div>
  </section>
)}

      {/* TEMPLATE EXTRAS — each theme adds its own landing-page furniture */}
      {tpl === "bold" && (
        /* Full-bleed marquee ticker, streetwear-sale style */
        <div className="overflow-hidden border-y-2 border-ink-900 bg-ink-900 py-2.5 text-white">
          <div className="sf-marquee flex w-max items-center gap-8 whitespace-nowrap text-[11px] font-black uppercase tracking-[0.2em]">
            {[0, 1].map((dup) => (
              <div key={dup} className="flex items-center gap-8">
                {[
                  "Fresh stock daily",
                  "Fast delivery",
                  "Secure checkout",
                  "Best prices in town",
                  "Pay your way",
                ].map((x) => (
                  <span key={x} className="inline-flex items-center gap-8">
                    {x}
                    <span
                      className="inline-block h-1.5 w-1.5 rotate-45"
                      style={{ background: accent }}
                    />
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {tpl === "bold" && (
        /* Deal tiles built from live catalogue data */
        <section className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <button
              onClick={scrollToProducts}
              className="sf-shine group border-2 border-ink-900 bg-ink-900 px-6 py-7 text-left text-white shadow-[6px_6px_0_0_#111827] transition-transform hover:-translate-y-1 active:scale-[.99]"
            >
              <p className="text-[11px] font-black uppercase tracking-[0.2em] text-white/60">
                Limited offer
              </p>
              <p className="mt-2 font-display text-2xl font-black uppercase tracking-tight">
                Hot deals{productsOnSale > 0 ? ` — ${productsOnSale} marked down` : ""}
              </p>
              <span className="mt-4 inline-flex items-center gap-2 text-xs font-black uppercase tracking-wide">
                Grab them
                <Icon
                  name="arrowRight"
                  size={14}
                  className="transition-transform group-hover:translate-x-1"
                />
              </span>
            </button>
            <button
              onClick={scrollToProducts}
              className="sf-shine group border-2 border-ink-900 bg-white px-6 py-7 text-left shadow-[6px_6px_0_0_#111827] transition-transform hover:-translate-y-1 active:scale-[.99]"
            >
              <p
                className="text-[11px] font-black uppercase tracking-[0.2em]"
                style={{ color: accent }}
              >
                Just landed
              </p>
              <p className="mt-2 font-display text-2xl font-black uppercase tracking-tight text-ink-900">
                {(products.length || productsTotal || 0).toLocaleString()} on the shelf
              </p>
              <span className="mt-4 inline-flex items-center gap-2 text-xs font-black uppercase tracking-wide text-ink-900">
                Browse all
                <Icon
                  name="arrowRight"
                  size={14}
                  className="transition-transform group-hover:translate-x-1"
                />
              </span>
            </button>
          </div>
        </section>
      )}

      {tpl === "modern" && categories.length > 0 && (
        /* Editorial "collections" band — category tiles jump straight into the grid */
        <section className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
          <div className="flex items-end justify-between border-b border-ink-900/10 pb-3">
            <h2 className="text-sm font-extrabold uppercase tracking-[0.22em] text-ink-900">
              Collections
            </h2>
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-400">
              {categories.length} departments
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-px bg-ink-900/10 sm:grid-cols-4">
            {categories.slice(0, 4).map((c, i) => (
              <button
                key={c.id}
                onClick={() => {
                  setCatF(c.name);
                  scrollToProducts();
                }}
                className="group bg-white px-5 py-8 text-left transition-colors duration-200 hover:bg-ink-900"
              >
                <span className="font-display text-[11px] font-extrabold tabular-nums text-ink-300 group-hover:text-white/50">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <p className="mt-2 truncate font-display text-base font-extrabold uppercase tracking-wide text-ink-900 group-hover:text-white">
                  {c.name}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-ink-400 group-hover:text-white">
                  Shop
                  <Icon
                    name="arrowRight"
                    size={12}
                    className="transition-transform group-hover:translate-x-0.5"
                  />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* CATEGORIES + PRODUCTS */}
      <section
        id="products"
        className={cls(
          "mx-auto max-w-6xl px-4 pb-20 sm:px-6",
          tpl === "classic" ? "pt-8" : "pt-14"
        )}
      >
        {/* Section title — each template announces the shelf differently */}
        {tpl === "classic" ? (
          <div className="mb-5">
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-ink-900">
              Browse the shelf
            </h2>
            <p className="mt-0.5 text-sm text-ink-400">Everything in stock right now.</p>
          </div>
        ) : tpl === "modern" ? (
          <div className="mb-6 flex items-end justify-between border-b border-ink-900/10 pb-3">
            <h2 className="text-sm font-extrabold uppercase tracking-[0.22em] text-ink-900">
              The collection
            </h2>
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-400">
              {(productsTotal || products.length).toLocaleString()} pieces
            </span>
          </div>
        ) : (
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-3xl font-black uppercase leading-none tracking-tight text-ink-900 sm:text-4xl">
              The goods<span style={{ color: accent }}>.</span>
            </h2>
            <span className="inline-flex items-center gap-1.5 border-2 border-ink-900 px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-ink-900 shadow-[3px_3px_0_0_#111827]">
              {(productsTotal || products.length).toLocaleString()} in stock
            </span>
          </div>
        )}

        <div className="mb-5 max-w-md">
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-300">
              <Icon name="search" size={17} />
            </span>
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search products…"
              className="pl-10"
              type="search"
              enterKeyHint="search"
            />
            {searchInput && (
              <button
                onClick={() => setSearchInput("")}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-300 transition-colors hover:bg-cream-100 hover:text-ink-600"
              >
                <Icon name="x" size={14} />
              </button>
            )}
          </div>
        </div>

        {categories.length > 0 && (
          <div
            className={cls(
              "mb-6 flex flex-wrap gap-2",
              tpl === "bold" && "justify-center gap-6"
            )}
          >
            <button className={t.chipStyle(!catF)} onClick={() => setCatF("")}>
              All
            </button>
            {categories.map((category) => (
              <button
                key={category.id}
                className={t.chipStyle(catF === category.name)}
                onClick={() => setCatF(category.name)}
              >
                {category.name}
              </button>
            ))}
          </div>
        )}

        {productsLoading ? (
          /* Loading state — a shimmering grid so "skeleton" reads as intentional */
          <div className={cls("grid", t.gridCols, t.gridGap)}>
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className={cls("overflow-hidden bg-white", t.cardRadius, t.cardBorder)}
              >
                <div
                  className={cls(
                    "animate-pulse bg-cream-200",
                    tpl === "bold" ? "h-56 sm:h-64" : "h-40",
                    t.thumbRadius
                  )}
                  style={tpl === "bold" ? { background: `${accent}1f` } : undefined}
                />
                <div className={cls(tpl === "bold" ? "p-4" : "p-3.5")}>
                  <div className="h-3 w-3/4 animate-pulse bg-cream-200" />
                  <div className="mt-2 h-3 w-1/3 animate-pulse bg-cream-200" />
                  <div className={cls("mt-3 h-7 animate-pulse bg-cream-200", t.ctaRadius)} />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          /* Empty state — styled per template instead of a generic card */
          <div
            className={cls(
              "flex flex-col items-center gap-3 px-6 py-16 text-center",
              tpl === "classic"
                ? "card"
                : tpl === "modern"
                ? "rounded-none border border-ink-100 bg-white"
                : "border-2 border-ink-900 bg-white shadow-[8px_8px_0_0_#111827]"
            )}
          >
            <span
              className={cls(
                "flex h-14 w-14 items-center justify-center",
                tpl === "classic"
                  ? "rounded-full bg-brand-50 text-brand-400"
                  : "rounded-none bg-cream-100 text-ink-400"
              )}
            >
              <Icon name="box" size={26} />
            </span>
            <p
              className={cls(
                "font-display text-lg font-extrabold",
                tpl !== "classic" && "uppercase tracking-wide"
              )}
            >
              The shelf is empty right now
            </p>
            <p className="text-sm text-ink-400">
              {productsMessage || "Check back soon — fresh stock is on its way."}
            </p>
          </div>
        ) : (
          <>
            <div className={cls("grid", t.gridCols, t.gridGap)}>
              {filtered.map((p, i) => {
                const hasVariants = p.variants?.length > 0;
                const stock = p.stockStatus;

                return (
                <div
  key={p.id}
  className={cls(
    "anim-rise group relative overflow-hidden transition-all duration-300",
    `storefront-product-card-${tpl}`,
    tpl === "bold"
      ? ""
      : "hover:-translate-y-1.5 hover:shadow-[0_22px_46px_-18px_rgba(0,0,0,0.3)]",
    t.cardRadius,
    t.cardBorder,
    t.cardShadow,
    tpl === "classic" && "card"
  )}
  style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
>
  {tpl !== "bold" && (
    <span
      className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 origin-left scale-x-0 transition-transform duration-300 group-hover:scale-x-100"
      style={{ background: accent }}
    />
  )}

  {tpl === "modern" && (
    <span className="pointer-events-none absolute right-2.5 top-2.5 z-10 font-display text-[11px] font-extrabold tabular-nums text-ink-300">
      {String(i + 1).padStart(2, "0")}
    </span>
  )}


                    <Link
                      to={`/s/${store.subdomain}/p/${p.id}`}
                      className="relative block overflow-hidden"
                    >
                      <StoreImage
                        src={p.coverImageUrl || p.images?.[0]}
                        alt={p.name}
                        label={p.name}
                        accent={accent}
                        className={cls(
                          "w-full",
                          tpl === "bold" ? "h-56 sm:h-64" : "h-40",
                          t.thumbRadius
                        )}
                        imgClassName="transition-transform duration-500 group-hover:scale-[1.07]"
                        fallbackClass="text-4xl"
                      />

                      {p.discountPrice != null && (
                        <span
                          className={cls(
                            "absolute left-2 top-2 px-2 py-0.5 text-[10px] font-extrabold uppercase text-white shadow-sm",
                            tpl === "modern" ? "rounded-none" : "rounded-full"
                          )}
                          style={{ background: `linear-gradient(135deg, ${accent}, ${accent}DD)` }}
                        >
                          Sale
                        </span>
                      )}

                      {stock === "OUT_OF_STOCK" && !hasVariants && (
                        <span className="absolute inset-0 flex items-center justify-center bg-ink-900/50 text-xs font-extrabold uppercase tracking-wider text-white backdrop-blur-[1px]">
                          Sold out
                        </span>
                      )}
                    </Link>

                    <div className={cls(tpl === "bold" ? "p-4" : "p-3.5")}>
                      <p>
                        <Link
                          to={`/s/${store.subdomain}/p/${p.id}`}
                          className={cls(
                            "block truncate transition-colors hover:opacity-70",
                            t.productNameClass
                          )}
                        >
                          {p.name}
                        </Link>
                      </p>

                      <div className="mt-1.5 flex items-center justify-between">
                        <span
                          className={cls(
                            "tabular-nums",
                            tpl === "bold" ? "text-base font-black" : "text-sm font-extrabold"
                          )}
                        >
                          <span style={{ color: accent }}>
                            {fm(effPrice(p), DEFAULT_CURRENCY)}
                          </span>
                          {p.discountPrice != null && (
                            <span className="ml-1.5 text-xs font-semibold text-ink-300 line-through">
                              {fm(rawNum(p.price), DEFAULT_CURRENCY)}
                            </span>
                          )}
                        </span>
                      </div>

                      {!hasVariants && stock === "LOW_STOCK" && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wide text-amber-600">
                          <span className="h-1 w-1 rounded-full bg-amber-500" />
                          Low stock
                        </p>
                      )}

                      {tpl === "bold" ? (
                        <button
                          disabled={!hasVariants && stock === "OUT_OF_STOCK"}
                          onClick={() => (hasVariants ? setVariantPick(p) : add(p))}
                          className="group/cta mt-2.5 flex w-full items-center justify-center gap-2 border-2 border-ink-900 bg-white py-2 text-xs font-black uppercase tracking-wide text-ink-900 shadow-[3px_3px_0_0_#111827] transition-all hover:bg-ink-900 hover:text-white active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Add to cart
                          <Icon name="cart" size={13} className="transition-transform group-hover/cta:-translate-x-0.5" />
                        </button>
                      ) : (
                        <button
                          disabled={!hasVariants && stock === "OUT_OF_STOCK"}
                          onClick={() => (hasVariants ? setVariantPick(p) : add(p))}
                          className={cls(
                            "group/cta mt-2.5 flex w-full items-center justify-center gap-2 py-2 text-xs font-extrabold text-white shadow-sm transition-all active:scale-[.98] disabled:opacity-40",
                            t.ctaRadius,
                            t.ctaCase,
                            t.ctaHover
                          )}
                          style={{ background: `linear-gradient(135deg, ${accent}, ${accent}DD)` }}
                        >
                          <Icon name="cart" size={14} className="transition-transform group-hover/cta:-translate-x-0.5" />
                          Add to cart
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {productsCursor && (
              <div className="mt-8 flex justify-center">
                <Button variant="ghost" onClick={loadMoreProducts} disabled={loadingMore}>
                  {loadingMore ? (
                    <span className="flex items-center gap-2">
                      <Spinner size={15} />
                      Loading…
                    </span>
                  ) : (
                    "Load more products"
                  )}
                </Button>
              </div>
            )}

            {productsTotal > products.length && (
              <p className="mt-3 text-center text-xs text-ink-400">
                Showing {products.length} of {productsTotal} products
              </p>
            )}
          </>
        )}
      </section>
      </>
      )}

      {/* FOOTER */}
      <footer className={cls("border-t", t.footerBg, t.footerText, t.footerBorder)}>
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 sm:flex-row sm:px-6">
          <p
            className={cls(
              "text-sm font-extrabold",
              tpl !== "classic" && "font-display text-lg font-black uppercase tracking-[0.18em]"
            )}
          >
            {store.name}
          </p>

          {hasSocial && (
            <div className="flex items-center gap-3">
              {social.instagram && (
                <a
                  href={social.instagram}
                  target="_blank"
                  rel="noreferrer"
                  className={cls(
                    "hover:opacity-70",
                    tpl !== "classic" ? "text-white/60" : "text-ink-400"
                  )}
                >
                  <Icon name="instagram" size={16} />
                </a>
              )}
              {social.facebook && (
                <a
                  href={social.facebook}
                  target="_blank"
                  rel="noreferrer"
                  className={cls(
                    "hover:opacity-70",
                    tpl !== "classic" ? "text-white/60" : "text-ink-400"
                  )}
                >
                  <Icon name="facebook" size={16} />
                </a>
              )}
              {social.tiktok && (
                <a
                  href={social.tiktok}
                  target="_blank"
                  rel="noreferrer"
                  className={cls(
                    "hover:opacity-70",
                    tpl !== "classic" ? "text-white/60" : "text-ink-400"
                  )}
                >
                  <Icon name="tiktok" size={16} />
                </a>
              )}
            </div>
          )}

          {settings.showPoweredByBadge && (
            <Link
              to="/"
              className={cls(
                "flex items-center gap-2 text-xs font-bold hover:opacity-70",
                tpl !== "classic" ? "text-white/60" : "text-ink-400"
              )}
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-brand-500 text-white">
                <Icon name="logo" size={13} />
              </span>
              Powered by Brikoh
            </Link>
          )}
        </div>
      </footer>

      {/* WHATSAPP */}
      {settings.whatsappButtonEnabled && settings.whatsappNumber && (
        <a
          href={`https://wa.me/${settings.whatsappNumber.replace(/\D/g, "")}`}
          target="_blank"
          rel="noreferrer"
          className="sf-float fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:scale-105"
          aria-label="Chat on WhatsApp"
        >
          <Icon name="whatsapp" size={26} />
        </a>
      )}

      {/* VARIANT MODAL */}
      <Modal
        open={!!variantPick}
        onClose={() => setVariantPick(null)}
        title={variantPick?.name || ""}
        sub="Pick your option."
      >
        {variantPick?.variants?.map((v) => {
          const status = v.stockStatus;
          return (
            <button
              key={v.id}
              disabled={status === "OUT_OF_STOCK"}
              onClick={() => {
                add(variantPick, v);
                setVariantPick(null);
              }}
              className="mb-2 flex w-full items-center justify-between gap-3 rounded-xl border border-cream-200 px-4 py-3 text-left transition-all hover:border-brand-300 hover:shadow-sm disabled:opacity-50"
            >
              <div>
                <p className="text-sm font-bold">{v.name}</p>
                <p className="text-xs text-ink-400">
                  {fm(variantPrice(variantPick, v), DEFAULT_CURRENCY)}
                </p>
              </div>
              <Badge
                tone={status === "OUT_OF_STOCK" ? "danger" : status === "LOW_STOCK" ? "gold" : "green"}
              >
                {stockLabel(status)}
              </Badge>
            </button>
          );
        })}
      </Modal>

      {/* CART DRAWER */}
      {cartOpen && (
        <div className="fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-ink-900/50 backdrop-blur-[3px]"
            onClick={() => setCartOpen(false)}
          />

          <div className="anim-rise absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-cream-200 px-5 py-4">
              <h3 className="font-display text-lg font-extrabold">
                {result ? "Order & payment" : "Your basket"}
              </h3>
              <button
                className="rounded-lg p-2 text-ink-400 transition-colors hover:bg-cream-100 hover:text-ink-700"
                onClick={() => setCartOpen(false)}
                aria-label="Close cart"
              >
                <Icon name="x" size={18} />
              </button>
            </div>

            <div className="scrollbar-slim flex-1 overflow-y-auto">
              {result ? (
                <div className="px-5 py-6">
                  <div className="text-center">
                    <span
                      className={cls(
                        "mx-auto flex h-16 w-16 items-center justify-center rounded-full shadow-md",
                        result.provider === "bank_transfer"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-leaf-100 text-leaf-700"
                      )}
                    >
                      <Icon
                        name={result.provider === "bank_transfer" ? "bank" : "check"}
                        size={28}
                        strokeWidth={2.6}
                      />
                    </span>
                    <p className="mt-3 font-display text-xl font-extrabold">
                      Order {result.number}
                    </p>
                    <p className="mt-1 text-sm text-ink-400">
                      Total: {fm(rawNum(result.total), DEFAULT_CURRENCY)}
                    </p>
                    {result.discountAmount && rawNum(result.discountAmount) > 0 && <p className="text-sm text-leaf-700">Discount: {fm(rawNum(result.discountAmount), DEFAULT_CURRENCY)}</p>}
                    {result.deliveryFee && <p className="text-sm text-ink-500">Delivery: {fm(rawNum(result.deliveryFee), DEFAULT_CURRENCY)}</p>}
                    {result.brikohFeePayer === "CUSTOMER" && result.brikohFee && <p className="text-sm text-ink-500">Brikoh fee: {fm(rawNum(result.brikohFee), DEFAULT_CURRENCY)}</p>}
                  </div>

                  {result.provider === "flutterwave" && (
                    <div className="mt-6">
                      <div className="rounded-2xl border border-cream-200 bg-cream-50 p-4">
                        <div className="flex items-start gap-3">
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                            style={{ background: `linear-gradient(135deg, ${accent}, ${accent}DD)` }}
                          >
                            <Icon name="shield" size={19} />
                          </span>
                          <div>
                            <p className="text-sm font-extrabold">Secure Flutterwave checkout</p>
                            <p className="mt-1 text-xs leading-relaxed text-ink-400">
                              Continue in a new tab to complete payment. Keep this receipt open to see payment and delivery updates.
                            </p>
                          </div>
                        </div>
                      </div>

                      {result.redirectUrl && (
                        <a
                          href={result.redirectUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="sf-shine mt-4 flex items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-extrabold text-white shadow-lg"
                          style={{
                            background: `linear-gradient(135deg, ${accent}, ${accent}DD)`,
                            boxShadow: `0 14px 30px -12px ${accent}`,
                          }}
                        >
                          <Icon name="external" size={15} />
                          Continue to Flutterwave
                        </a>
                      )}

                      {!result.redirectUrl && (
                        <div className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-center text-xs font-bold text-red-600">
                          Flutterwave could not provide a payment link. Please try checkout again.
                        </div>
                      )}

                      {orderView?.status === "PAID" ? (
                        <p className="mt-3 rounded-xl bg-leaf-50 px-4 py-3 text-center text-sm font-semibold text-leaf-700">Payment confirmed. Your order is paid.</p>
                      ) : (
                        <p className="mt-3 text-center text-[11px] leading-relaxed text-ink-400">Your order is not considered paid until Flutterwave confirms it. This receipt checks for payment and fulfillment updates while it stays open.</p>
                      )}
                    </div>
                  )}

                  {result.provider === "bank_transfer" && result.bankDetails && (
                    <div className="mt-6">
                      <div className="rounded-2xl border border-cream-200 bg-white p-4 text-left shadow-sm">
                        <p className="text-xs font-extrabold uppercase tracking-wide text-ink-400">
                          Bank transfer
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-ink-400">
                          Transfer the exact order amount to the account below.
                        </p>

                        <div className="mt-4 space-y-3 text-sm">
                          <div className="flex justify-between gap-4">
                            <span className="text-ink-400">Bank</span>
                            <span className="font-bold">{result.bankDetails.bankName}</span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-ink-400">Account name</span>
                            <span className="text-right font-bold">
                              {result.bankDetails.accountName}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span className="text-ink-400">Account number</span>
                            <span className="font-bold tabular-nums">
                              {result.bankDetails.accountNumber}
                            </span>
                          </div>

                          <div className="mt-3 rounded-xl bg-cream-50 p-3">
                            <p className="text-[10px] font-extrabold uppercase tracking-wide text-ink-400">
                              Payment reference
                            </p>
                            <p className="mt-1 text-lg font-extrabold tracking-wide" style={{ color: accent }}>
                              {result.bankDetails.reference}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4">
                        {orderView?.status === "AWAITING_PAYMENT" ? (
                          <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
                            Payment submitted. The seller will review your payment.
                          </div>
                        ) : orderView?.status === "PAID" ? (
                          <div className="rounded-xl bg-leaf-50 px-4 py-3 text-sm font-semibold text-leaf-700">
                            Payment confirmed. Your order is paid.
                          </div>
                        ) : (
                          <>
                            <Button
                              onClick={markPaid}
                              disabled={markingPaid || loadingOrder}
                              className="mt-3 w-full"
                            >
                              {markingPaid ? (
                                <span className="flex items-center justify-center gap-2">
                                  <Spinner size={15} />
                                  Submitting…
                                </span>
                              ) : (
                                "I've paid"
                              )}
                            </Button>

                            <Button
                              variant="ghost"
                              onClick={() => fetchOrder(result.orderId)}
                              disabled={loadingOrder}
                              className="mt-2 w-full"
                            >
                              {loadingOrder ? "Checking…" : "Check payment status"}
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {orderView && (orderView.fulfillment || orderView.fulfillmentStatus || orderView.delivery) && (
                    <div className="mt-5 rounded-2xl border border-cream-200 bg-cream-50 p-4 text-left">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs font-extrabold uppercase tracking-wide text-ink-400">Order fulfillment</p>
                        {(orderView.fulfillment?.status || orderView.fulfillmentStatus) && (
                          <Badge tone="brand">{titleCase(String(orderView.fulfillment?.status || orderView.fulfillmentStatus).replace(/_/g, " "))}</Badge>
                        )}
                      </div>
                      {orderView.delivery?.optionName && <p className="mt-2 text-sm font-bold">{orderView.delivery.optionName}{orderView.delivery.kind ? ` · ${titleCase(orderView.delivery.kind)}` : ""}</p>}
                      {orderView.delivery?.fee != null && <p className="mt-1 text-xs text-ink-500">Delivery fee: {fm(rawNum(orderView.delivery.fee), DEFAULT_CURRENCY)}</p>}
                      {(orderView.delivery?.address || orderView.delivery?.city || orderView.delivery?.state) && <p className="mt-1 text-xs text-ink-500">Deliver to: {[orderView.delivery.address, orderView.delivery.city, orderView.delivery.state].filter(Boolean).join(", ")}</p>}
                      {orderView.delivery?.pickupAddressText && <p className="mt-1 text-xs text-ink-500">Pickup at {orderView.delivery.pickupAddressText}</p>}
                      {(orderView.fulfillment?.courierName || orderView.fulfillment?.courierPhone) && (
                        <p className="mt-2 text-xs text-ink-500">
                          {orderView.fulfillment.courierName || "Courier"}
                          {orderView.fulfillment.courierPhone ? ` · ${orderView.fulfillment.courierPhone}` : ""}
                        </p>
                      )}
                      {orderView.fulfillment?.shipmentReference && <p className="mt-1 text-xs text-ink-500">Shipment reference: {orderView.fulfillment.shipmentReference}</p>}
                      {orderView.fulfillment?.trackingUrl && (
                        <a href={orderView.fulfillment.trackingUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm font-extrabold text-brand-700 underline">
                          <Icon name="external" size={14} /> Track your order
                        </a>
                      )}
                      {(orderView.fulfillment?.events || orderView.fulfillment?.history || orderView.fulfillment?.statusHistory || orderView.fulfillmentHistory || orderView.fulfillmentStatusHistory || []).length > 0 && (
                        <ol className="mt-4 space-y-2 border-l-2 border-brand-100 pl-3">
                          {(orderView.fulfillment?.events || orderView.fulfillment?.history || orderView.fulfillment?.statusHistory || orderView.fulfillmentHistory || orderView.fulfillmentStatusHistory || []).map((entry, index) => (
                            <li key={entry.id || `${entry.status}-${index}`} className="relative text-xs">
                              <span className="absolute -left-[19px] top-1 h-2 w-2 rounded-full bg-brand-400 ring-2 ring-white" />
                              <p className="font-extrabold">{titleCase(String(entry.status || "Update").replace(/_/g, " "))}</p>
                              {entry.note && <p className="mt-0.5 text-ink-500">{entry.note}</p>}
                              {(entry.createdAt || entry.at) && <p className="mt-0.5 text-[10px] text-ink-400">{fdt(entry.createdAt || entry.at)}</p>}
                            </li>
                          ))}
                        </ol>
                      )}
                      {loadingOrder && <p className="mt-3 text-xs font-semibold text-ink-400">Refreshing order status…</p>}
                    </div>
                  )}

                  {err && (
                    <p className="mt-4 text-center text-xs font-bold text-danger-500">{err}</p>
                  )}

                  <Button
                    variant="ghost"
                    className="mt-4 w-full"
                    onClick={() => {
                      setCartOpen(false);
                      try { sessionStorage.removeItem(`brikoh.checkout.${subdomain}`); } catch { /* Storage may be unavailable. */ }
                      setResult(null);
                      setOrderView(null);
                      setErr("");
                    }}
                  >
                    Keep shopping
                  </Button>
                </div>
              ) : cart.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-cream-100 text-ink-300">
                    <Icon name="cart" size={24} />
                  </span>
                  <p className="font-bold text-ink-500">Your basket is empty</p>
                  <p className="text-xs text-ink-400">Tap "Add to cart" on anything you like.</p>
                </div>
              ) : (
                cart.map((l) => (
                  <div
                    key={l.key}
                    className="flex items-center gap-3 border-b border-cream-100 px-5 py-3.5 transition-colors hover:bg-cream-50/60"
                  >
                    <Thumb src={resolveImg(l.image)} className="h-12 w-12 rounded-lg ring-1 ring-black/5" />

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{l.name}</p>
                      <p className="text-xs text-ink-400">
                        {l.variantName ? `${l.variantName} · ` : ""}
                        {fm(l.price, DEFAULT_CURRENCY)}
                      </p>

                      <div className="mt-1.5 flex items-center gap-1.5">
                        <button
                          className="flex h-6 w-6 items-center justify-center rounded-md bg-cream-100 font-extrabold transition-colors hover:bg-cream-200"
                          onClick={() => bump(l.key, -1)}
                          aria-label="Less"
                        >
                          −
                        </button>
                        <span className="w-6 text-center text-sm font-extrabold tabular-nums">
                          {l.qty}
                        </span>
                        <button
                          className="flex h-6 w-6 items-center justify-center rounded-md bg-cream-100 font-extrabold transition-colors hover:bg-cream-200"
                          onClick={() => bump(l.key, 1)}
                          aria-label="More"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <span className="text-sm font-extrabold tabular-nums">
                      {fm(l.price * l.qty, DEFAULT_CURRENCY)}
                    </span>
                  </div>
                ))
              )}

              {cart.length > 0 && !result && (
                <div className="space-y-3.5 border-t border-cream-200 bg-cream-50 px-5 py-4">
                  <Input
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="Discount code (if you have one)"
                    className="uppercase"
                  />
  
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={customer.name}
                      onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                      placeholder="Full name"
                    />
                    <Input
                      value={customer.email}
                      onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
                      placeholder="Email"
                      type="email"
                    />
                  </div>
  
                  <Input
                    value={customer.phone}
                    onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
                    placeholder="Phone (optional)"
                    type="tel"
                  />
  
                  {deliveryOptions.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-ink-400">
                        Delivery or pickup
                      </p>
  
                      <div className="grid gap-2">
                        {visibleDeliveryOptions.map((option) => {
                          const active = deliveryOptionId === option.id;
                          const base = rawNum(option.baseFee);
                          return (
                            <div key={option.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeliveryOptionId(option.id);
                                  if (shipbubbleQuote) setShipbubbleQuoteCleared(true);
                                  setShipbubbleQuote(null);
                                  setShipbubbleChoice(null);
                                  setShipbubbleUnavailable(false);
                                  setShipbubbleRateError("");
                                  setErr("");
                                }}
                                disabled={checkingOut}
                                className={cls(
                                  "flex w-full items-center justify-between rounded-xl border-2 px-4 py-3 text-left transition-all",
                                  active
                                    ? "border-brand-500 bg-brand-50 shadow-sm"
                                    : "border-cream-200 bg-white hover:border-brand-300",
                                  checkingOut && "cursor-not-allowed opacity-70"
                                )}
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-extrabold">
                                    {option.name}
                                    <span className="ml-2 text-[10px] font-bold uppercase tracking-wide text-ink-400">
                                      {option.kind === "PICKUP" ? "Pickup" : "Delivery"}
                                    </span>
                                  </p>
                                  {option.description && (
                                    <p className="mt-0.5 truncate text-xs text-ink-400">
                                      {option.description}
                                    </p>
                                  )}
                                </div>
                                <span className="ml-3 shrink-0 text-sm font-extrabold tabular-nums">
                                  {option.provider === "SHIPBUBBLE" ? "Live courier prices" : base > 0 ? fm(base, DEFAULT_CURRENCY) : "Free"}
                                </span>
                              </button>
  
                              {active &&
                                option.kind === "PICKUP" &&
                                (option.pickupAddress || option.pickupAddressText || option.pickupLocation?.address || option.pickupInstructions || option.pickupHours) && (
                                  <p className="mt-2 flex items-start gap-1.5 rounded-xl border border-cream-200 bg-cream-50 px-3 py-2 text-xs leading-relaxed text-ink-500">
                                    <Icon
                                      name="pin"
                                      size={13}
                                      className="mt-0.5 shrink-0 text-ink-400"
                                    />
                                    <span>
                                      {option.pickupAddress || option.pickupAddressText || option.pickupLocation?.address}
                                      {option.pickupInstructions && <span className="block">{option.pickupInstructions}</span>}
                                      {option.pickupHours && <span className="block">Hours: {option.pickupHours}</span>}
                                    </span>
                                  </p>
                                )}
                            </div>
                          );
                        })}
                      </div>
  
                      {selectedDelivery?.kind === "DELIVERY" && (
                        <div className="mt-2 grid gap-2 rounded-xl border border-cream-200 bg-cream-50 p-3">
                          <p className="text-[10px] font-extrabold uppercase tracking-wide text-ink-400">
                            Delivery address
                          </p>
                          <Input
                            value={addr.address}
                            maxLength={500}
                            onChange={(e) => setAddr({ ...addr, address: e.target.value })}
                            placeholder="Street address"
                            disabled={checkingOut}
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <Input
                              value={addr.city}
                              maxLength={120}
                              onChange={(e) => setAddr({ ...addr, city: e.target.value })}
                              placeholder="City"
                              disabled={checkingOut}
                            />
                            <Input
                              value={addr.state}
                              maxLength={120}
                              onChange={(e) => setAddr({ ...addr, state: e.target.value })}
                              placeholder="State"
                              disabled={checkingOut}
                            />
                          </div>
                          <Input
                            type="tel"
                            value={addr.phone}
                            maxLength={30}
                            onChange={(e) => setAddr({ ...addr, phone: e.target.value })}
                            placeholder="Delivery phone (required)"
                            disabled={checkingOut}
                          />
                          <Input
                            value={addr.instructions}
                            maxLength={500}
                            onChange={(e) =>
                              setAddr({ ...addr, instructions: e.target.value })
                            }
                            placeholder="Delivery instructions (optional)"
                            disabled={checkingOut}
                          />
                          {selectedDelivery?.provider === "SHIPBUBBLE" && <div className="space-y-2">
                            <p className="text-xs text-ink-500">
                              {ratesBusy
                                ? "Getting live courier prices…"
                                : shipbubbleQuoteCleared && !shipbubbleQuote
                                  ? "Your cart or delivery details changed. Updating courier prices automatically…"
                                  : !customer.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim()) || !addr.address.trim() || !addr.city.trim() || !addr.state.trim() || !addr.phone.trim()
                                    ? "Enter your name, valid email and delivery details to see live courier prices."
                                    : "Live courier prices update automatically when your cart or delivery details change."}
                            </p>
                            {shipbubbleRateError && <p className="text-xs font-semibold text-amber-700">{shipbubbleRateError}</p>}
                            {shipbubbleUnavailable && <button type="button" className="text-xs font-bold text-brand-600" onClick={() => { setShipbubblePickupAddressInvalid(false); setShipbubbleUnavailable(false); setShipbubbleRateError(""); }}>Retry courier prices</button>}
                            {shipbubbleQuote && (!shipbubbleQuote.options?.length) && <p className="text-xs text-ink-500">No live courier prices are available for this destination. Choose manual delivery or pickup instead.</p>}
                            {shipbubbleQuote?.packageSize && <p className="text-xs text-ink-500">{shipbubbleQuote.packageSize} parcel{shipbubbleQuote.estimatedWeightKg != null ? ` · estimated ${shipbubbleQuote.estimatedWeightKg} kg` : ""}{shipbubbleQuote.expiresAt ? ` · rates expire ${new Date(shipbubbleQuote.expiresAt).toLocaleTimeString()}` : ""}</p>}
                            {shipbubbleQuote?.options?.map((choice: any, index: number) => <button type="button" key={`${choice.courierId}-${choice.serviceCode}-${index}`} onClick={() => setShipbubbleChoice(choice)} className={cls("flex w-full items-center justify-between rounded-lg border p-3 text-left", shipbubbleChoice === choice ? "border-brand-500 bg-brand-50" : "border-cream-200 bg-white")}>
                              <span><span className="block text-sm font-bold">{choice.name}</span>{choice.deliveryEta && <span className="text-xs text-ink-400">{choice.deliveryEta}</span>}</span><span className="font-extrabold">{fm(rawNum(choice.fee), choice.currency || DEFAULT_CURRENCY)}</span>
                            </button>)}
                          </div>}
                        </div>
                      )}
                    </div>
                  )}
  
                  {deliveryOptions.length === 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-800">
                      Delivery is not available for this store yet. Shipbubble needs a Main Branch address plus shipping weight, category, and package size on the products; the seller can also configure manual delivery/pickup.
                    </div>
                  )}
                  {availablePaymentMethods.length > 0 && (
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-xs font-extrabold uppercase tracking-wide text-ink-400">
                          Payment method
                        </p>
                        {flutterwaveAvailable && (
                          <span className="text-[10px] font-bold text-leaf-600">
                            Secure checkout
                          </span>
                        )}
                      </div>
  
                      <div className="grid gap-2">
                        {flutterwaveAvailable && (
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentMethod("flutterwave");
                              setErr("");
                            }}
                            disabled={checkingOut}
                            className={cls(
                              "flex items-center justify-between rounded-xl border-2 px-4 py-3 text-left transition-all",
                              paymentMethod === "flutterwave"
                                ? "border-brand-500 bg-brand-50 shadow-sm"
                                : "border-cream-200 bg-white hover:border-brand-300",
                              checkingOut && "cursor-not-allowed opacity-70"
                            )}
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className="flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm"
                                style={{ background: `linear-gradient(135deg, ${accent}, ${accent}DD)` }}
                              >
                                <Icon name="shield" size={18} />
                              </span>
                              <div>
                                <p className="text-sm font-extrabold">Pay online</p>
                                <p className="mt-0.5 text-xs text-ink-400">
                                  Card, bank & other Flutterwave options
                                </p>
                              </div>
                            </div>
                            <span
                              className="flex h-5 w-5 items-center justify-center rounded-full border-2"
                              style={
                                paymentMethod === "flutterwave"
                                  ? { borderColor: accent, background: accent }
                                  : undefined
                              }
                            >
                              {paymentMethod === "flutterwave" && (
                                <span className="h-2 w-2 rounded-full bg-white" />
                              )}
                            </span>
                          </button>
                        )}
  
                        {bankTransferAvailable && (
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentMethod("bank_transfer");
                              setErr("");
                            }}
                            disabled={checkingOut}
                            className={cls(
                              "flex items-center justify-between rounded-xl border-2 px-4 py-3 text-left transition-all",
                              paymentMethod === "bank_transfer"
                                ? "border-brand-500 bg-brand-50 shadow-sm"
                                : "border-cream-200 bg-white hover:border-brand-300",
                              checkingOut && "cursor-not-allowed opacity-70"
                            )}
                          >
                            <div className="flex items-center gap-3">
                              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cream-100 text-ink-600">
                                <Icon name="bank" size={18} />
                              </span>
                              <div>
                                <p className="text-sm font-extrabold">Bank transfer</p>
                                <p className="mt-0.5 text-xs text-ink-400">
                                  Pay directly to the seller
                                </p>
                              </div>
                            </div>
                            <span
                              className="flex h-5 w-5 items-center justify-center rounded-full border-2"
                              style={
                                paymentMethod === "bank_transfer"
                                  ? { borderColor: accent, background: accent }
                                  : undefined
                              }
                            >
                              {paymentMethod === "bank_transfer" && (
                                <span className="h-2 w-2 rounded-full bg-white" />
                              )}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
  
                  {availablePaymentMethods.length === 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                      <p className="text-xs font-extrabold text-amber-800">
                        Payment isn't configured
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-amber-700">
                        This store hasn't configured a payment method yet.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {cart.length > 0 && !result && (
              <div className="space-y-3.5 border-t border-cream-200 bg-cream-50 px-5 py-4 shadow-[0_-8px_20px_-16px_rgba(0,0,0,0.2)]">
                {err && <p className="text-xs font-bold text-danger-500">{err}</p>}

                <div className="flex justify-between text-sm"><span>Product subtotal</span><span>{fm(subtotal + productDiscount, DEFAULT_CURRENCY)}</span></div>
                {productDiscount > 0 && <div className="flex justify-between text-sm text-leaf-700"><span>Product discount</span><span>−{fm(productDiscount, DEFAULT_CURRENCY)}</span></div>}
                {code.trim() && <p className="text-xs text-ink-500">The server will validate your discount code and confirm the final total at checkout.</p>}

                {selectedDelivery && (
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-ink-500">
                            {selectedDelivery.provider === "SHIPBUBBLE" && shipbubbleChoice?.name ? `Delivery · ${shipbubbleChoice.name}` : "Delivery"}
                    </span>
                    <span className="text-sm font-extrabold tabular-nums">
                      {selectedDelivery.provider === "SHIPBUBBLE" && !shipbubbleChoice ? "Choose a courier for live pricing" : deliveryFee > 0 ? fm(deliveryFee, DEFAULT_CURRENCY) : "Free"}
                    </span>
                  </div>
                )}

                {paymentMethod === "flutterwave" && commission?.feePayer === "CUSTOMER" && <div className="flex justify-between text-sm"><span>Brikoh fee</span><span>{fm(commissionFee, DEFAULT_CURRENCY)}</span></div>}
                {paymentMethod === "flutterwave" && commission?.feePayer === "MERCHANT" && <p className="text-xs text-ink-500">The seller pays the Brikoh commission.</p>}

                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-ink-500">{code.trim() ? "Estimated total" : "Total"}</span>
                  <span className="font-display text-xl font-extrabold tabular-nums">
                    {fm(cartTotal, DEFAULT_CURRENCY)}
                  </span>
                </div>

                <button
                  onClick={checkout}
                  disabled={checkingOut || availablePaymentMethods.length === 0 || deliveryOptions.length === 0}
                  className="sf-shine flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-[15px] font-extrabold text-white shadow-lg transition-all disabled:cursor-not-allowed disabled:opacity-60"
                  style={{
                    background: `linear-gradient(135deg, ${accent}, ${accent}DD)`,
                    boxShadow: `0 14px 30px -12px ${accent}`,
                  }}
                >
                  {checkingOut ? (
                    <>
                      <Spinner size={16} />
                      {paymentMethod === "flutterwave" ? "Connecting to Flutterwave…" : "Placing order…"}
                    </>
                  ) : (
                    <>
                      <Icon name="shield" size={16} />
                      {paymentMethod === "bank_transfer" ? "Place order" : "Pay securely with Flutterwave"}
                    </>
                  )}
                </button>

                {paymentMethod === "flutterwave" && flutterwaveAvailable && (
                  <div className="flex items-center justify-center gap-2 text-center">
                    <Icon name="shield" size={12} className="text-ink-300" />
                    <p className="text-[10px] leading-relaxed text-ink-400">
                      Secure payment powered by Flutterwave. Your order receipt stays open while you pay.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
