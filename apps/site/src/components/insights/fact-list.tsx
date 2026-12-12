export interface FactListItem {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

/** Label/value pairs in a responsive grid (setup checklists and similar quick facts). */
export function FactList({ items }: { readonly items: readonly FactListItem[] }) {
  if (items.length === 0) {
    return null;
  }
  return (
    <dl className="grid grid-cols-1 overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-2">
      {items.map((item) => (
        <div
          key={item.id}
          className="flex flex-col gap-0.5 border-b border-border px-4 py-3 sm:[&:nth-last-child(-n+2)]:border-b-0"
        >
          <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{item.label}</dt>
          <dd className="text-[15px] leading-[22px] break-words text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
