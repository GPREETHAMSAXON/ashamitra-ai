/** Marks a section that a later build step fills in. */
export function ComingNext({ step, title, items }: { step: number; title: string; items: string[] }) {
  return (
    <section className="rounded-lg border border-dashed border-teal/40 bg-teal-light/30 p-4">
      <h3 className="font-semibold text-teal-dark">
        {title} <span className="ml-2 text-xs font-normal text-ink-muted">arrives in Step {step}</span>
      </h3>
      <ul className="mt-2 list-disc pl-5 text-sm text-ink-soft">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </section>
  );
}
