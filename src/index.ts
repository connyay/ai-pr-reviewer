import * as core from "@actions/core";
import { parsePRDiff, formatDiffForPrompt } from "./diff";
import { gatherFileContext, formatContextForPrompt } from "./context";
import { generateReview } from "./reviewer";
import { getPRInfo, getPRDiff, postOrUpdateComment } from "./github";

async function run(): Promise<void> {
  try {
    const anthropicApiKey = core.getInput("anthropic_api_key", {
      required: true,
    });
    const githubToken = core.getInput("github_token", { required: true });
    const model = core.getInput("model") || "claude-sonnet-4-20250514";
    const maxFiles = parseInt(core.getInput("max_files") || "20", 10);
    const maxFileSize = parseInt(
      core.getInput("max_file_size") || "100000",
      10
    );
    const includeDiagram = core.getInput("include_diagram") !== "false";

    core.info("Starting AI PR Review");

    const prInfo = getPRInfo();
    core.info(`Reviewing PR #${prInfo.number}: ${prInfo.title}`);

    const rawDiff = await getPRDiff(githubToken, prInfo);
    core.info(`Fetched diff (${rawDiff.length} characters)`);

    const diffSummary = parsePRDiff(rawDiff);
    core.info(
      `Parsed ${diffSummary.totalFiles} files (+${diffSummary.totalAdditions} -${diffSummary.totalDeletions})`
    );

    const workingDir = process.env.GITHUB_WORKSPACE || process.cwd();
    const context = gatherFileContext(
      diffSummary,
      workingDir,
      maxFiles,
      maxFileSize
    );
    core.info(
      `Gathered context from ${context.files.length} files (${Math.round(context.totalSize / 1024)}KB)`
    );

    const formattedDiff = formatDiffForPrompt(diffSummary);
    const formattedContext = formatContextForPrompt(context);

    core.info("Generating AI review...");
    const review = await generateReview(anthropicApiKey, model, {
      prTitle: prInfo.title,
      prBody: prInfo.body,
      diff: formattedDiff,
      fileContext: formattedContext,
      includeDiagram,
    });

    core.info("Posting review comment...");
    await postOrUpdateComment(githubToken, prInfo, review.fullReview);

    core.info("Review complete!");
    core.setOutput("review", review.fullReview);
    core.setOutput("summary", review.summary);
  } catch (error) {
    const message = error instanceof Error ? error.message : "An unexpected error occurred";
    core.setFailed(message);
  }
}

run();
