import next from "@mirelnan/eslint-config/next";
import { folderNames, sliceBoundaries } from "@mirelnan/eslint-config/slice-boundaries";
import { defineConfig } from "eslint/config";

/**
 * The web app's dependency rule (ADR 0020): `app` → `features` → `components` / `server` / `lib` → packages. A feature
 * never imports another, and `components/` and `lib/` never import a feature.
 */
export const boundaries = sliceBoundaries({
  slicesDir: "src/features",
  slices: folderNames(new URL("./src/features", import.meta.url)),
  alias: "@/features",
  sharedDirs: ["src/components", "src/lib"],
  messages: {
    slice:
      "A feature never imports another (ADR 0020): move what both need to server/, lib/ or components/, or pass it in through a slot from app/.",
    shared:
      "Shared folders never import a feature (ADR 0020): the feature imports the shared code, not the other way round.",
  },
});

export default defineConfig(
  next,
  {
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  ...boundaries,
);
