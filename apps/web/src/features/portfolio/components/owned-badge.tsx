import { CheckIcon } from "lucide-react";

/**
 * "Owned" on a highlight: a teal pill with a check mark. The word carries the meaning, so it still reads where the
 * pill's background is gone (forced colours); the check is decoration. Contributed work gets no label at all.
 */
export function OwnedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 align-middle font-mono text-xs font-medium whitespace-nowrap text-brand">
      <CheckIcon aria-hidden="true" className="size-3" strokeWidth={3} />
      Owned
    </span>
  );
}
