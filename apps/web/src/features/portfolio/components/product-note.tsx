import type { Industry, Product } from "@mirelnan/domain";
import { ExternalLink } from "@/components/external-link";

/** A public product a role worked on, in one line: its industry and its name, linked to its public page. */
export function ProductNote({ product, industry }: { product: Product; industry?: Industry }) {
  return (
    <p className="font-mono text-xs text-muted-foreground">
      Product{industry === undefined ? "" : ` · ${industry.name}`} ·{" "}
      <ExternalLink href={product.url} variant="emphasis">
        {product.name}
      </ExternalLink>
    </p>
  );
}
