// 早安圖 AI 生圖中繼（Cloudflare Worker + Workers AI）
// 綁定：AI（Workers AI）。變數：ALLOWED_ORIGIN（必填）、ACCESS_CODE（選填，Secret）
const SIZES = { "1024x1024": [1024, 1024], "1024x1536": [1024, 1536] };

export default {
async fetch(req, env) {
const origin = req.headers.get("Origin") || "";
const allowed = (env.ALLOWED_ORIGIN || "").split(",").map(s => s.trim().replace(/\/$/, "")).filter(Boolean);
const ok = allowed.includes(origin);
const cors = {
"Access-Control-Allow-Origin": ok ? origin : (allowed[0] || ""),
"Access-Control-Allow-Methods": "POST, OPTIONS",
"Access-Control-Allow-Headers": "Content-Type, X-Access-Code",
"Access-Control-Max-Age": "86400",
"Vary": "Origin",
};
const json = (obj, status) => new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8" } });
const fail = (status, code, message) => json({ error: { code, message } }, status);

if (req.method === "OPTIONS") return new Response(null, { status: ok ? 204 : 403, headers: cors });
if (req.method !== "POST") return fail(405, "method", "只接受 POST");
if (!ok) return fail(403, "origin", "這個網站沒有使用權限");
if (env.ACCESS_CODE && req.headers.get("X-Access-Code") !== env.ACCESS_CODE) return fail(401, "bad_access_code", "通關密語錯誤");

let body;
try { body = await req.json(); } catch { return fail(400, "bad_json", "請求格式錯誤"); }
const prompt = String(body.prompt || "").slice(0, 2000);
if (!prompt) return fail(400, "no_prompt", "缺少畫面描述");
const [width, height] = SIZES[body.size] || SIZES["1024x1536"];

const form = new FormData();
form.append("prompt", prompt);
form.append("width", String(width));
form.append("height", String(height));
const packed = new Response(form);
try {
const out = await env.AI.run("@cf/black-forest-labs/flux-2-klein-4b", { multipart: { body: packed.body, contentType: packed.headers.get("content-type") } });
if (!out || !out.image) return fail(502, "upstream", "AI 沒有回傳圖片，請再試一次");
return json({ data: [{ b64_json: out.image }] }, 200);
} catch (e) {
const msg = String((e && e.message) || e);
console.error(msg);
if (/neurons|allocation|4006/i.test(msg)) return fail(429, "daily_limit", "今天的免費畫圖額度用完了，請明天早上 8 點後再試");
if (/flagged|nsfw|safety|moderat/i.test(msg)) return fail(400, "moderation_blocked", "畫面描述被安全審查擋下，請換個說法");
return fail(502, "upstream", "AI 畫圖失敗，請稍後再試");
}
},
};
