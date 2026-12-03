import type { SiteCard } from "@/lib/api";

export const TYPES: [value: string, label: string][] = [
  ["INDEPENDENT", "Independent"],
  ["ASSISTED", "Assisted"],
  ["MEMORY_CARE", "Memory care"],
];
const typeLabel = (type: string) => TYPES.find(([value]) => value === type)?.[1] ?? type;

/** A site as a card: name, type, address, phone, email and time zone. */
export function SiteCardView({ site }: { site: SiteCard }) {
  return (
    <article className="h-full rounded-xl border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 break-words text-base font-semibold">{site.name ?? "Unnamed site"}</h2>
        {site.type && <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-dark">{typeLabel(site.type)}</span>}
      </div>
      <dl className="mt-3 space-y-1 text-sm text-muted">
        <div>{site.address ?? "No address"}</div>
        <div>{site.contact ?? "No phone"}</div>
        <div className="break-all">{site.email ?? "No email"}</div>
      </dl>
    </article>
  );
}
