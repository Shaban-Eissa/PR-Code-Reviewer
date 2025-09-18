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

// Gemini review
async function getAIReview(diff) {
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
                text: `${instructions}\n\nDiff:\n\n${diff}`,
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

  const feedback =
    data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
    "🤖 No meaningful feedback from Gemini.";
  return feedback;
}

// Post comment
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

// Main
(async () => {
  try {
    console.log("🔍 Fetching PR diff...");
    const diff = await getPullRequestDiff();

    console.log("🤖 Sending diff to Gemini...");
    const feedback = await getAIReview(diff);

    console.log("💬 Posting feedback to PR...");
    await postComment(feedback);
  } catch (err) {
    console.error("❌ Unexpected error:", err);
    process.exit(1);
  }
})();
