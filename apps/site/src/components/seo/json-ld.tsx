export interface JsonLdProps {
  readonly data: Record<string, unknown> | readonly Record<string, unknown>[];
}

export function JsonLd({ data }: JsonLdProps) {
  const payload = Array.isArray(data) ? data : [data];
  return (
    <>
      {payload.map((entry, idx) => (
        <script
          key={`jsonld-${String(idx)}`}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(entry) }}
        />
      ))}
    </>
  );
}
