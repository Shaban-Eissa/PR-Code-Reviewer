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
    .replace(/```[\s\S]*?```/g, "") // remove code blocks
    .replace(/^(#+\s*)/gm, "")      // remove stray markdown headers
    .replace(/^[^\n]*Okay.*$/gim, "") // remove "Okay..." style
    .replace(/\n{3,}/g, "\n\n")     // collapse too many newlines
    .trim();
}

function getInstruction(section) {
  const regex = new RegExp(`## ${section}[\\s\\S]*?(?=##|$)`, "i");
  const match = instructions.match(regex);
  return match ? match[0].replace(`## ${section}`, "").trim() : "";
}

const summaryInstructions = getInstruction("Summary Instructions");
const reviewInstructions = getInstruction("Review Instructions");

function extractSections(text) {
  const summaryStart = text.indexOf("### Summary of Changes");
  const reviewStart = text.indexOf("### Code Review");

  const summary = text.slice(summaryStart, reviewStart).trim();
  const review = text.slice(reviewStart).trim();

  return `${summary}\n\n${review}`;
}

// Main
(async () => {
  try {
    console.log("🔍 Fetching PR diff...");
    const diff = await getPullRequestDiff();

    console.log("📝 Generating summary...");
    const summaryPrompt = `
    You are a senior frontend engineer.
    Summarize the PR changes ONLY in this format:

    ### Summary of Changes
    - Added ...
    - Removed ...
    - Changed ...

    Rules:
    - Output ONLY this section.
    - No extra text, no code blocks, no commentary.

    PR Diff:
    ${diff}
    `;

    const summary = cleanMarkdown(await askGemini(summaryPrompt));

    console.log("📝 Generating review...");
    const reviewPrompt = `
    You are a senior frontend reviewer.
    Write a PR code review ONLY in this format:

    ### Code Review
    - **Naming**: ✅ / ❌ with explanation
    - **Syntax**: ✅ / ❌ with explanation
    - **Performance**: ✅ / ❌ with explanation
    - **Readability**: ✅ / ❌ with explanation
    - **Accessibility**: N/A or ❌ with explanation

    Rules:
    - Output ONLY this section.
    - No extra text, no code blocks, no commentary.

    PR Diff:
    ${diff}
    `;

    const review = cleanMarkdown(await askGemini(reviewPrompt));

    const rawOutput = `${summary}\n\n${review}`;
    const finalComment = extractSections(rawOutput);
    
    console.log("💬 Posting combined comment...");
    await postComment(finalComment);

    console.log("✅ One comment with summary + review posted.");
  } catch (err) {
    console.error("❌ Error:", err.message);
    process.exit(1);
  }
})();
