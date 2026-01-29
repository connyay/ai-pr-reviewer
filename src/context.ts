import * as fs from "fs";
import * as path from "path";
import * as core from "@actions/core";
import { DiffSummary, ParsedFile } from "./diff";

export interface FileContext {
  path: string;
  content: string;
  language: string;
}

export interface GatheredContext {
  files: FileContext[];
  skippedFiles: string[];
  totalSize: number;
}

const LANGUAGE_MAP: Record<string, string> = {
  ".ts": "typescript",
  ".tsx": "typescript",
  ".js": "javascript",
  ".jsx": "javascript",
  ".py": "python",
  ".rs": "rust",
  ".go": "go",
  ".java": "java",
  ".kt": "kotlin",
  ".swift": "swift",
  ".c": "c",
  ".cpp": "cpp",
  ".h": "c",
  ".hpp": "cpp",
  ".cs": "csharp",
  ".rb": "ruby",
  ".php": "php",
  ".scala": "scala",
  ".vue": "vue",
  ".svelte": "svelte",
  ".md": "markdown",
  ".json": "json",
  ".yaml": "yaml",
  ".yml": "yaml",
  ".toml": "toml",
  ".sql": "sql",
  ".sh": "bash",
  ".bash": "bash",
  ".zsh": "bash",
  ".dockerfile": "dockerfile",
};

function getLanguage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const basename = path.basename(filePath).toLowerCase();

  if (basename === "dockerfile") return "dockerfile";
  if (basename === "makefile") return "makefile";

  return LANGUAGE_MAP[ext] || "text";
}

function shouldIncludeFile(filePath: string): boolean {
  const excludePatterns = [
    /node_modules\//,
    /\.git\//,
    /dist\//,
    /build\//,
    /target\//,
    /\.lock$/,
    /package-lock\.json$/,
    /yarn\.lock$/,
    /pnpm-lock\.yaml$/,
    /\.min\.(js|css)$/,
    /\.map$/,
    /\.d\.ts$/,
  ];

  return !excludePatterns.some((pattern) => pattern.test(filePath));
}

export function gatherFileContext(
  diffSummary: DiffSummary,
  workingDir: string,
  maxFiles: number,
  maxFileSize: number
): GatheredContext {
  const files: FileContext[] = [];
  const skippedFiles: string[] = [];
  let totalSize = 0;

  const candidateFiles = diffSummary.files
    .filter((f) => !f.isDeleted && shouldIncludeFile(f.path))
    .sort((a, b) => b.additions + b.deletions - (a.additions + a.deletions));

  for (const file of candidateFiles.slice(maxFiles)) {
    skippedFiles.push(`${file.path} (max files limit)`);
  }

  for (const file of candidateFiles.slice(0, maxFiles)) {
    const fullPath = path.join(workingDir, file.path);

    try {
      const stat = fs.statSync(fullPath);

      if (stat.size > maxFileSize) {
        core.info(`Skipping ${file.path}: file too large (${stat.size} bytes)`);
        skippedFiles.push(`${file.path} (too large)`);
        continue;
      }

      const content = fs.readFileSync(fullPath, "utf-8");
      files.push({
        path: file.path,
        content,
        language: getLanguage(file.path),
      });
      totalSize += stat.size;
    } catch (error) {
      core.warning(`Could not read file ${file.path}: ${error}`);
      skippedFiles.push(`${file.path} (read error)`);
    }
  }

  return { files, skippedFiles, totalSize };
}

export function formatContextForPrompt(context: GatheredContext): string {
  const lines: string[] = [];

  lines.push("## Full File Contents");
  lines.push(
    `Including ${context.files.length} files (${Math.round(context.totalSize / 1024)}KB total)`
  );

  if (context.skippedFiles.length > 0) {
    lines.push(`\nSkipped files: ${context.skippedFiles.join(", ")}`);
  }

  lines.push("");

  for (const file of context.files) {
    lines.push(`### ${file.path}`);
    lines.push(`\`\`\`${file.language}`);
    lines.push(file.content);
    lines.push("```");
    lines.push("");
  }

  return lines.join("\n");
}
