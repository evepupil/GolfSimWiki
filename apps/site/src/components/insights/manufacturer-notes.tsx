/** Verbatim research notes about what the manufacturer does and does not publish. */
export function ManufacturerNotes({ notes }: { readonly notes: readonly string[] }) {
  if (notes.length === 0) {
    return null;
  }
  return (
    <ul className="flex max-w-4xl flex-col gap-2">
      {notes.map((note) => (
        <li
          key={note}
          className="rounded-lg border border-border bg-card px-4 py-3 text-sm leading-6 break-words text-foreground"
        >
          {note}
        </li>
      ))}
    </ul>
  );
}
