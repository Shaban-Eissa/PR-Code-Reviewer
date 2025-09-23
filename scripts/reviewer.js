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

function cleanMarkdown(text, mode = "generic") {
  let cleaned = text
    .replace(/^#+/gm, "") // remove headings
    .replace(/Okay.*?:/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  // If we're cleaning a summary, strip out accidental review
  if (mode === "summary") {
    cleaned = cleaned.replace(/Code Review[\s\S]*/i, "").trim();
  }

  return cleaned;
}

// Main
(async () => {
  try {
    console.log("🔍 Fetching PR diff...");
    const diff = await getPullRequestDiff();

    console.log("📝 Generating summary...");
    const summaryPrompt = `${instructions}

    ### Task
    Write ONLY a short, neutral summary of the changes in this PR.
    Use a bullet list under the heading "Summary of Changes".
    Do NOT include any review or evaluation.
    PR Diff:
    ${diff}`;

    const summary = cleanMarkdown(await askGemini(summaryPrompt), "summary");

    console.log("📝 Generating review...");
    const reviewPrompt = `${instructions}

    ### Task
    Write ONLY a strict code review of the changes in this PR.
    Do NOT include a summary.
    PR Diff:
    ${diff}`;

    const review = cleanMarkdown(await askGemini(reviewPrompt), "review");

    const finalComment = [
      "## 🤖 AI Pull Request Summary",
      "",
      summary,
      "",
      "## 🔍 AI Code Review",
      "",
      review,
    ].join("\n");

    console.log("💬 Posting combined comment...");
    await postComment(finalComment);

    console.log("✅ One comment with summary + review posted.");
  } catch (err) {
    console.error("❌ Error:", err.message);
    process.exit(1);
  }
})();
