import { Link } from "react-router-dom";
import type { ValidationResult, ValidationIssue } from "../../api/types.ts";

interface ValidateViewProps {
  result: ValidationResult;
  /** Label findings with no task id; set while a task ID prefix narrows the list. */
  sourceWideLabel?: boolean;
}

export function ValidateView({ result, sourceWideLabel }: ValidateViewProps) {
  const { errors, warnings } = result;
  const advisories = result.issues.filter((i) => i.level === "advisory");
  const issues = result.issues.filter((i) => i.level !== "advisory");

  const grouped = groupByFile(issues);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <SummaryCard label="Errors" value={errors} color="red" />
        <SummaryCard label="Warnings" value={warnings} color="yellow" />
        {advisories.length > 0 && (
          <SummaryCard label="Advisories" value={advisories.length} color="blue" />
        )}
      </div>

      {issues.length === 0 && advisories.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-200 p-8 text-center dark:bg-gray-800 dark:border-gray-700">
          <p className="text-sm text-green-600 dark:text-green-400 font-medium">
            All tasks are valid
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {Object.entries(grouped).map(([filePath, fileIssues]) => (
            <div
              key={filePath}
              className="bg-white rounded-lg border border-gray-200 p-4 dark:bg-gray-800 dark:border-gray-700"
            >
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3 font-mono">
                {filePath}
              </h3>
              <div className="space-y-2">
                {fileIssues.map((issue, i) => (
                  <IssueRow key={i} issue={issue} sourceWide={sourceWideLabel} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {advisories.length > 0 && (
        <section
          aria-labelledby="advisories-heading"
          className="bg-white rounded-lg border border-gray-200 p-4 dark:bg-gray-800 dark:border-gray-700"
        >
          <h3 id="advisories-heading" className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-3">
            Advisories
          </h3>
          <div className="space-y-2">
            {advisories.map((issue, i) => (
              <IssueRow key={i} issue={issue} sourceWide={sourceWideLabel} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: "red" | "yellow" | "blue";
}) {
  const textColor = {
    red: "text-red-600 dark:text-red-400",
    yellow: "text-yellow-600 dark:text-yellow-400",
    blue: "text-blue-600 dark:text-blue-400",
  }[color];
  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4 dark:bg-gray-800 dark:border-gray-700">
      <p className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${textColor}`}>{value}</p>
    </div>
  );
}

function IssueRow({ issue, sourceWide }: { issue: ValidationIssue; sourceWide?: boolean }) {
  const dotColor =
    issue.level === "error" ? "bg-red-500" : issue.level === "advisory" ? "bg-blue-400" : "bg-yellow-400";

  return (
    <div className="flex items-start gap-2 text-sm">
      <span
        role="img"
        aria-label={issue.level}
        className={`mt-1.5 h-2 w-2 rounded-full flex-shrink-0 ${dotColor}`}
      />
      {issue.task_id && (
        <Link
          to={`/tasks/${issue.task_id}`}
          className="font-mono text-blue-600 hover:underline dark:text-blue-400 flex-shrink-0"
        >
          {issue.task_id}
        </Link>
      )}
      {sourceWide && !issue.task_id && (
        <span className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400 flex-shrink-0">
          Source-wide
        </span>
      )}
      <span className="text-gray-700 dark:text-gray-300">{issue.message}</span>
    </div>
  );
}

function groupByFile(
  issues: ValidationIssue[],
): Record<string, ValidationIssue[]> {
  const groups: Record<string, ValidationIssue[]> = {};
  for (const issue of issues) {
    const key = issue.file_path ?? "(general)";
    if (!groups[key]) groups[key] = [];
    groups[key].push(issue);
  }
  return groups;
}
