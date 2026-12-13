/**
 * Which technologies a text names, and how each relates to the CV's skills: one of them (`skill`), another name for one
 * of them (`alias`), a technology that does the same job as one of them (`related`), or one with no equivalent in the
 * CV (`missing`). Job match and the chat both read it, so they never disagree on what "Vue" means for this CV (owner
 * decision, 2026-12-12). The lists are the owner's, kept short: an entry names only a technology the CV does not, and
 * the `cv-data` tests fail when one becomes a skill. At run time a skill always wins over a list, so an entry left
 * behind changes nothing.
 *
 * Matching ignores case and the usual spellings ("Vue", "vue", "VUE", "Vue.js", "VueJS", "vue js") and finds whole
 * words only ("Vue" is never found in "Value"). A name that is also a common English word ("Less", "Flow", "Render",
 * "SAFe", "Express", "Next", a bare "Lambda" or ".NET") is left out, so an ordinary sentence never reads as a technology.
 */

/** A technology the CV does not name, and the CV skills (by slug) that do the same job. */
export interface RelatedTechnology {
  /** Its names; the first is the one shown ("similar to Vue.js"). */
  names: readonly string[];
  relatedTo: readonly string[];
}

/** Another name for a CV skill (same product or a part of it the CV's name covers). */
export interface SkillAlias {
  names: readonly string[];
  skill: string;
}

