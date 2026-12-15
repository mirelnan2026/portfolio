import type { ToolDefinition } from "@mirelnan/ai";

/** One input of a tool, as the /mcp page lists it. */
export interface ToolParameter {
  name: string;
  type: string;
  required: boolean;
  /** Its limits in words ("1 to 200 characters") and its pattern, when the schema has them. */
  limits: string[];
}

/** One tool, as the /mcp page documents it. */
export interface ToolReference {
  name: string;
  description: string;
  parameters: ToolParameter[];
}

type Schema = Record<string, unknown>;

const isSchema = (value: unknown): value is Schema =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const numberOf = (schema: Schema, key: string): number | null => {
  const value = schema[key];
  return typeof value === "number" ? value : null;
};

function limitsOf(schema: Schema): string[] {
  const min = numberOf(schema, "minLength");
  const max = numberOf(schema, "maxLength");
  const limits: string[] = [];
  if (min !== null && max !== null) limits.push(`${String(min)} to ${String(max)} characters`);
  else if (max !== null) limits.push(`at most ${String(max)} characters`);
  else if (min !== null) limits.push(`at least ${String(min)} characters`);
  if (typeof schema.pattern === "string") limits.push(`pattern ${schema.pattern}`);
  return limits;
}

/**
 * The tools as the /mcp page documents them, read from the same definitions the server registers (`cvToolDefinitions`),
 * so the page cannot drift from what a client lists. The JSON Schema is read field by field: a part it does not
 * expect is left out, never guessed.
 */
export function toolReference(definitions: readonly ToolDefinition[]): ToolReference[] {
  return definitions.map(({ name, description, input_schema }) => {
    const properties = isSchema(input_schema.properties) ? input_schema.properties : {};
    const required = Array.isArray(input_schema.required) ? input_schema.required : [];
    const parameters = Object.entries(properties).flatMap(([parameter, schema]) =>
      isSchema(schema)
        ? [
            {
              name: parameter,
              type: typeof schema.type === "string" ? schema.type : "any",
              required: required.includes(parameter),
              limits: limitsOf(schema),
            },
          ]
        : [],
    );
    return { name, description, parameters };
  });
}
