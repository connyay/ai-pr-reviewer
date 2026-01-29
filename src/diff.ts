import parseDiff, { File, Chunk, Change } from "parse-diff";

export interface ParsedFile {
  path: string;
  oldPath?: string;
  isNew: boolean;
  isDeleted: boolean;
  isRenamed: boolean;
  additions: number;
  deletions: number;
  chunks: Chunk[];
}

export interface DiffSummary {
  files: ParsedFile[];
  totalAdditions: number;
  totalDeletions: number;
  totalFiles: number;
}

export function parsePRDiff(diffText: string): DiffSummary {
  const files = parseDiff(diffText);

  const parsedFiles: ParsedFile[] = files.map((file: File) => {
    const path = file.to === "/dev/null" ? file.from! : file.to!;
    const oldPath = file.from !== file.to ? file.from : undefined;

    return {
      path,
      oldPath: oldPath === "/dev/null" ? undefined : oldPath,
      isNew: file.new === true,
      isDeleted: file.deleted === true,
      isRenamed: !!oldPath && oldPath !== "/dev/null",
      additions: file.additions,
      deletions: file.deletions,
      chunks: file.chunks,
    };
  });

  return {
    files: parsedFiles,
    totalAdditions: parsedFiles.reduce((sum, f) => sum + f.additions, 0),
    totalDeletions: parsedFiles.reduce((sum, f) => sum + f.deletions, 0),
    totalFiles: parsedFiles.length,
  };
}

function getFileStatus(file: ParsedFile): string {
  if (file.isNew) return "[NEW]";
  if (file.isDeleted) return "[DELETED]";
  if (file.isRenamed) return "[RENAMED]";
  return "[MODIFIED]";
}

export function formatDiffForPrompt(diffSummary: DiffSummary): string {
  const lines: string[] = [];

  lines.push(`## Diff Summary`);
  lines.push(
    `Files changed: ${diffSummary.totalFiles} | +${diffSummary.totalAdditions} -${diffSummary.totalDeletions}`
  );
  lines.push("");

  for (const file of diffSummary.files) {
    const status = getFileStatus(file);
    lines.push(
      `### ${status} ${file.path} (+${file.additions} -${file.deletions})`
    );

    if (file.isRenamed && file.oldPath) {
      lines.push(`Renamed from: ${file.oldPath}`);
    }

    lines.push("```diff");
    for (const chunk of file.chunks) {
      lines.push(
        `@@ -${chunk.oldStart},${chunk.oldLines} +${chunk.newStart},${chunk.newLines} @@`
      );
      for (const change of chunk.changes) {
        if (change.type === "add") {
          lines.push(`+${change.content}`);
        } else if (change.type === "del") {
          lines.push(`-${change.content}`);
        } else {
          lines.push(` ${change.content}`);
        }
      }
    }
    lines.push("```");
    lines.push("");
  }

  return lines.join("\n");
}
