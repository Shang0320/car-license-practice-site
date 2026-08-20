import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("renders the driving quiz shell and finished metadata", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<html lang="zh-Hant">/i);
  assert.match(html, /<title>汽車駕照線上刷題｜1,100 題完整題庫<\/title>/i);
  assert.match(html, /正在整理 1,100 題官方題庫/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape/i);
});

test("ships a complete question bank with all referenced images", async () => {
  const questions = JSON.parse(await readFile(new URL("../public/questions.json", import.meta.url), "utf8"));
  assert.equal(questions.length, 1100);
  assert.deepEqual(questions.slice(0, 1090).map((q) => q.number), Array.from({ length: 1090 }, (_, i) => i + 1));
  assert.equal(questions.filter((q) => q.source === "危險感知").length, 10);
  assert.equal(questions.reduce((sum, q) => sum + q.images.length, 0), 206);
  assert.ok(questions.every((q) => q.options.length === 3 && [1, 2, 3].includes(q.answer)));

  const available = new Set(await readdir(new URL("../public/question-images/", import.meta.url)));
  for (const question of questions) {
    for (const image of question.images) assert.ok(available.has(image.split("/").pop()), image);
  }
});

test("chapter practice persists a resumable full-range session", async () => {
  const source = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(source, /driver-quiz-chapter-session/);
  assert.match(source, /繼續作答/);
  assert.match(source, /不限制題數，離開後可從目前位置繼續/);
  assert.match(source, /nextMode === "memorize" \|\| nextMode === "chapter" \? arranged\.length/);
  assert.match(source, /mode !== "chapter" \|\| selectedSection/);
});

test("exam uses 50 questions and memorization lists every option", async () => {
  const source = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(source, /50 題、30 分鐘，交卷後公布成績與答案/);
  assert.match(source, /nextMode === "exam" \? 50/);
  assert.match(source, /50 題・限時 30 分鐘・交卷後統一公布答案/);
  assert.match(source, /className="memory-options"/);
  assert.match(source, /question\.options\.map/);
  assert.match(source, /全部選項/);
  assert.match(source, /共 3 個/);
  assert.match(source, /✓ 正確答案/);
  assert.match(source, /選擇章節/);
  assert.match(source, /全部題目/);
  assert.match(source, /nextMode === "memorize"[\s\S]*?sort\(\(a, b\) => a\.number - b\.number\)/);
  assert.match(source, /全部題目依題號順序排列，不會隨機打亂/);
});