export const relatedTechnologies: readonly RelatedTechnology[] = [
  // Frontend
  {
    names: ["Vue.js", "Vue"],
    relatedTo: ["react", "angular"],
  },
  { names: ["Svelte"], relatedTo: ["react", "angular"] },
  { names: ["SolidJS"], relatedTo: ["react", "angular"] },
  { names: ["Ember.js", "Ember"], relatedTo: ["react", "angular"] },
  { names: ["Backbone.js"], relatedTo: ["react", "angular"] },
  // Lit's own names only: a bare "Lit" is an English word.
  { names: ["Lit-Html", "LitElement"], relatedTo: ["react", "angular"] },
  { names: ["Nuxt", "Nuxt.js"], relatedTo: ["nextjs"] },
  { names: ["SvelteKit"], relatedTo: ["nextjs"] },
  { names: ["Remix"], relatedTo: ["nextjs"] },
  { names: ["Gatsby"], relatedTo: ["nextjs"] },
  { names: ["Astro"], relatedTo: ["nextjs"] },
  { names: ["React Native"], relatedTo: ["react"] },
  { names: ["Ionic"], relatedTo: ["angular"] },
  { names: ["NgRx"], relatedTo: ["ngxs", "redux"] },
  { names: ["Zustand"], relatedTo: ["redux", "ngxs"] },
  { names: ["MobX"], relatedTo: ["redux", "ngxs"] },
  { names: ["Recoil"], relatedTo: ["redux", "ngxs"] },
  { names: ["Jotai"], relatedTo: ["redux", "ngxs"] },
  { names: ["Pinia"], relatedTo: ["redux", "ngxs"] },
  { names: ["Vuex"], relatedTo: ["redux", "ngxs"] },
  { names: ["Akita"], relatedTo: ["redux", "ngxs"] },
  { names: ["SWR"], relatedTo: ["tanstack-query"] },
  { names: ["RTK Query"], relatedTo: ["tanstack-query"] },
  { names: ["urql"], relatedTo: ["apollo-graphql"] },
  { names: ["Styled Components"], relatedTo: ["css", "sass"] },
  { names: ["CSS Modules"], relatedTo: ["css", "sass"] },
  { names: ["Stylus"], relatedTo: ["css", "sass"] },
  { names: ["CSS-in-JS"], relatedTo: ["css", "sass"] },
  // UI libraries
  {
    names: ["Chakra UI"],
    relatedTo: ["material-ui", "angular-material", "primeng"],
  },
  { names: ["Ant Design"], relatedTo: ["material-ui", "angular-material", "primeng"] },
  { names: ["Mantine"], relatedTo: ["material-ui", "angular-material", "primeng"] },
  { names: ["Vuetify"], relatedTo: ["material-ui", "angular-material", "primeng"] },
  { names: ["shadcn/ui", "shadcn"], relatedTo: ["material-ui", "angular-material", "primeng"] },
  { names: ["Radix UI", "Radix"], relatedTo: ["material-ui", "angular-material", "primeng"] },
  { names: ["Kendo UI", "Kendo"], relatedTo: ["syncfusion", "primeng"] },
  { names: ["DevExtreme"], relatedTo: ["syncfusion", "primeng"] },
  { names: ["AG Grid"], relatedTo: ["syncfusion", "primeng"] },
  { names: ["Bulma"], relatedTo: ["bootstrap"] },
  // Backend and data
  { names: ["Fastify"], relatedTo: ["expressjs", "nestjs"] },
  { names: ["Koa"], relatedTo: ["expressjs", "nestjs"] },
  { names: ["Hapi"], relatedTo: ["expressjs", "nestjs"] },
  { names: ["Deno"], relatedTo: ["nodejs"] },
  { names: ["Symfony"], relatedTo: ["laravel"] },
  { names: ["CodeIgniter"], relatedTo: ["laravel"] },
  { names: ["SQL Server", "MSSQL"], relatedTo: ["postgresql", "mysql"] },
  { names: ["Oracle Database", "Oracle"], relatedTo: ["postgresql", "mysql"] },
  { names: ["MariaDB"], relatedTo: ["postgresql", "mysql"] },
  { names: ["SQLite"], relatedTo: ["postgresql", "mysql"] },
  { names: ["DynamoDB"], relatedTo: ["mongodb"] },
  { names: ["Firestore"], relatedTo: ["mongodb"] },
  { names: ["CouchDB"], relatedTo: ["mongodb"] },
  { names: ["Mongoose"], relatedTo: ["mongodb"] },
  { names: ["Memcached"], relatedTo: ["redis"] },
  { names: ["Server-Sent Events", "SSE"], relatedTo: ["websockets"] },
  { names: ["gRPC"], relatedTo: ["rest-apis", "graphql"] },
  { names: ["OpenAPI", "Swagger"], relatedTo: ["rest-apis"] },
  { names: ["Hasura"], relatedTo: ["graphql"] },
  { names: ["Braintree"], relatedTo: ["stripe-js"] },
  { names: ["Adyen"], relatedTo: ["stripe-js"] },
  // Testing and tooling
  {
    names: ["Cypress"],
    relatedTo: ["playwright", "selenium", "nightwatch-js"],
  },
  { names: ["Puppeteer"], relatedTo: ["playwright", "selenium", "nightwatch-js"] },
  { names: ["WebdriverIO"], relatedTo: ["playwright", "selenium", "nightwatch-js"] },
  { names: ["TestCafe"], relatedTo: ["playwright", "selenium", "nightwatch-js"] },
  { names: ["Protractor"], relatedTo: ["playwright", "selenium", "nightwatch-js"] },
  { names: ["Appium"], relatedTo: ["playwright", "selenium", "nightwatch-js"] },
  { names: ["Mocha"], relatedTo: ["jest", "vitest"] },
  { names: ["Jasmine"], relatedTo: ["jest", "vitest"] },
  { names: ["Karma"], relatedTo: ["jest", "vitest"] },
  { names: ["Chai"], relatedTo: ["jest", "vitest"] },
  {
    names: ["Testing Library", "React Testing Library", "Angular Testing Library"],
    relatedTo: ["jest", "vitest"],
  },
  { names: ["Webpack"], relatedTo: ["vite"] },
  { names: ["Rollup"], relatedTo: ["vite"] },
  { names: ["esbuild"], relatedTo: ["vite"] },
  { names: ["Turbopack"], relatedTo: ["vite"] },
  { names: ["Rspack"], relatedTo: ["vite"] },
  { names: ["Nx"], relatedTo: ["turborepo"] },
  { names: ["Lerna"], relatedTo: ["turborepo"] },
  { names: ["GitHub Actions"], relatedTo: ["ci-cd", "github", "gitlab"] },
  { names: ["Jenkins"], relatedTo: ["ci-cd", "gitlab"] },
  { names: ["CircleCI"], relatedTo: ["ci-cd", "gitlab"] },
  { names: ["Travis CI"], relatedTo: ["ci-cd", "gitlab"] },
  { names: ["Azure Pipelines"], relatedTo: ["ci-cd", "gitlab"] },
  { names: ["Azure DevOps"], relatedTo: ["ci-cd", "gitlab"] },
  { names: ["TeamCity"], relatedTo: ["ci-cd", "gitlab"] },
  { names: ["Bamboo"], relatedTo: ["ci-cd", "gitlab"] },
  { names: ["SVN", "Subversion"], relatedTo: ["git"] },
  { names: ["Mercurial"], relatedTo: ["git"] },
  { names: ["YouTrack"], relatedTo: ["jira"] },
  { names: ["Trello"], relatedTo: ["jira"] },
  { names: ["Asana"], relatedTo: ["jira"] },
  { names: ["New Relic"], relatedTo: ["datadog", "sentry"] },
  { names: ["Grafana"], relatedTo: ["datadog", "sentry"] },
  { names: ["Prometheus"], relatedTo: ["datadog", "sentry"] },
  { names: ["Dynatrace"], relatedTo: ["datadog", "sentry"] },
  { names: ["LogRocket"], relatedTo: ["datadog", "sentry"] },
  { names: ["Bugsnag"], relatedTo: ["datadog", "sentry"] },
  { names: ["Rollbar"], relatedTo: ["datadog", "sentry"] },
  { names: ["ELK"], relatedTo: ["datadog", "sentry"] },
  { names: ["Google Analytics"], relatedTo: ["google-tag-manager"] },
  { names: ["Adobe Analytics"], relatedTo: ["google-tag-manager"] },
  // Cloud
  {
    names: ["Microsoft Azure", "Azure"],
    relatedTo: ["aws"],
  },
  { names: ["Google Cloud", "Google Cloud Platform", "GCP"], relatedTo: ["aws"] },
  { names: ["DigitalOcean"], relatedTo: ["aws"] },
  // A service of AWS: the CV shows AWS, not the service itself.
  { names: ["AWS Lambda"], relatedTo: ["aws"] },
  { names: ["Amazon S3", "AWS S3", "S3"], relatedTo: ["aws"] },
  { names: ["CloudFront"], relatedTo: ["aws"] },
  { names: ["Amazon EC2", "AWS EC2", "EC2"], relatedTo: ["aws"] },
  { names: ["Amazon ECS", "AWS ECS", "ECS"], relatedTo: ["aws"] },
  { names: ["Amazon EKS", "AWS EKS", "EKS"], relatedTo: ["aws"] },
  { names: ["Amazon ECR", "AWS ECR", "ECR"], relatedTo: ["aws"] },
  { names: ["AWS Fargate", "Fargate"], relatedTo: ["aws"] },
  { names: ["Amazon SQS", "AWS SQS", "SQS"], relatedTo: ["aws"] },
  { names: ["Amazon SNS", "AWS SNS", "SNS"], relatedTo: ["aws"] },
  { names: ["Amazon RDS", "AWS RDS", "RDS"], relatedTo: ["aws"] },
  { names: ["Amazon MSK", "AWS MSK"], relatedTo: ["aws"] },
  { names: ["AWS CloudFormation", "CloudFormation"], relatedTo: ["aws"] },
  // Never bare: "API gateway", "IAM" and "bedrock" are also plain words.
  { names: ["Amazon API Gateway", "AWS API Gateway"], relatedTo: ["aws"] },
  { names: ["AWS IAM"], relatedTo: ["aws"] },
  { names: ["Amazon Bedrock", "AWS Bedrock"], relatedTo: ["claude-api", "aws"] },
  { names: ["Netlify"], relatedTo: ["vercel"] },
  { names: ["Cloudflare Pages"], relatedTo: ["vercel"] },
  { names: ["Heroku"], relatedTo: ["vercel"] },
  // AI
  {
    names: ["Cursor"],
    relatedTo: ["claude-code"],
  },
  { names: ["GitHub Copilot", "Copilot"], relatedTo: ["claude-code"] },
  { names: ["Windsurf"], relatedTo: ["claude-code"] },
  { names: ["Codeium"], relatedTo: ["claude-code"] },
  { names: ["Gemini Code Assist"], relatedTo: ["claude-code"] },
  { names: ["OpenAI API", "OpenAI"], relatedTo: ["claude-api"] },
  { names: ["Gemini API"], relatedTo: ["claude-api"] },
  { names: ["Azure OpenAI"], relatedTo: ["claude-api"] },
  { names: ["Mistral API", "Mistral"], relatedTo: ["claude-api"] },
  { names: ["Gemini"], relatedTo: ["claude-code", "claude-api"] },
  { names: ["LangChain"], relatedTo: ["ai-agents", "claude-api"] },
  { names: ["LlamaIndex"], relatedTo: ["ai-agents", "claude-api"] },
  { names: ["LangGraph"], relatedTo: ["ai-agents", "claude-api"] },
  { names: ["CrewAI"], relatedTo: ["ai-agents", "claude-api"] },
  { names: ["AutoGen"], relatedTo: ["ai-agents", "claude-api"] },
  { names: ["Model Context Protocol", "MCP"], relatedTo: ["ai-agents", "claude-api"] },
  { names: ["Vercel AI SDK"], relatedTo: ["ai-agents", "claude-api"] },
  { names: ["Promptfoo"], relatedTo: ["llm-evaluation"] },
  { names: ["LangSmith"], relatedTo: ["llm-evaluation"] },
  // Practices
  { names: ["Kanban"], relatedTo: ["scrum"] },
  { names: ["Mob programming"], relatedTo: ["pair-programming"] },
  // Never a bare "SOLID": "solid experience".
  { names: ["SOLID principles"], relatedTo: ["oop"] },
];

