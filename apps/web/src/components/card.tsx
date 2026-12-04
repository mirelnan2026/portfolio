import { cn } from "cn";
import type { HTMLAttributes } from "react";

type CardTag = "article" | "aside" | "div" | "li";

/**
 * The page's one card surface: a rounded, bordered `background` box with a fixed 20px padding. On a band the card
 * keeps the page background (in dark, `card` equals the band). No variants: the element comes from `as`, so each card
 * keeps its meaning (an article, a list item, an aside), and `className` adds placement and layout only (grid, flex,
 * sticky, display), never another padding or colour.
 */
export function Card({
  as: Tag = "div",
  className,
  ...props
}: { as?: CardTag } & HTMLAttributes<HTMLElement>) {
  return (
    <Tag
      data-slot="card"
      className={cn("rounded-xl border bg-background p-5", className)}
      {...props}
    />
  );
}
