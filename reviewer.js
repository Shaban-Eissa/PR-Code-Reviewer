import fetch from "node-fetch";
import fs from "fs";

// Read env vars
const token = process.env.GITHUB_TOKEN;
const geminiKey = process.env.GEMINI_API_KEY;
const repo = process.env.GITHUB_REPOSITORY;
const prNumber = process.env.PR_NUMBER;

if (!token || !geminiKey || !repo || !prNumber) {
  console.error("❌ Missing required environment variables.");
  console.error({
    GITHUB_TOKEN: token ? "✅ set" : "❌ missing",
    GEMINI_API_KEY: geminiKey ? "✅ set" : "❌ missing",
    GITHUB_REPOSITORY: repo || "❌ missing",
    PR_NUMBER: prNumber || "❌ missing",
  });
  process.exit(1);
}

const [owner, repoName] = repo.split("/");

// Load instructions
const instructions = fs.readFileSync("instructions.md", "utf-8");

// Check if this is a comment-triggered run
const commentBody = process.env.COMMENT_BODY?.toLowerCase() || "";
const isCommentTrigger = commentBody.includes("@ai-review-bot") || commentBody.includes("run ai review");

if (process.env.GITHUB_EVENT_NAME === "issue_comment" && !isCommentTrigger) {
  console.log("💬 No AI review requested in the comment. Skipping...");
  process.exit(0);
}

// Fetch PR diff
async function getPullRequestDiff() {
  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repoName}/pulls/${prNumber}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3.diff",
      },
    }
  );
  if (!res.ok) {
    console.error("❌ Failed to fetch PR diff:", await res.text());
    process.exit(1);
  }
  return await res.text();
}

// Filter out irrelevant files
function filterDiff(diff) {
  return diff
    .split("\n")
    .filter(
      line => !line.match(/^diff --git a\/.*\.(md|json|lock)$/)
    )
    .join("\n");
}

// Chunk large diffs
function chunkDiff(diff, chunkSize = 3000) {
  const chunks = [];
  for (let i = 0; i < diff.length; i += chunkSize) {
    chunks.push(diff.slice(i, i + chunkSize));
  }
  return chunks;
}

// Gemini review
async function getAIReview(diffChunk) {
  const modelName = "gemini-2.0-flash";

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${geminiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `${instructions}\n\nDiff:\n\n${diffChunk}`,
              },
            ],
          },
        ],
      }),
    }
  );

  if (!res.ok) {
    console.error("❌ Gemini API error:", await res.text());
    process.exit(1);
  }

  const data = await res.json();
  console.log("✅ Gemini Raw Response:", JSON.stringify(data, null, 2));

  return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "🤖 No meaningful feedback from Gemini.";
}

// Post general comment
async function postComment(feedback) {
  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repoName}/issues/${prNumber}/comments`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        body: `🤖 AI Review Bot Feedback (Gemini)\n\n${feedback}`,
      }),
    }
  );
  if (!res.ok) {
    console.error("❌ Failed to post GitHub comment:", await res.text());
    process.exit(1);
  }
  console.log("✅ Comment posted successfully.");
}

// Post inline comments
async function postInlineComments(feedback) {
  // Example: match lines like "Line 12: Variable naming issue"
  const regex = /Line (\d+): (.+)/g;
  let match;
  while ((match = regex.exec(feedback)) !== null) {
    const line = parseInt(match[1]);
    const comment = match[2];

    const res = await fetch(
      `https://api.github.com/repos/${owner}/${repoName}/pulls/${prNumber}/comments`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          body: `🤖 AI Feedback: ${comment}`,
          path: "src/app/app.component.ts", // MVP assumes main file
          line: line,
          side: "RIGHT",
        }),
      }
    );

    if (!res.ok) {
      console.error("❌ Failed to post inline comment:", await res.text());
    }
  }
}

// Add PR label
async function addPRLabel(label) {
  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repoName}/issues/${prNumber}/labels`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ labels: [label] }),
    }
  );
  if (!res.ok) {
    console.error("❌ Failed to add label:", await res.text());
  }
}

// Main
(async () => {
  try {
    console.log("🔍 Fetching PR diff...");
    const rawDiff = await getPullRequestDiff();
    const diff = filterDiff(rawDiff);
    const chunks = chunkDiff(diff);

    let combinedFeedback = "";
    for (const chunk of chunks) {
      console.log("🤖 Sending diff chunk to Gemini...");
      const feedback = await getAIReview(chunk);
      combinedFeedback += feedback + "\n";
    }

    console.log("💬 Posting feedback to PR...");
    await postComment(combinedFeedback);

    console.log("💬 Posting inline comments...");
    await postInlineComments(combinedFeedback);

    console.log("🏷️ Adding PR label...");
    if (combinedFeedback.includes("❌")) {
      await addPRLabel("needs-attention");
    } else {
      await addPRLabel("ai-reviewed");
    }
  } catch (err) {
    console.error("❌ Unexpected error:", err);
    process.exit(1);
  }
})();