export const skillAliases: readonly SkillAlias[] = [
  { names: ["React Query"], skill: "tanstack-query" },
  { names: ["MUI"], skill: "material-ui" },
  { names: ["Redux Toolkit", "RTK"], skill: "redux" },
  { names: ["Postgres"], skill: "postgresql" },
  { names: ["Mongo"], skill: "mongodb" },
  { names: ["Atlassian Jira"], skill: "jira" },
  { names: ["ES6", "ECMAScript"], skill: "javascript" },
  { names: ["TS"], skill: "typescript" },
  { names: ["JS"], skill: "javascript" },
  { names: ["SCSS"], skill: "sass" },
  // WCAG is the accessibility standard, and Scrum is an Agile method: each shows the broader name.
  { names: ["Accessibility", "a11y"], skill: "wcag" },
  { names: ["Agile"], skill: "scrum" },
  // The forms job descriptions use where the CV's name has another word or number (2026-12-12). A bare word that is
  // also plain English or Romanian stays out: "REST" ("the rest of"), "end-to-end" ("end-to-end ownership"), "CI".
  { names: ["Apollo Client", "Apollo"], skill: "apollo-graphql" },
  { names: ["Tailwind"], skill: "tailwind-css" },
  { names: ["WebSocket"], skill: "websockets" },
  { names: ["REST API", "RESTful"], skill: "rest-apis" },
  // Never a bare "CI": in Romanian "ci" means "but" ("nu doar React, ci și…").
  {
    names: ["Continuous Integration", "Continuous Delivery", "CI pipeline", "CI pipelines"],
    skill: "ci-cd",
  },
  { names: ["LLMs", "Large Language Model"], skill: "llm" },
  { names: ["AI Agent"], skill: "ai-agents" },
  { names: ["Agentic AI", "Agentic Development"], skill: "agentic-ai-development" },
  { names: ["LLM Evaluations", "LLM evals"], skill: "llm-evaluation" },
  { names: ["Structured Output"], skill: "structured-outputs" },
  { names: ["Anthropic API"], skill: "claude-api" },
  { names: ["Single Page Application", "SPA", "SPAs"], skill: "single-page-applications" },
  { names: ["Responsive Design"], skill: "responsive-web-design" },
  { names: ["End-to-end testing", "End-to-end tests"], skill: "e2e" },
  { names: ["Observability"], skill: "software-observability" },
  { names: ["Code Reviews"], skill: "code-review" },
  { names: ["Object-Oriented Programming"], skill: "oop" },
  { names: ["Spec-driven"], skill: "spec-driven-development" },
];

