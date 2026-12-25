"use client";

import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";

type Kind = "brand" | "category";

type RateRow = {
  id: string;
  name: string;
  shipping_per_unit: number | null;
  free_shipping: boolean;
};

type Draft = { rate: string; free: boolean };

function draftFor(row: RateRow): Draft {
  return { rate: row.shipping_per_unit != null ? String(row.shipping_per_unit) : "", free: row.free_shipping };
}

function RateList({
  kind,
  rows,
  onSaved,
}: {
  kind: Kind;
  rows: RateRow[];
  onSaved: (row: RateRow) => void;
}) {
  const [query, setQuery] = useState("");
  const [onlyConfigured, setOnlyConfigured] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyConfigured && r.shipping_per_unit == null && !r.free_shipping) return false;
      return !q || r.name.toLowerCase().includes(q);
    });
  }, [rows, query, onlyConfigured]);

  const configuredCount = rows.filter((r) => r.shipping_per_unit != null || r.free_shipping).length;
  const label = kind === "brand" ? "brands" : "categories";

  async function save(row: RateRow) {
    const draft = drafts[row.id] ?? draftFor(row);
    const rateText = draft.rate.trim();
    if (rateText !== "" && (!Number.isFinite(Number(rateText)) || Number(rateText) < 0)) {
      toast.error("Enter a rate of 0 or more, or leave it empty");
      return;
    }
    setSavingId(row.id);
    try {
      const res = await fetch("/api/admin/marketing/shipping-rates", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind,
          id: row.id,
          shipping_per_unit: rateText === "" ? null : Number(rateText),
          free_shipping: draft.free,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to save");
      onSaved(data as RateRow);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      toast.success(`Saved shipping for ${row.name}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${label}…`}
          className="min-w-0 flex-1 rounded-lg border border-gray-3 bg-white px-3 py-2 text-sm outline-none focus:border-blue"
        />
        <label className="flex items-center gap-2 text-xs text-meta-3">
          <input
            type="checkbox"
            checked={onlyConfigured}
            onChange={(e) => setOnlyConfigured(e.target.checked)}
          />
          Only configured ({configuredCount})
        </label>
      </div>
      <div className="max-h-80 overflow-y-auto rounded-lg border border-gray-3">
        {visible.length === 0 ? (
          <p className="p-3 text-sm text-meta-3">No {label} match.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-gray-1 text-left text-xs text-meta-3">
              <tr>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">₹ per unit</th>
                <th className="px-3 py-2 font-medium">Always free</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-3">
              {visible.map((row) => {
                const draft = drafts[row.id] ?? draftFor(row);
                const dirty =
                  draft.rate !== draftFor(row).rate || draft.free !== draftFor(row).free;
                return (
                  <tr key={row.id}>
                    <td className="px-3 py-2">{row.name}</td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={draft.rate}
                        disabled={draft.free}
                        placeholder="Not set"
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [row.id]: { ...draft, rate: e.target.value } }))
                        }
                        className="w-24 rounded-md border border-gray-3 px-2 py-1 text-sm disabled:bg-gray-1"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={draft.free}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [row.id]: { ...draft, free: e.target.checked } }))
                        }
                        aria-label={`Always free shipping for ${row.name}`}
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        disabled={!dirty || savingId === row.id}
                        onClick={() => void save(row)}
                        className="rounded-md bg-blue px-3 py-1 text-xs font-medium text-white disabled:opacity-40"
                      >
                        {savingId === row.id ? "Saving…" : "Save"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/** Admin → Marketing → Settings: shipping rate and "always free" switch per brand and category. */
export default function ShippingRatesPanel() {
  const [brands, setBrands] = useState<RateRow[] | null>(null);
  const [categories, setCategories] = useState<RateRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/marketing/shipping-rates", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Could not load shipping rates");
        if (cancelled) return;
        setBrands(data.brands ?? []);
        setCategories(data.categories ?? []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load shipping rates");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const replace = (setter: typeof setBrands) => (row: RateRow) =>
    setter((prev) => (prev ? prev.map((r) => (r.id === row.id ? row : r)) : prev));

  return (
    <section className="rounded-2xl border border-gray-3 bg-white p-6 space-y-4 max-w-4xl">
      <h2 className="text-lg font-semibold">Shipping by brand / category</h2>
      <div className="space-y-1 text-sm text-meta-3">
        <p>
          Rate used per unit: the product&apos;s own &quot;Shipping per unit&quot; first, then its
          brand&apos;s rate, then its category&apos;s rate, then the ₹99 default. Leave a rate empty
          (or 0) to fall through to the next rule.
        </p>
        <p>
          &quot;Always free&quot; makes every product of that brand or category ship free at any
          order value. It overrides rates, the free-shipping threshold and the exclusions above. A
          single product can also be marked free on its own edit page.
        </p>
        <p>
          Below the free-shipping threshold, every item pays its rate. Above it, items ship free
          unless their brand or category is in the exclusions above.
        </p>
      </div>
      {error ? (
        <p className="text-sm text-red">{error}</p>
      ) : brands == null || categories == null ? (
        <p className="text-sm text-meta-3">Loading…</p>
      ) : (
        <div className="grid gap-6">
          <div>
            <h3 className="mb-2 text-sm font-semibold text-dark">Brands</h3>
            <RateList kind="brand" rows={brands} onSaved={replace(setBrands)} />
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-dark">Categories</h3>
            <RateList kind="category" rows={categories} onSaved={replace(setCategories)} />
          </div>
        </div>
      )}
    </section>
  );
}
