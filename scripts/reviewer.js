import fetch from "node-fetch";
import fs from "fs";

const token = process.env.GITHUB_TOKEN;
const geminiKey = process.env.GEMINI_API_KEY;
const repo = process.env.GITHUB_REPOSITORY;
const prNumber = process.env.PR_NUMBER;

if (!token || !geminiKey || !repo || !prNumber) {
  console.error("❌ Missing required environment variables.");
  process.exit(1);
}

const [owner, repoName] = repo.split("/");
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
  if (!res.ok) throw new Error(await res.text());
  return await res.text();
}

// Gemini request
async function askGemini(prompt) {
  const model = "gemini-2.0-flash";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    }
  );
  if (!res.ok) throw new Error(await res.text());
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
}

// Post PR comment
async function postComment(body) {
  await fetch(
    `https://api.github.com/repos/${owner}/${repoName}/issues/${prNumber}/comments`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ body }),
    }
  );
}

// Main
(async () => {
  try {
    console.log("🔍 Fetching PR diff...");
    const diff = await getPullRequestDiff();

    console.log("📝 Generating summary...");
    const summaryPrompt = `You are a senior frontend engineer. Summarize the key changes in this PR for a reviewer.
    Format as clean GitHub Markdown. Use:
    - Bullet points for changes
    - Headings for sections
    - No conversational fillers ("Okay," "Here's")
    - Keep it concise and professional

    PR Diff:
    ${diff}`;

    const summary = await askGemini(summaryPrompt);

    console.log("🔎 Generating detailed review...");
    const reviewPrompt = `${instructions}

    Format the review as GitHub Markdown:
    - Use ✅ and ❌ checkmarks
    - Organize into sections: Naming, Syntax, Performance, Readability, Accessibility
    - No conversational fillers
    - Only provide direct, useful feedback

    PR Diff:
    ${diff}`;

    const review = await askGemini(reviewPrompt);

    const finalComment = `
    ## 🤖 AI Pull Request Summary
    ${summary.trim()}

    ---

    ## 🔍 AI Code Review
    ${review.trim()}
    `;

    console.log("💬 Posting combined comment...");
    await postComment(finalComment);

    console.log("✅ One comment with summary + review posted.");
  } catch (err) {
    console.error("❌ Error:", err.message);
    process.exit(1);
  }
})();