/**
 * Technologies with no equivalent in the CV. Named in a requirement, they keep it Missing even beside a related one
 * ("Vue and Docker" is not half shown by React).
 */
export const unmatchedTechnologies: readonly string[] = [
  "Docker",
  "Kubernetes",
  "Terraform",
  // The families those three stand for, as descriptions ask them (owner decision, 2026-12-13): none in the CV.
  "Containerization",
  "Containerisation",
  "Infrastructure as Code",
  "IaC",
  "Java",
  "Python",
  "ASP.NET",
  ".NET Core",
  "C#",
  "Kotlin",
  "Golang",
  "Kafka",
  "Storybook",
  "Confluence",
  "TDD",
  "RAG",
  "Micro-frontends",
  "Microfrontends",
  "Flutter",
  "Ruby on Rails",
  // From the job descriptions read on 2026-12-13. Left out as plain English words: a bare "Spring", "Go", "Swift",
  // "Helm", "Notion", "Expo", "Detox", "Maven" and "Cucumber".
  "Spring Boot",
  "Quarkus",
  "Hibernate",
  "JPA",
  "JUnit",
  "Mockito",
  "FastAPI",
  "Blazor",
  "RabbitMQ",
  "Protobuf",
  "pgvector",
  "Snowflake",
  "Linux",
  "Nginx",
  "Ansible",
  "OpenShift",
  "ArgoCD",
  "Argo CD",
  "LaunchDarkly",
  "JMeter",
  "BDD",
  "Domain-Driven Design",
  "DDD",
  "OWASP",
  "Microservices",
  "Module Federation",
  "Capacitor",
  "Capacitor.js",
  "Xcode",
  "Gradle",
  "CocoaPods",
  "Fastlane",
  "ECharts",
  "Shopify",
  "Ollama",
  "vLLM",
  "n8n",
  "UiPath",
  "FHIR",
  "HL7",
];

