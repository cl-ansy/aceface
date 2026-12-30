// en-US grouping, so the output doesn't depend on the browser's locale.
const countFormat = new Intl.NumberFormat("en-US");

/** A number of things that aren't credits, such as rounds: "2,140". */
export function formatCount(count: number): string {
  return countFormat.format(count);
}
