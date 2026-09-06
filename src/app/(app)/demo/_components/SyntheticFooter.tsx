/**
 * The persistent synthetic-data disclosure. A7.
 *
 * It is a footer note rather than a dismissible banner on purpose: someone who lands three
 * screens deep from a shared link needs to know what they are looking at, and an
 * acknowledgement they never gave should not hide it from them.
 */
export function SyntheticFooter({
  disclosure,
  notAdvice,
}: {
  readonly disclosure: string;
  readonly notAdvice: string;
}) {
  return (
    <footer className="mt-2 border-t border-border pt-4 text-2xs leading-relaxed text-fg-faint">
      <p>{disclosure}</p>
      <p className="mt-1.5">{notAdvice}</p>
      <p className="mt-1.5">
        Panelist is not affiliated with, endorsed by, or sponsored by any platform named. All
        marks belong to their owners.
      </p>
    </footer>
  );
}
