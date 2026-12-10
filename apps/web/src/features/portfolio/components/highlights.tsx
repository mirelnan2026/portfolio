import { Card } from "@/components/card";
import type { HighlightCard } from "../highlights";
import { OwnedBadge } from "@/components/owned-badge";
import { SectionHeading } from "@/components/section-heading";

/** The four featured achievements, of the roles and the personal projects, in the order their rank sets in the data. */
export function Highlights({ cards }: { cards: HighlightCard[] }) {
  if (cards.length === 0) {
    return null;
  }

  return (
    <section id="highlights" aria-labelledby="highlights-title" className="@container">
      <SectionHeading id="highlights-title">Highlights</SectionHeading>
      <ul className="grid gap-4 @2xl:grid-cols-2">
        {cards.map((card) => (
          <li key={card.title}>
            <Card as="article" className="flex h-full flex-col gap-2.5">
              <h3 className="font-semibold">{card.title}</h3>
              <p className="text-prose">{card.body}</p>
              <p className="mt-auto flex flex-wrap items-center gap-x-2.5 pt-1.5 font-mono text-xs text-muted-foreground">
                {card.owned && <OwnedBadge />}
                {card.href === null ? (
                  <span>{card.place}</span>
                ) : (
                  <a href={card.href} className="underline-offset-4 hover:underline">
                    {card.place}
                  </a>
                )}
              </p>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