/** A CV skill as the matching needs it. */
export interface NamedSkill {
  slug: string;
  name: string;
}

export type TechnologyKind = "skill" | "alias" | "related" | "missing";

/** One technology found in a text: its name as listed, how it relates, and the CV skills it points to. */
export interface TechnologyHit {
  name: string;
  kind: TechnologyKind;
  /** The CV skills it is, or does the same job as; empty when `missing`. */
  skills: readonly NamedSkill[];
}

/**
 * The form a name and a text are compared in: Unicode-normalised, lower case, punctuation between words read as a
 * space, and a trailing "js" joined to its word ("Vue.js", "vue js", "VueJS" all read "vuejs"). Exported for its tests.
 */
export function normalizeTechText(text: string): string {
  return (
    text
      .normalize("NFKC")
      .toLowerCase()
      // "Vue.js", "Vue-js", "Vue js" and "VueJS" are one word; "TS/JS" is two, so the join comes before "/" is a space.
      .replace(/(\w)[. _-]js\b/g, "$1js")
      .replace(/[._/\-–—()]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * The forms of a CV skill's name: the name, the name without its bracket, the bracket's acronym ("Amazon Web Services
 * (AWS)" gives both), and "React" for "React.js" (never "next" or "express": common words).
 */
const commonWords: ReadonlySet<string> = new Set(["next", "express"]);

function skillForms(name: string): string[] {
  const forms = new Set([normalizeTechText(name)]);
  const bracket = splitBracket(name);
  if (bracket) {
    forms.add(normalizeTechText(bracket.before));
    forms.add(normalizeTechText(bracket.inside));
  }
  const withoutJs = /^(.{3,})js$/.exec(normalizeTechText(name).replace(/ /g, ""));
  if (withoutJs?.[1] !== undefined && !commonWords.has(withoutJs[1])) forms.add(withoutJs[1]);
  forms.delete("");
  return [...forms];
}

/**
 * A name ending in a bracket, split in two ("Amazon Web Services (AWS)"). String searches, not a regular expression:
 * one with a lazy group before optional spaces backtracks polynomially on many spaces or brackets (CodeQL).
 */
function splitBracket(name: string): { before: string; inside: string } | null {
  const trimmed = name.trim();
  if (!trimmed.endsWith(")")) return null;
  const open = trimmed.lastIndexOf("(");
  const inside = trimmed.slice(open + 1, -1);
  if (open < 0 || inside.trim() === "") return null;
  return { before: trimmed.slice(0, open), inside };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface Candidate {
  form: string;
  hit: TechnologyHit;
}

/**
 * The technologies a text names, each once, in the order they appear. Where names overlap, the longest wins ("GitHub
 * Actions" is not GitHub, "AWS Lambda" is not AWS); a CV skill wins over a list entry of the same form, so an entry
 * the CV has caught up with is ignored. A list entry whose skills are not in the CV is ignored too.
 */
export function technologiesIn(text: string, skills: readonly NamedSkill[]): TechnologyHit[] {
  const bySlug = new Map(skills.map((skill) => [skill.slug, skill] as const));
  const candidates: Candidate[] = [];
  const skillFormSet = new Set<string>();

  for (const skill of skills) {
    for (const form of skillForms(skill.name)) {
      skillFormSet.add(form);
      candidates.push({ form, hit: { name: skill.name, kind: "skill", skills: [skill] } });
    }
  }
  const addListed = (names: readonly string[], kind: TechnologyKind, targets: NamedSkill[]) => {
    const name = names[0];
    if (name === undefined || (kind !== "missing" && targets.length === 0)) return;
    for (const listed of names) {
      const form = normalizeTechText(listed);
      if (form === "" || skillFormSet.has(form)) continue;
      candidates.push({ form, hit: { name, kind, skills: targets } });
    }
  };
  const resolve = (slugs: readonly string[]) =>
    slugs.flatMap((slug) => {
      const skill = bySlug.get(slug);
      return skill === undefined ? [] : [skill];
    });
  for (const alias of skillAliases) addListed(alias.names, "alias", resolve([alias.skill]));
  for (const related of relatedTechnologies) {
    addListed(related.names, "related", resolve(related.relatedTo));
  }
  for (const name of unmatchedTechnologies) addListed([name], "missing", []);

  const normalized = normalizeTechText(text);
  const found: { start: number; end: number; hit: TechnologyHit }[] = [];
  for (const { form, hit } of candidates) {
    const pattern = new RegExp(`(?<![a-z0-9#])${escapeRegExp(form)}(?![a-z0-9#])`, "g");
    for (const match of normalized.matchAll(pattern)) {
      found.push({ start: match.index, end: match.index + form.length, hit });
    }
  }

  // Longest first; a shorter name inside a longer one is the longer one's.
  const kept: typeof found = [];
  for (const candidate of found.toSorted((a, b) => b.end - b.start - (a.end - a.start))) {
    if (kept.some(({ start, end }) => candidate.start < end && start < candidate.end)) continue;
    kept.push(candidate);
  }

  const hits: TechnologyHit[] = [];
  for (const { hit } of kept.toSorted((a, b) => a.start - b.start)) {
    if (!hits.some(({ name, kind }) => name === hit.name && kind === hit.kind)) hits.push(hit);
  }
  return hits;
}
