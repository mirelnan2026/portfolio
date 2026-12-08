import { importanceLabels, type PageImportance, pageImportances } from "../coverage";

/**
 * A requirement's importance, a native `<select>` named "Importance for <requirement>" (ADR 0018). A change only
 * re-weighs the bar and the summary in the browser: it never calls the model and never moves a row.
 */
export function ImportanceSelect({
  requirement,
  value,
  onChange,
}: {
  requirement: string;
  value: PageImportance;
  onChange: (importance: PageImportance) => void;
}) {
  return (
    <select
      aria-label={`Importance for ${requirement}`}
      value={value}
      onChange={(event) => {
        const chosen = pageImportances.find((importance) => importance === event.target.value);
        if (chosen !== undefined) onChange(chosen);
      }}
      className="h-9 rounded-lg border border-input bg-background px-2 font-sans text-base text-foreground pointer-coarse:min-h-11"
    >
      {pageImportances.map((importance) => (
        <option key={importance} value={importance}>
          {importanceLabels[importance]}
        </option>
      ))}
    </select>
  );
}
