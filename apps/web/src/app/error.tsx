"use client";

import { ErrorNotice } from "@/components/error-notice";

/**
 * Shown in place of a page that failed in the browser; the root layout's header and footer stay. Pages are
 * prerendered, so a server error fails the build instead of reaching a visitor.
 */
export default function PageError({ retry }: { error: unknown; retry: () => void }) {
  return <ErrorNotice retry={retry} />;
}
