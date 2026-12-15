import Link from "next/link";
import { ExternalLink } from "@/components/external-link";

/**
 * The site's contact line: the email address and LinkedIn, from the profile, the accessibility statement, then the
 * reference pages the root layout passes behind their flags (the MCP server's), each a same-tab link.
 */
export function SiteFooter({
  name,
  email,
  linkedinUrl,
  pages = [],
}: {
  name: string;
  email: string;
  linkedinUrl: string;
  pages?: readonly { href: string; label: string }[];
}) {
  return (
    <footer id="contact" className="border-t">
      <div className="mx-auto flex max-w-5xl flex-wrap items-baseline justify-between gap-x-8 gap-y-3 px-4 py-10 sm:px-6">
        <p className="font-semibold tracking-tight">{name}</p>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <li>
            <a href={`mailto:${email}`} className="underline underline-offset-4">
              {email}
            </a>
          </li>
          <li>
            <ExternalLink href={linkedinUrl}>LinkedIn</ExternalLink>
          </li>
          <li>
            <Link href="/accessibility" className="underline underline-offset-4">
              Accessibility
            </Link>
          </li>
          {pages.map(({ href, label }) => (
            <li key={href}>
              <Link href={href} className="underline underline-offset-4">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
