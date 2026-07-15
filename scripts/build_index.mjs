// Build-time indexer: splits docs/<field>/*.md into retrieval chunks.
import fs from "node:fs";
import path from "node:path";

const FIELDS = ["hasan", "kotsujiko", "futei", "rikon", "souzoku"];
const OUT = "netlify/functions/data";
const CHUNK_TARGET = 2400; // characters per chunk (approx)

fs.mkdirSync(OUT, { recursive: true });

for (const field of FIELDS) {
  const dir = path.join("docs", field);
  const chunks = [];
  if (fs.existsSync(dir)) {
    const files = fs.readdirSync(dir).filter(f => /\.(md|txt)$/.test(f)).sort();
    for (const file of files) {
      let text = fs.readFileSync(path.join(dir, file), "utf8");
      let book = file.replace(/\.(md|txt)$/, "");
      const m = text.match(/^#\s*書名[::]\s*(.+)\s*\n/);
      if (m) { book = m[1].trim(); text = text.slice(m[0].length); }
      const parts = text.split(/<<page (\d+)>>/);
      if (parts.length > 1) {
        let cur = "", ps = null, pe = null;
        const flush = () => {
          if (cur.replace(/\s/g, "").length > 50) chunks.push({ book, ps, pe, text: cur.trim() });
          cur = ""; ps = null;
        };
        for (let i = 1; i < parts.length; i += 2) {
          const pn = Number(parts[i]);
          if (ps === null) ps = pn;
          pe = pn;
          cur += "\n" + (parts[i + 1] || "");
          if (cur.length >= CHUNK_TARGET) flush();
        }
        flush();
      } else {
        for (let i = 0; i < text.length; i += CHUNK_TARGET) {
          const t = text.slice(i, i + CHUNK_TARGET);
          if (t.replace(/\s/g, "").length > 50) chunks.push({ book, ps: null, pe: null, text: t });
        }
      }
    }
  }
  fs.writeFileSync(path.join(OUT, field + ".json"), JSON.stringify({ N: chunks.length, chunks }));
  console.log(`${field}: ${chunks.length} chunks`);
}

// bundle style guide (used in the system prompt)
const stylePath = "docs/style/style.md";
const style = fs.existsSync(stylePath) ? fs.readFileSync(stylePath, "utf8") : "";
fs.writeFileSync(path.join(OUT, "style.json"), JSON.stringify({ style }));
console.log("style guide bundled:", style.length, "chars");
