/** The path to every field, such as `rules.minBetCents`. A list's items share its path. */
type FieldPath<Value, Prefix extends string = ""> =
  Value extends ReadonlyArray<infer Item>
    ? FieldPath<Item, Prefix>
    : Value extends object
      ? {
          [Key in keyof Value & (string | number)]-?:
            `${Prefix}${Key}` | FieldPath<Value[Key], `${Prefix}${Key}.`>;
        }[keyof Value & (string | number)]
      : never;

/** The path of every field in `Stored` that `State` no longer has. */
export type StaleField<Stored, State> = Exclude<
  FieldPath<Stored>,
  FieldPath<State>
>;

/** Fails the typecheck with any path it's given. */
export type None<Path extends never> = Path;
