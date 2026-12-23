/**
 * 视觉触发的底层小工具：取用户消息里的图片引用、换算附件路径、调 Windows 自带 OCR。
 * 这里不做检索/注入（那部分在 index.js 里，用现成的 searchMemory）。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const OCR_SCRIPT = fileURLToPath(new URL("../tools/win-ocr.ps1", import.meta.url));

/** 取最后一条真实用户消息里的图片块（不看旧图，不看插件注入，不看工具结果）。 */
export function imageAttachmentsOfLastUser(messages = []) {
  const list = Array.isArray(messages) ? messages : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const m = list[i];
    if (!m || m.role !== "user") continue;
    const src = m.source || {};
    if (src.kind && String(src.kind).startsWith("plugin:")) continue;
    const blocks = Array.isArray(m.content) ? m.content : [];
    const out = [];
    const seen = new Set();
    for (const b of blocks) {
      if (!b || b.type !== "image" || !b.attachment) continue;
      const id = String(b.attachment.attachmentId || "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(b.attachment);
    }
    if (out.length) return out;
    // 这条 user 消息没有图（pre-step 末尾会被追加一条 runtime-context 的 user 消息）——继续往前找，
    // 别把它误当成"最后一条真实用户消息"然后得出「这轮没图」。
  }
  return [];
}

/** attachmentId 是 sha256:<hex>；DSH 的附件对象就放在 attachments/v1/objects/<前两位>/<hex>。 */
export function attachmentObjectPath(attachmentId) {
  const hex = String(attachmentId || "").replace(/^sha256:/i, "").toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hex)) return "";
  const home = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
  return path.join(home, "attachments", "v1", "objects", hex.slice(0, 2), hex);
}

/** OCR 会在汉字之间插空格（"翻 译"）——查词前把这种缝抹掉，别把二字词拆成两个单字。 */
export function normalizeVisionQuery(value, maxChars = 600) {
  let s = String(value ?? "").replace(/\r/g, " ").replace(/\n+/g, " ").replace(/\u00a0/g, " ");
  s = s.replace(/(?<=[\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/g, "");
  s = s.replace(/\s+/g, " ").trim();
  const chars = [...s];
  return chars.length > maxChars ? chars.slice(0, Math.max(1, maxChars)).join("") : s;
}

/** 有多少个字母/数字/汉字（不算空格和标点）——判断 OCR 结果是不是够拿去检索。 */
export function meaningfulCharCount(value) {
  return (String(value ?? "").match(/[\p{L}\p{N}]/gu) || []).length;
}

/**
 * 用 Windows 自带的 Windows.Media.Ocr 读一张图（本机已有 zh-Hans-CN）。
 * 返回 {ok,text,language,error}，从不抛——失败就只能说没读出来。
 * 不入库、不联网、不调模型；脚本是包里的 tools/win-ocr.ps1。
 */
export async function ocrImageWithWindows(filePath, { timeoutMs = 15000, signal = undefined } = {}) {
  if (process.platform !== "win32") return { ok: false, text: "", language: "", error: "not-windows" };
  const pathText = path.win32.normalize(String(filePath || ""));
  if (!pathText || !fs.existsSync(pathText)) return { ok: false, text: "", language: "", error: "image-not-found" };
  const sys = process.env.SystemRoot ? path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : "powershell.exe";
  const exe = fs.existsSync(sys) ? sys : "powershell.exe";
  try {
    const { stdout } = await execFileAsync(exe, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", OCR_SCRIPT, "-Path", pathText], {
      timeout: Math.max(1000, Number(timeoutMs) || 15000),
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
      encoding: "utf8",
      ...(signal ? { signal } : {}),
    });
    let data = null;
    try { data = JSON.parse(String(stdout || "").trim()); } catch { data = null; }
    if (!data || typeof data !== "object") return { ok: false, text: "", language: "", error: "ocr-bad-json" };
    if (!data.ok) return { ok: false, text: "", language: "", error: String(data.error || "ocr-failed") };
    return { ok: true, text: String(data.text || ""), language: String(data.language || ""), error: "" };
  } catch (err) {
    return { ok: false, text: "", language: "", error: String(err?.message || err) };
  }
}
