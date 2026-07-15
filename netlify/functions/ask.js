// AI Q&A endpoint for the dedicated chat page.
// Env vars: ANTHROPIC_API_KEY
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIELD_LABEL = {
  hasan: "破産・債務整理",
  kotsujiko: "交通事故",
  futei: "不貞慰謝料",
  rikon: "離婚・婚姻費用",
  souzoku: "相続・遺産分割",
};
const MODEL = "claude-haiku-4-5";
const MAX_EXCERPT_CHARS = 36000;
const DAILY_LIMIT = 30; // questions per user per day

const cache = {};
function loadData(name) {
  if (cache[name]) return cache[name];
  const candidates = [
    fileURLToPath(new URL(`./data/${name}.json`, import.meta.url)),
    path.resolve(process.cwd(), `netlify/functions/data/${name}.json`),
    path.resolve("/var/task", `netlify/functions/data/${name}.json`),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        cache[name] = JSON.parse(fs.readFileSync(p, "utf8"));
        return cache[name];
      }
    } catch {}
  }
  return null;
}

// ---- rate limiting (per client id per day) ----
const memRate = new Map();
async function checkRate(cid) {
  const key = cid + ":" + new Date().toISOString().slice(0, 10);
  try {
    const { getStore } = await import("@netlify/blobs");
    const s = getStore("rate-limit");
    const n = Number((await s.get(key)) || 0) + 1;
    await s.set(key, String(n));
    return n <= DAILY_LIMIT;
  } catch {
    const n = (memRate.get(key) || 0) + 1;
    memRate.set(key, n);
    return n <= DAILY_LIMIT;
  }
}

// ---- retrieval ----
function bigrams(s) {
  s = s.replace(/[\s　。、,.・「」『』()()?!??!0-90-9]/g, "");
  const out = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}
function countOcc(hay, needle) {
  let n = 0, i = 0;
  while ((i = hay.indexOf(needle, i)) !== -1) { n++; i += 1; if (n > 30) break; }
  return n;
}
function retrieve(field, query) {
  const data = loadData(field);
  if (!data || !data.chunks.length) return null;
  const qb = [...new Set(bigrams(query))];
  if (!qb.length) return null;
  const df = qb.map(b => Math.max(1, data.chunks.reduce((a, c) => a + (c.text.includes(b) ? 1 : 0), 0)));
  const scored = data.chunks.map(c => {
    let s = 0;
    for (let j = 0; j < qb.length; j++) {
      const occ = countOcc(c.text, qb[j]);
      if (occ) s += (1 + Math.log(occ)) * Math.log(1 + data.N / df[j]);
    }
    return [s, c];
  });
  scored.sort((a, b) => b[0] - a[0]);
  const picked = [];
  let total = 0;
  for (const [s, c] of scored) {
    if (s <= 0) break;
    if (total + c.text.length > MAX_EXCERPT_CHARS) continue;
    picked.push(c);
    total += c.text.length;
    if (picked.length >= 14) break;
  }
  return picked;
}

async function askClaude(field, question, excerpts, history) {
  const styleData = loadData("style");
  const style = styleData && styleData.style ? styleData.style : "";
  const excerptText = excerpts
    .map((c, i) => `【抜粋${i + 1}】『${c.book}』${c.ps ? `p.${c.ps}${c.pe && c.pe !== c.ps ? `〜p.${c.pe}` : ""}` : ""}\n${c.text}`)
    .join("\n\n----\n\n");
  const system = `あなたは法律事務所の公式LINEから利用されるAI相談窓口です。分野:${FIELD_LABEL[field]}

厳守事項:
1. 回答は下記の「文献抜粋」に記載された内容のみに基づくこと。抜粋にない事項や確信が持てない事項は、推測で答えず「文献には該当する記載が見当たりません」と述べ、事務所への相談を案内すること。
2. 一般的・抽象的な情報の提供にとどめ、相談者の個別事案についての結論(勝敗、金額の断定等)を示さないこと。
3. 回答の根拠とした箇所には【出典:『書名』p.◯】の形式で出典を付すこと。
4. 全体で600字以内。スマートフォンで読みやすいよう、適宜改行すること。
5. 免責文は書かないこと(画面に常時表示されています)。
6. 法令改正の可能性がある事項は、最新の法令の確認を促すこと。

文章スタイル:
${style || "です・ます調で、平易かつ正確に。"}

文献抜粋:
${excerptText}`;
  const messages = [];
  for (const h of history || []) {
    if (h && h.q && h.a) {
      messages.push({ role: "user", content: String(h.q).slice(0, 500) });
      messages.push({ role: "assistant", content: String(h.a).slice(0, 2000) });
    }
  }
  messages.push({ role: "user", content: question });
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({ model: MODEL, max_tokens: 1500, system, messages }),
  });
  if (!res.ok) throw new Error("anthropic " + res.status + " " + (await res.text()).slice(0, 200));
  const data = await res.json();
  return data.content.filter(b => b.type === "text").map(b => b.text).join("\n").trim();
}

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8" } });

export default async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const field = String(body.field || "");
  const question = String(body.question || "").trim().slice(0, 400);
  const history = Array.isArray(body.history) ? body.history.slice(-2) : [];
  const cid = String(body.cid || req.headers.get("x-nf-client-connection-ip") || "anon").slice(0, 64);
  if (!FIELD_LABEL[field]) return json({ error: "分野が不正です" }, 400);
  if (!question) return json({ error: "質問を入力してください" }, 400);
  if (!(await checkRate(cid))) {
    return json({ answer: "本日のご利用回数の上限に達しました。明日以降に改めてご利用いただくか、当事務所の面談相談をご利用ください。" });
  }
  try {
    const excerpts = retrieve(field, question);
    if (!excerpts || !excerpts.length) {
      return json({ answer: `恐れ入りますが、【${FIELD_LABEL[field]}】の文献に関連する記載が見つかりませんでした。\n表現を変えてお試しいただくか、当事務所の面談相談をご利用ください。` });
    }
    const answer = await askClaude(field, question, excerpts, history);
    return json({ answer });
  } catch (e) {
    console.error(e);
    return json({ error: "回答を生成できませんでした。しばらくしてからお試しください。" }, 500);
  }
};

export const config = { path: "/api/ask" };
