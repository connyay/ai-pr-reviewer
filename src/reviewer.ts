import Anthropic from "@anthropic-ai/sdk";
import * as core from "@actions/core";

export interface ReviewRequest {
  prTitle: string;
  prBody: string;
  diff: string;
  fileContext: string;
  includeDiagram: boolean;
}

export interface ReviewResult {
  summary: string;
  fullReview: string;
}

const SYSTEM_PROMPT = `You are an expert code reviewer with deep knowledge of software engineering best practices, security, and performance. Your role is to review pull requests and provide actionable, constructive feedback.

You should:
- Focus on correctness, security, performance, and maintainability
- Identify potential bugs, edge cases, and error handling issues
- Recognize good patterns and acknowledge well-written code
- Be concise but thorough
- Provide specific, actionable suggestions when improvements are needed
- Note when you lack context that would improve your review (e.g., imported modules, type definitions, callers of changed functions, related test files)

Output format requirements:
- Use markdown formatting
- Be direct and professional
- Focus on what matters most`;

function buildUserPrompt(request: ReviewRequest): string {
  const diagramInstruction = request.includeDiagram
    ? `
6. **Sequence Diagram**: If the changes involve data flow, control flow, or component interactions, include a Mermaid sequence diagram showing the key interactions. If the changes are simple (like config changes, typo fixes, or single-function updates), skip the diagram.`
    : "";

  return `Please review this pull request and provide a comprehensive code review.

## PR Title
${request.prTitle}

## PR Description
${request.prBody || "(No description provided)"}

## Changes (Diff)
${request.diff}

## File Context (Full Files)
${request.fileContext}

---

Please provide your review in the following format:

### Summary
A brief 2-3 sentence summary of what this PR does.

### Key Changes
Bullet points highlighting the main changes.

### Technical Analysis
Detailed analysis of the implementation, including:
- Code quality assessment
- Potential issues or bugs
- Security considerations (if applicable)
- Performance considerations (if applicable)
- Suggestions for improvement (if any)

### Confidence Score: X/5
Rate your confidence that this PR is safe to merge:
- 5/5: Excellent - clean implementation, no issues found
- 4/5: Good - minor suggestions but safe to merge
- 3/5: Acceptable - some concerns but likely okay
- 2/5: Caution - notable issues that should be addressed
- 1/5: Needs Work - significant problems found

Include a brief explanation of your rating and whether it's safe to merge.

### Important Files

| Filename | Overview |
|----------|----------|
| (list key files) | (brief description of changes) |
${diagramInstruction}

### Missing Context (if applicable)
If your review would benefit from additional context, list the specific files or information that would help. For example:
- Type definitions or interfaces referenced but not provided
- Imported modules whose behavior affects correctness
- Files that call the changed functions (to assess breaking changes)
- Related test files
- Configuration files

Only include this section if there are specific gaps that limit your review confidence. Be specific about what files or context would help and why.

Focus on providing valuable, actionable feedback. If the code is well-written, acknowledge that. If there are issues, be specific about what they are and how to fix them.`;
}

export async function generateReview(
  apiKey: string,
  model: string,
  request: ReviewRequest
): Promise<ReviewResult> {
  const client = new Anthropic({ apiKey });

  core.info(`Generating review using model: ${model}`);

  const userPrompt = buildUserPrompt(request);

  const estimatedInputTokens = Math.ceil(
    (SYSTEM_PROMPT.length + userPrompt.length) / 4
  );
  core.info(`Estimated input tokens: ~${estimatedInputTokens}`);

  const startTime = Date.now();

  const response = await client.messages.create({
    model,
    max_tokens: 4096,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: userPrompt,
      },
    ],
  });

  const elapsed = Date.now() - startTime;
  core.info(`Review generated in ${elapsed}ms`);
  core.info(
    `Tokens used: ${response.usage.input_tokens} input, ${response.usage.output_tokens} output`
  );

  const firstContent = response.content[0];
  const reviewContent = firstContent.type === "text" ? firstContent.text : "";

  const summaryMatch = reviewContent.match(/### Summary\n([\s\S]*?)(?=\n### |$)/);
  const summary = summaryMatch?.[1].trim() ?? "Review generated successfully.";

  return {
    summary,
    fullReview: reviewContent,
  };
}
