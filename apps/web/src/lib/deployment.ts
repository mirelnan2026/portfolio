/**
 * True only on the production deployment on Vercel. Previews and local builds are not, so they are never
 * indexed. Read at build time (`VERCEL_ENV` is a Vercel system variable, declared in turbo.json).
 */
export function isProductionDeployment(): boolean {
  return process.env.VERCEL_ENV === "production";
}

/**
 * The values `next.config.ts` inlines for the debug tools (ADR 0021). On production both are empty, so
 * `process.env.DEBUG_TOOLS === "true"` is false at build and the bundler drops every debug component; elsewhere
 * (previews, local and CI builds) the tools are on, and `DEBUG_BUILD` says which deployment a copied result came
 * from. Derived from Vercel's own variables: there is nothing to set, so nothing to set wrongly on production.
 */
export function debugToolsEnv(env: Readonly<Record<string, string | undefined>>): {
  DEBUG_TOOLS: string;
  DEBUG_BUILD: string;
} {
  if (env.VERCEL_ENV === "production") return { DEBUG_TOOLS: "", DEBUG_BUILD: "" };
  const environment = env.VERCEL_ENV ?? "local";
  const commit = env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7);
  return {
    DEBUG_TOOLS: "true",
    DEBUG_BUILD: commit === undefined || commit === "" ? environment : `${environment}@${commit}`,
  };
}
