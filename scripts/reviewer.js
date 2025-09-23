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

function cleanMarkdown(text) {
  return text
    .replace(/^#+/gm, "")            // remove any AI-added headings
    .replace(/Okay.*?:/gi, "")       // remove "Okay, here's..." style
    .replace(/\n{3,}/g, "\n\n")      // collapse too many newlines
    .trim();
}

function extractSection(text, section) {
  const regex = new RegExp(`### ${section}[\\s\\S]*?(?=###|$)`, "i");
  const match = text.match(regex);
  return match ? match[0].replace(`### ${section}`, "").trim() : "N/A";
}

// Main
(async () => {
  try {
    console.log("🔍 Fetching PR diff...");
    const diff = await getPullRequestDiff();

    console.log("📝 Generating summary...");
    const summaryPrompt = `You are a senior frontend engineer.
    Summarize the PR changes as clean GitHub Markdown with this format:

    ### Summary of Changes
    - Added ...
    - Removed ...
    - Changed ...

    Do NOT add extra headers, no "Okay" phrases, no duplicate ## titles.

    PR Diff:
    ${diff}`;

    const summary = cleanMarkdown(await askGemini(summaryPrompt));

    const reviewPrompt = `You are a senior frontend reviewer.
    Write a structured PR review in this exact format:

    ### Naming
    ✅ / ❌ comments

    ### Syntax
    ✅ / ❌ comments

    ### Performance
    ✅ / ❌ comments

    ### Readability
    ✅ / ❌ comments

    ### Accessibility
    ✅ / ❌ comments

    No conversational text, no extra headers. Output only clean GitHub Markdown.

    PR Diff:
    ${diff}`;

    const review = cleanMarkdown(await askGemini(reviewPrompt));

    const finalComment = [
      "# 🤖 AI Pull Request Summary",
      "",
      "### Summary of Changes",
      summary,
      "",
      "---",
      "",
      "# 🔍 AI Code Review",
      "",
      "### ✅ Naming",
      extractSection(review, "Naming"),
      "",
      "### ✅ Syntax",
      extractSection(review, "Syntax"),
      "",
      "### ⚡ Performance",
      extractSection(review, "Performance"),
      "",
      "### 📖 Readability",
      extractSection(review, "Readability"),
      "",
      "### ♿ Accessibility",
      extractSection(review, "Accessibility"),
    ].join("\n");

    console.log("💬 Posting combined comment...");
    await postComment(finalComment);

    console.log("✅ One comment with summary + review posted.");
  } catch (err) {
    console.error("❌ Error:", err.message);
    process.exit(1);
  }
})();
