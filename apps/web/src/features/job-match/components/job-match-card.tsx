import { ListChecksIcon } from "lucide-react";
import { LinkCard } from "@/components/link-card";

/** The home page's way into job match: a card beside the hero (under it on phones), named as the page is everywhere. */
export function JobMatchCard() {
  return (
    <LinkCard
      href="/job-match"
      title="Match me to your role"
      description="Paste a job description and see how the CV matches each requirement."
      icon={ListChecksIcon}
      headingLevel={2}
    />
  );
}
