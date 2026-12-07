import base from "@mirelnan/eslint-config/base";
import { folderNames, sliceBoundaries } from "@mirelnan/eslint-config/slice-boundaries";
import { defineConfig } from "eslint/config";

export default defineConfig(
  base,
  {
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@mirelnan/db", "@mirelnan/db/*", "@mirelnan/cv-data", "@mirelnan/cv-data/*"],
              message:
                "The AI layer reads data through the repository ports of @mirelnan/domain only.",
            },
            {
              group: ["drizzle-orm", "drizzle-orm/*", "pg", "@neondatabase/*", "@upstash/*"],
              message:
                "The AI layer does no I/O: database and rate-limit clients belong in the apps.",
            },
            {
              group: ["react", "react-dom", "next", "next/*"],
              message: "The AI layer is framework-free: UI code belongs in apps/web.",
            },
          ],
        },
      ],
    },
  },
  // One folder per capability (ADR 0020): none imports another, and shared/ imports none of them.
  ...sliceBoundaries({
    slicesDir: "src",
    slices: folderNames(`${import.meta.dirname}/src`, { except: ["shared"] }),
    sharedDirs: ["src/shared"],
    messages: {
      slice: "A capability never imports another (ADR 0020): move what both need to src/shared/.",
      shared:
        "src/shared/ never imports a capability (ADR 0020): the capability imports the shared code.",
    },
  }),
);
