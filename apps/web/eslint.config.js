import next from "@mirelnan/eslint-config/next";
import { defineConfig } from "eslint/config";
import { boundaryConfigs, featureNames } from "./eslint.boundaries.js";

export default defineConfig(
  next,
  {
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  // Features never import each other, shared folders never import a feature (ADR 0020).
  ...boundaryConfigs(featureNames(new URL("./src/features", import.meta.url))),
);
