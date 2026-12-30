import { cn } from "@/lib/utils";

export type FactRow = {
  readonly label: string;
  /** Goes right after the label. */
  readonly note?: string;
  readonly value: string;
};

/** A titled list of facts, as the rules dialog shows them. */
export type FactGroup = {
  readonly title: string;
  readonly rows: ReadonlyArray<FactRow>;
  /** Goes under the rows. */
  readonly note?: string;
};

/** A heading in the rules dialog. */
export const FACT_HEADING = "caps text-heading text-accent mb-1.5";

export function FactList({
  groups,
  className,
}: {
  groups: ReadonlyArray<FactGroup>;
  className?: string;
}) {
  return (
    <div className={cn("bar:columns-2 gap-12", className)}>
      {groups.map((group) => (
        <section key={group.title} className="break-inside-avoid not-last:mb-5">
          <h3 className={FACT_HEADING}>{group.title}</h3>
          <dl
            className="bar:grid-cols-[10.5rem_minmax(0,1fr)] grid
              grid-cols-[10rem_minmax(0,1fr)] gap-x-4 gap-y-1"
          >
            {group.rows.map((row) => (
              <div key={row.label} className="contents">
                <dt className="text-text-muted">
                  {row.label}
                  {row.note !== undefined && (
                    <span className="text-text"> {row.note}</span>
                  )}
                </dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
          {group.note !== undefined && (
            <p className="text-text-muted mt-1.5">{group.note}</p>
          )}
        </section>
      ))}
    </div>
  );
}
