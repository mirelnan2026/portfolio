import { CodeXmlIcon } from "lucide-react";
import type { ReactNode } from "react";
import { LinkCard } from "@/components/link-card";
import { SectionHeading } from "@/components/section-heading";

/**
 * The page's last section, for the technical reader (owner decision, 2026-12-15): the source code, from the "This
 * portfolio" case study's own link, and what the page adds behind its flags (`children`: the MCP server's card; the
 * project-docs search will add a third). The hero stays for recruiters. Not in the header's section links: these are
 * ways out to a page or a repository, not part of the CV, and the inline row has no room left.
 */
export function ForDevelopers({
  repositoryUrl,
  children,
}: {
  repositoryUrl: string | null;
  children?: ReactNode;
}) {
  return (
    <section id="for-developers" aria-labelledby="for-developers-title" className="@container">
      <SectionHeading id="for-developers-title">For developers</SectionHeading>
      <ul className="grid gap-4 @2xl:grid-cols-2">
        {children}
        {repositoryUrl !== null && (
          <li className="grid">
            <LinkCard
              href={repositoryUrl}
              title="Source code on GitHub"
              description="The code of this site: the AI features, the MCP server, the tests and the architecture decisions."
              icon={CodeXmlIcon}
              headingLevel={3}
              external
            />
          </li>
        )}
      </ul>
    </section>
  );
}
