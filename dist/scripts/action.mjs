#!/usr/bin/env node

// scripts/action.mjs
import { appendFileSync, mkdirSync as mkdirSync2, readFileSync as readFileSync5, realpathSync, rmSync as rmSync3, writeFileSync as writeFileSync4 } from "node:fs";
import { tmpdir as tmpdir4 } from "node:os";
import { dirname as dirname2, join as join5, resolve as resolve4 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// scripts/attention.mjs
var TITLE = "changelog-action";
var escapeData = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var escapeProperty = (s) => escapeData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
var annotation = (kind, message, title) => `::${kind}${title ? ` title=${escapeProperty(title)}` : ""}::${escapeData(message)}`;
var text = (s) => String(s).replace(/[\r\n]+/g, " ").replace(/[\\`*[\]<>]/g, "\\$&");
var codeSpan = (s) => {
  const line2 = String(s).replace(/[\r\n]+/g, " ");
  const fence = "`".repeat(Math.max(0, ...(line2.match(/`+/g) || []).map((r) => r.length)) + 1);
  const pad = line2.startsWith("`") || line2.endsWith("`") ? " " : "";
  return `${fence}${pad}${line2}${pad}${fence}`;
};
var bullet = ({ title, message, command }) => {
  const at = command ? message.indexOf(command) : -1;
  const body = !command ? text(message) : at < 0 ? `${text(message)} ${codeSpan(command)}` : `${text(message.slice(0, at))}${codeSpan(command)}${text(message.slice(at + command.length))}`;
  return `- **${text(title)}**: ${body}`;
};
var attentionBlock = (warnings) => warnings.length ? `### Needs attention

${warnings.map(bullet).join("\n")}

` : "";
function collector({ title, log = console.log, warn } = {}) {
  const warnings = [];
  return {
    warn(message, o = {}) {
      const w = { title: o.title || title, message: String(message), ...o.command ? { command: o.command } : {} };
      warnings.push(w);
      if (warn) warn(message, o);
      else log(annotation("warning", w.message, w.title));
    },
    take: () => attentionBlock(warnings.splice(0))
  };
}

// scripts/check.mjs
import { readdirSync as readdirSync2, readFileSync, statSync } from "node:fs";
import { join as join3 } from "node:path";

// scripts/errors.mjs
var UsageError = class extends Error {
};
var RefusedError = class extends Error {
};

// scripts/note.mjs
var MAX_SLOGAN = 48;
var MAX_DESCRIPTION = 400;
var MAX_PICTURE = 2 * 1024 * 1024;
var PICTURE_SIZES = [
  [2400, 1260],
  [1200, 630]
];
var refuse = (message) => {
  throw new RefusedError(message);
};
var LINE_BREAKERS = /[\p{Cc}\u2028\u2029]/u;
var oneLine = (s) => s.replace(/\s+/g, " ").trim();
var KEYS = ["title", "description"];
function frontMatter(text2, at = "the release note") {
  const src = text2.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const m = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(src);
  if (!m) return { fields: {}, body: src };
  const fields = {};
  for (const line2 of m[1].split("\n")) {
    const kv = /^([A-Za-z_][\w.-]*):(?:\s+(.*))?$/.exec(line2);
    if (!kv || !KEYS.includes(kv[1])) continue;
    let value = (kv[2] ?? "").trim();
    if (/^[>|[{&*!]/.test(value) || /^(null|~)$/i.test(value) || value.startsWith("'") && !/^'.*'$/.test(value)) {
      refuse(`${at}: ${kv[1]} must be a plain one-line value, not ${value}`);
    }
    if (value.startsWith('"')) {
      try {
        value = JSON.parse(value);
      } catch {
        refuse(`${at}: ${kv[1]} is not a valid double-quoted string; use single quotes or escape it`);
      }
      if (typeof value !== "string") refuse(`${at}: ${kv[1]} is not a string`);
    } else if (/^'.*'$/.test(value)) value = value.slice(1, -1).replace(/''/g, "'");
    if (/[\p{Cc}\u2028\u2029]/u.test(value.replace(/[\t\n]/g, " "))) refuse(`${at}: ${kv[1]} holds a control character`);
    fields[kv[1]] = value;
  }
  return { fields, body: src.slice(m[0].length) };
}
function headingLine(body) {
  const lines = body.split("\n");
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const f = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null;
      continue;
    }
    if (f) {
      fence = f[1];
      continue;
    }
    const m = /^#\s+(.+?)(?:\s+#+)?\s*$/.exec(lines[i]);
    if (m) return { title: m[1], index: i };
  }
  return null;
}
var DASH = /\s+[—–-]\s+/;
function sloganOf(title, tag) {
  const m = DASH.exec(title);
  if (!m || title.slice(0, m.index) !== tag) return null;
  return oneLine(title.slice(m.index + m[0].length)).replace(/([^.])\.$/, "$1");
}
function readNote(text2, { tag, at }) {
  const { fields, body } = frontMatter(text2, at);
  const h = headingLine(body);
  if (!h) refuse(`${at}: no heading; the note starts with "# ${tag} \u2014 Slogan."`);
  const slogan = sloganOf(h.title, tag);
  if (slogan === null) refuse(`${at}: the heading "${h.title}" is not "${tag} \u2014 Slogan."`);
  if (!slogan) refuse(`${at}: the heading has no slogan after "${tag} \u2014"`);
  if (LINE_BREAKERS.test(slogan)) refuse(`${at}: the heading holds a control character`);
  if ([...slogan].length > MAX_SLOGAN) refuse(`${at}: the slogan "${slogan}" is ${[...slogan].length} characters, the limit is ${MAX_SLOGAN}`);
  if (fields.title !== void 0 && fields.title !== h.title) refuse(`${at}: the title "${fields.title}" of the front matter differs from the heading "${h.title}"`);
  let description = fields.description === void 0 ? null : oneLine(fields.description);
  if (description === "") description = null;
  if (description !== null && [...description].length > MAX_DESCRIPTION) {
    refuse(`${at}: the description is ${[...description].length} characters, the limit is ${MAX_DESCRIPTION}`);
  }
  const rest = body.split("\n").slice(h.index + 1).join("\n").replace(/^\n+/, "");
  return { title: h.title, slogan, description, body: rest };
}
function checkPicture(bytes) {
  const b = Buffer.from(bytes);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (b.length < 24 || !b.subarray(0, 8).equals(sig) || b.toString("ascii", 12, 16) !== "IHDR") return ["not a PNG"];
  const errors = [];
  if (b.length > MAX_PICTURE) errors.push(`larger than ${MAX_PICTURE / 1024 / 1024} MiB`);
  const width = b.readUInt32BE(16);
  const height = b.readUInt32BE(20);
  if (width > 2147483647 || height > 2147483647) return ["not a PNG (IHDR size out of range)"];
  if (!PICTURE_SIZES.some(([w, h]) => w === width && h === height)) {
    errors.push(`${width}x${height} is not ${PICTURE_SIZES.map(([w, h]) => `${w}x${h}`).join(" or ")}`);
  }
  return errors;
}

// node_modules/@octolab/hugs/record-core/fields.mjs
var WS = "\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
var RE_WS = new RegExp(`[${WS}]`, "u");
var RE_WS_RUN = new RegExp(`[${WS}]+`, "gu");
var RE_EDGES = new RegExp(`^[${WS}]+|[${WS}]+$`, "gu");
var RE_CC = new RegExp("\\p{Cc}", "u");
var RE_NOT_EMOJI = /[\u0000-\u007f\p{L}\p{N}\p{Z}\p{Cc}]/u;
var RE_URL = /^https:\/\/[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?::[0-9]+)?(?:[/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;
var AXIS_VALUE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
var trim = (text2) => text2.replace(RE_EDGES, "");
var collapse = (text2) => trim(text2.replace(RE_WS_RUN, " "));
var isWhiteSpace = (ch) => RE_WS.test(ch) && ch.length === 1;
var codePoints = (text2) => [...text2];
var length = (text2) => codePoints(text2).length;
function isLine(text2) {
  if (typeof text2 !== "string" || text2 === "") return false;
  if (text2.includes("  ")) return false;
  for (const ch of text2) if (isWhiteSpace(ch) && ch !== " " || RE_CC.test(ch)) return false;
  return !isWhiteSpace(text2[0]) && !isWhiteSpace(text2[text2.length - 1]);
}
var isUrl = (text2) => RE_URL.test(text2);
function note(field, klass, code, detail) {
  const item = { field, class: klass, code };
  if (detail !== void 0) item.detail = detail;
  return item;
}
var warning = (field, code, detail) => note(field, "warning", code, detail);
var formError = (field, code, detail) => note(field, "form-error", code, detail);
function isEmoji(token) {
  const n = length(token);
  return n >= 1 && n <= 8 && !RE_NOT_EMOJI.test(token);
}
function firstToken(text2) {
  const found = RE_WS.exec(text2);
  return found === null ? [text2, text2.length] : [text2.slice(0, found.index), found.index];
}
function describe(description) {
  const text2 = trim(description ?? "");
  if (text2 === "") {
    return { emoji: null, about: null, diagnostics: [warning("project.emoji", "no-emoji"), warning("project.about", "no-description")] };
  }
  const diagnostics = [];
  const [token, end] = firstToken(text2);
  let emoji = null;
  let rest = text2;
  if (isEmoji(token) && end < text2.length) {
    emoji = token;
    rest = text2.slice(end);
  } else {
    diagnostics.push(warning("project.emoji", "no-emoji"));
  }
  let about = collapse(rest);
  if (!isLine(about)) {
    about = null;
    diagnostics.push(warning("project.about", "not-a-line"));
  }
  return { emoji, about, diagnostics };
}
function homepage(value) {
  const text2 = trim(value ?? "");
  if (text2 === "") return { url: null, diagnostics: [] };
  if (isUrl(text2)) return { url: text2, diagnostics: [] };
  return { url: null, diagnostics: [warning("project.url", "invalid-homepage")] };
}
function axes(topics, isTemplate) {
  const diagnostics = [];
  const one = (axis) => {
    const start = `${axis}--`;
    const values = (Array.isArray(topics) ? topics : []).filter((topic) => typeof topic === "string" && topic.startsWith(start)).map((topic) => topic.slice(start.length));
    const field = `project.${axis}`;
    if (values.length > 1) {
      diagnostics.push(formError(field, "multiple-values", values.join(", ")));
      return [null, values.length];
    }
    if (values.length === 1) {
      const value = values[0];
      if (value === "") {
        diagnostics.push(formError(field, "empty-value"));
        return [null, 1];
      }
      if (!AXIS_VALUE.test(value)) {
        diagnostics.push(formError(field, "invalid-value", value));
        return [null, 1];
      }
      if (axis === "status" && value === "archived") {
        diagnostics.push(formError(field, "archived-is-a-flag"));
        return [null, 1];
      }
    }
    return [values.length ? values[0] : null, values.length];
  };
  let [kind, count] = one("kind");
  if (count === 0) {
    if (isTemplate) kind = "template";
    else diagnostics.push(warning("project.kind", "no-declaration"));
  } else if (kind === "template" && !isTemplate) {
    diagnostics.push(formError("project.kind", "template-without-flag"));
    kind = null;
  } else if (kind !== null && kind !== "template" && isTemplate) {
    diagnostics.push(formError("project.kind", "kind-against-template-flag", kind));
    kind = null;
  }
  const [theme, themes] = one("theme");
  if (themes === 0) diagnostics.push(warning("project.theme", "no-declaration"));
  const [family] = one("family");
  let [status, statuses] = one("status");
  if (statuses === 0) status = "active";
  return { kind, theme, family, status, diagnostics };
}
var S = "[\\t\\n\\f\\r ]";
var NS = "[^\\t\\n\\f\\r ]";
function names(list, loneLower = false) {
  return list.map((name) => loneLower && name.length === 1 ? name : name.replace(/[a-z]/g, (ch) => `[${ch}${ch.toUpperCase()}]`)).join("|");
}
var RE_LINK = /\[([^[\]]*)\](?:\([^()]*(?:\([^()]*\)[^()]*)*\)|\[[^\]]*\])/g;
var RE_LINK_ANY = new RegExp(RE_LINK.source);
var REMOVED_NAMES = ["sup", "sub", "picture", "svg", "style", "script"];
var BLOCK_NAMES = [
  "address",
  "article",
  "aside",
  "blockquote",
  "center",
  "details",
  "dialog",
  "div",
  "dl",
  "fieldset",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "ul"
];
var INLINE_NAMES = [
  "a",
  "abbr",
  "b",
  "bdi",
  "bdo",
  "br",
  "cite",
  "code",
  "del",
  "dfn",
  "em",
  "font",
  "i",
  "img",
  "ins",
  "kbd",
  "mark",
  "q",
  "s",
  "samp",
  "small",
  "span",
  "strike",
  "strong",
  "tt",
  "u",
  "var",
  "wbr"
];
var RE_ELEMENT = new RegExp(`<(?:${names(REMOVED_NAMES)})(?:${S}[^>]*)?>[^]*?</(?:${names(REMOVED_NAMES)})${S}*>`, "g");
var RE_TAG = new RegExp(`</?(?:${names([...BLOCK_NAMES, ...INLINE_NAMES], true)})(?:${S}[^<>]*)?/?>`, "g");
var ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\xA0",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  copy: "\xA9",
  reg: "\xAE",
  trade: "\u2122"
};
var RE_ENTITY = new RegExp(`&(${Object.keys(ENTITIES).join("|")}|#[0-9]+|#[xX][0-9A-Fa-f]+);`, "g");
var RE_BLOCK_HTML = new RegExp(`^</?(?:${names(BLOCK_NAMES)})(?:${S}|[/>]|$)`);
var RE_BLOCK_DEFINITION = new RegExp(`^\\[[^\\]]+\\]:[ \\t]*${NS}`);

// scripts/schema.mjs
import { mkdtempSync as mkdtempSync2, rmSync as rmSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { tmpdir as tmpdir2 } from "node:os";
import { join as join2 } from "node:path";

// node_modules/@octolab/hugs/record-core/cue.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
var CUE_VERSION = "v0.18.0";
var CUE_SHA256 = {
  "darwin-amd64": "d122cb6717bc6b80240882a3a85ae5d364e5483e57829c185d58214bd93206e9",
  "darwin-arm64": "9f8959a8a8bee82db08facd890b138f285c0b850b8b18125086761c0fded58a5",
  "linux-amd64": "6f763cc20c42174344fbead70737714d63a50c3fa7ec71179e67974c4f9c5f81",
  "linux-arm64": "20b99a70821f358413318d80c956d36214aa98f61307af19130d31c3490b8451"
};
var CueError = class extends Error {
};
function cuePlatform(platform = process.platform, arch = process.arch) {
  const os = { darwin: "darwin", linux: "linux" }[platform];
  const cpu = { x64: "amd64", arm64: "arm64" }[arch];
  return os && cpu ? `${os}-${cpu}` : null;
}
function onPath(env) {
  try {
    const out = execFileSync("cue", ["version"], { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return out.split("\n")[0].trim() === `cue version ${CUE_VERSION}` ? "cue" : null;
  } catch {
    return null;
  }
}
function trusted(path, kind) {
  let st;
  try {
    st = lstatSync(path);
  } catch {
    return false;
  }
  if (kind === "dir" ? !st.isDirectory() : !st.isFile()) return false;
  if (typeof process.getuid === "function" && st.uid !== process.getuid()) return false;
  return (st.mode & 18) === 0;
}
async function step(what, fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof CueError) throw err;
    throw new CueError(`${what}: ${String(err.stderr || err.message).trim()}`);
  }
}
async function ensureCue({ env = process.env, fetcher = fetch, platform = process.platform, arch = process.arch } = {}) {
  if (env.CUE_BIN) return env.CUE_BIN;
  const local = onPath(env);
  if (local) return local;
  const p = cuePlatform(platform, arch);
  if (!p) throw new CueError(`cue ${CUE_VERSION} has no pinned build for ${platform}/${arch}; run the job on Linux or macOS`);
  const base = env.RUNNER_TEMP || tmpdir();
  const cache = join(base, `octolab-cue-${CUE_VERSION}-${p}`);
  const bin = join(cache, "cue");
  try {
    mkdirSync(cache, { recursive: true, mode: 448 });
  } catch {
  }
  const ours = trusted(cache, "dir");
  if (ours && trusted(bin, "file")) return bin;
  const [os, cpu] = p.split("-");
  const name = `cue_${CUE_VERSION}_${os}_${cpu}.tar.gz`;
  const res = await step(`downloading ${name}`, () => fetcher(`https://github.com/cue-lang/cue/releases/download/${CUE_VERSION}/${name}`, { signal: AbortSignal.timeout(12e4) }));
  if (!res.ok) throw new CueError(`downloading ${name}: ${res.status}`);
  const bytes = await step(`downloading ${name}`, async () => Buffer.from(await res.arrayBuffer()));
  const sum = createHash("sha256").update(bytes).digest("hex");
  if (sum !== CUE_SHA256[p]) throw new CueError(`${name}: sha256 ${sum} is not the pinned ${CUE_SHA256[p]}`);
  const own = await step(`unpacking ${name}`, () => mkdtempSync(join(ours ? cache : base, "octolab-cue-")));
  let keep = false;
  try {
    await step(`unpacking ${name}`, () => {
      const archive = join(own, name);
      writeFileSync(archive, bytes);
      execFileSync("tar", ["-xzf", archive, "-C", own, "cue"], { stdio: ["ignore", "ignore", "pipe"] });
      rmSync(archive, { force: true });
    });
    if (!ours) {
      keep = true;
      return join(own, "cue");
    }
    await step(`caching ${name}`, () => renameSync(join(own, "cue"), bin));
  } finally {
    if (!keep) rmSync(own, { recursive: true, force: true });
  }
  return bin;
}
function cueVet(cue, args, { cwd, maxBuffer = 64 << 20 } = {}) {
  try {
    execFileSync(cue, ["vet", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer });
    return [];
  } catch (err) {
    if (err.status === void 0 || err.status === null) throw new CueError(`running ${cue} vet: ${err.message}`);
    const text2 = `${err.stderr || ""}${err.stdout || ""}`.trim();
    return text2 ? text2.split("\n") : [`cue vet exited with ${err.status}`];
  }
}
function schemaDirectory(caller = import.meta.url) {
  const url = true ? new URL("../schema/hugs/", caller) : new URL("../schema/", import.meta.url);
  return dirname(fileURLToPath(new URL("core.cue", url)));
}
function schemaFiles(directory) {
  return readdirSync(directory).filter((name) => name.endsWith(".cue")).sort().map((name) => join(directory, name));
}
function vetFiles(cue, definition, schemas, files, options) {
  if (files.length === 0) return [];
  const positional = [...schemas, ...files].map((file) => file.startsWith("-") ? `./${file}` : file);
  return cueVet(cue, ["-c", "-d", definition, ...positional], options);
}

// node_modules/@octolab/hugs/record-core/contract.mjs
var CONTRACT = 1;

// scripts/schema.mjs
var SCHEMA_DIR = schemaDirectory(import.meta.url);
var SCHEMA = schemaFiles(SCHEMA_DIR);
var VERSION_DEFINITION = "#ChangelogVersion";
var NEIGHBORS_DEFINITION = "#Neighbors";
function vetFiles2(cue, files, definition) {
  return vetFiles(cue, definition, SCHEMA, files);
}
function vet(cue, text2, definition = VERSION_DEFINITION) {
  const dir = mkdtempSync2(join2(tmpdir2(), "changelog-record-"));
  try {
    const file = join2(dir, "record.json");
    writeFileSync2(file, text2);
    return vetFiles2(cue, [file], definition).map((line2) => line2.replaceAll(dir, ".").replaceAll(SCHEMA_DIR, "schema/hugs"));
  } finally {
    rmSync2(dir, { recursive: true, force: true });
  }
}

// scripts/record.mjs
var ROOT = "history";
var RECORD_EXT = ".json";
var PICTURE_EXT = ".png";
var TYPE = "changelog";
var NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
var STABLE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
var PRERELEASE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)-/;
var URL_FORM = /^https:\/\/[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]+)?([/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;
function plainURL(s) {
  if (typeof s !== "string" || !URL_FORM.test(s)) return false;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && u.hostname !== "" && u.username === "" && u.password === "";
  } catch {
    return false;
  }
}
var dayOf = (publishedAt) => String(publishedAt).slice(0, 10);
function toSecond(timestamp) {
  const t = new Date(timestamp);
  if (Number.isNaN(t.getTime())) throw new Error(`not a timestamp: ${timestamp}`);
  return t.toISOString().replace(/\.\d{3}Z$/, "Z");
}
var keyOf = (record) => record.kind === "release" ? record.tag : record.kind === "milestone" ? record.milestone : "revived";
var stemOf = (day, key) => `${day}-${key}`;
var recordPath = (project, stem) => `${ROOT}/${project}/${stem}${RECORD_EXT}`;
var picturePath = (project, stem) => `${ROOT}/${project}/${stem}${PICTURE_EXT}`;
function matchesKey(file, key) {
  const m = /^(\d{4}-\d{2}-\d{2})-(.+)\.json$/.exec(file);
  return Boolean(m) && m[2] === key;
}
var kindOf = (repositoryName) => /-action$/.test(repositoryName) ? "action" : null;
function repositoryKind(topics, isTemplate) {
  const { kind, diagnostics } = axes(topics, isTemplate);
  const kindNote = diagnostics.find(({ field }) => field === "project.kind");
  if (!kindNote) return { kind, problem: null };
  const { class: klass, code, detail } = kindNote;
  return { kind, problem: {
    class: klass,
    code,
    ...detail !== void 0 || code === "template-without-flag" ? { detail: detail ?? "template" } : {}
  } };
}
function releaseRecord(r) {
  const stem = stemOf(dayOf(r.publishedAt), r.tag);
  return {
    schema: CONTRACT,
    type: TYPE,
    kind: "release",
    project: {
      name: r.project,
      emoji: r.emoji ?? null,
      about: r.about ?? null,
      url: r.url ?? null,
      kind: r.kind ?? null
    },
    repository: r.repository,
    repository_id: r.repositoryId,
    tag: r.tag,
    sha: r.sha,
    milestone: null,
    published_at: r.publishedAt,
    slogan: r.slogan,
    description: r.description ?? null,
    links: {
      release: `https://github.com/${r.repository}/releases/tag/${r.tag}`,
      notes: r.notesUrl ?? null,
      page: null
    },
    thumb: r.thumb ? `${stem}${PICTURE_EXT}` : null,
    written_by: r.writtenBy,
    neighbors: r.neighbors ?? []
  };
}
var canonical = (record) => JSON.stringify(record, null, 2).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`) + "\n";
var isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var REPO_FORM = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
var SHA_FORM = /^[0-9a-f]{40}$/;
var TIME_FORM = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
var WRITTEN_BY_FORM = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+@v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/;
var EMOJI_FORBIDDEN = /[\x00-\x7f\p{L}\p{N}\p{Z}\p{Cc}]/u;
var LINE_FORBIDDEN = /[\p{Cc}\u2028\u2029]/u;
var ASCII_WS_START = /^[^ \t\n\f\r]/;
var ASCII_WS_END = /[^ \t\n\f\r]$/;
var ASCII_WS_DOUBLE = /[ \t\n\f\r]{2}/;
var REF_TAG_FORM = /^[^ \t\n\f\r]+$/;
var PLATFORM_FORM = /^[a-z0-9]+\/[a-z0-9]+$/;
var VANITY_NAME_FORM = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;
var VANITY_MODULE_FORM = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(\/[a-z0-9]([a-z0-9._-]*[a-z0-9])?)*$/;
var VANITY_PACKAGE_FORM = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(\/[A-Za-z0-9._~+-]+)*$/;
var VANITY_CMD_FORBIDDEN = /\/cmd\/(testdata|vendor)$/;
var VANITY_CMD_NAME_FORM = /^[A-Za-z0-9~+-][A-Za-z0-9._~+-]*$/;
var LINK_SLOGAN_FORBIDDEN_WS = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/;
var VERSION_KEYS = ["schema", "type", "kind", "project", "repository", "repository_id", "tag", "sha", "milestone", "published_at", "slogan", "description", "links", "thumb", "written_by", "neighbors"];
var PROJECT_KEYS = ["name", "emoji", "about", "url", "kind"];
var LINKS_KEYS = ["release", "notes", "page"];
var INSTALL_REF_KEYS = ["type", "showcase", "name", "tag", "since", "platforms"];
var BREW_REF_KEYS = ["type", "showcase", "name", "tag", "package", "service"];
var VANITY_REF_KEYS = ["type", "showcase", "name", "tag", "module", "main_packages"];
var SKILLS_REF_KEYS = ["type", "showcase", "name", "tag", "skills"];
var CHANGELOG_REF_KEYS = ["type", "showcase", "name", "tag", "notes", "slogan"];
var isChangelogLine = (s) => typeof s === "string" && s.length > 0 && ASCII_WS_START.test(s) && ASCII_WS_END.test(s) && !LINE_FORBIDDEN.test(s) && !ASCII_WS_DOUBLE.test(s);
var isChangelogSlogan = (s) => isChangelogLine(s) && [...s].length <= 48 && !/[^.]\.$/u.test(s);
var isChangelogLinkSlogan = (s) => isChangelogSlogan(s) && !LINK_SLOGAN_FORBIDDEN_WS.test(s) && s !== ".";
var isSortedUnique = (arr) => {
  for (let i = 1; i < arr.length; i++) {
    if (!(arr[i - 1] < arr[i])) return false;
  }
  return true;
};
var isRefTag = (v) => v === null || typeof v === "string" && REF_TAG_FORM.test(v);
function validateNeighbor(n, prefix, errors) {
  switch (n.type) {
    case "install":
      checkExactKeys(n, INSTALL_REF_KEYS, prefix, errors);
      if (typeof n.showcase !== "string" || !REPO_FORM.test(n.showcase)) errors.push(`${prefix}showcase: must match #Repository`);
      if (typeof n.name !== "string" || !NAME.test(n.name) || n.name.length > 64) errors.push(`${prefix}name: must match #InstallName`);
      if (!isRefTag(n.tag)) errors.push(`${prefix}tag: must be non-whitespace string or null`);
      if (n.since !== null && (typeof n.since !== "string" || !STABLE.test(n.since))) errors.push(`${prefix}since: must be #InstallTag or null`);
      if (!Array.isArray(n.platforms) || n.platforms.length < 1 || !n.platforms.every((p) => typeof p === "string" && PLATFORM_FORM.test(p)) || !isSortedUnique(n.platforms)) {
        errors.push(`${prefix}platforms: must match #InstallPlatforms`);
      }
      return;
    case "brew":
      checkExactKeys(n, BREW_REF_KEYS, prefix, errors);
      if (typeof n.showcase !== "string" || !REPO_FORM.test(n.showcase)) errors.push(`${prefix}showcase: must match #Repository`);
      if (typeof n.name !== "string" || !NAME.test(n.name) || n.name.length > 100) errors.push(`${prefix}name: must match #BrewName`);
      if (!isRefTag(n.tag)) errors.push(`${prefix}tag: must be non-whitespace string or null`);
      if (n.package !== "formula" && n.package !== "cask") errors.push(`${prefix}package: must match #BrewPackage`);
      if (typeof n.service !== "boolean") errors.push(`${prefix}service: must be boolean`);
      return;
    case "vanity": {
      checkExactKeys(n, VANITY_REF_KEYS, prefix, errors);
      if (typeof n.showcase !== "string" || !REPO_FORM.test(n.showcase)) errors.push(`${prefix}showcase: must match #Repository`);
      if (typeof n.name !== "string" || !VANITY_NAME_FORM.test(n.name) || n.name.length > 64) errors.push(`${prefix}name: must match #VanityName`);
      if (!isRefTag(n.tag)) errors.push(`${prefix}tag: must be non-whitespace string or null`);
      const moduleOk = typeof n.module === "string" && VANITY_MODULE_FORM.test(n.module);
      if (!moduleOk) errors.push(`${prefix}module: must match #VanityModule`);
      if (!Array.isArray(n.main_packages)) {
        errors.push(`${prefix}main_packages: expected an array`);
      } else {
        const allValid = n.main_packages.every((p) => {
          if (typeof p !== "string" || !VANITY_PACKAGE_FORM.test(p) || VANITY_CMD_FORBIDDEN.test(p)) return false;
          if (!moduleOk) return true;
          return p === n.module || p.startsWith(`${n.module}/cmd/`) && VANITY_CMD_NAME_FORM.test(p.slice(n.module.length + 5));
        });
        if (!allValid || !isSortedUnique(n.main_packages)) errors.push(`${prefix}main_packages: must match #VanityMainPackages for module`);
      }
      return;
    }
    case "skills":
      checkExactKeys(n, SKILLS_REF_KEYS, prefix, errors);
      if (typeof n.showcase !== "string" || !REPO_FORM.test(n.showcase)) errors.push(`${prefix}showcase: must match #Repository`);
      if (typeof n.name !== "string" || !NAME.test(n.name) || n.name.length > 64) errors.push(`${prefix}name: must match #SkillName`);
      if (!isRefTag(n.tag)) errors.push(`${prefix}tag: must be non-whitespace string or null`);
      if (!Array.isArray(n.skills) || n.skills.length < 1 || !n.skills.every((s) => typeof s === "string" && NAME.test(s) && s.length <= 64)) {
        errors.push(`${prefix}skills: must be a non-empty list of #SkillName`);
      }
      return;
    case "changelog":
      checkExactKeys(n, CHANGELOG_REF_KEYS, prefix, errors);
      if (typeof n.showcase !== "string" || !REPO_FORM.test(n.showcase)) errors.push(`${prefix}showcase: must match #Repository`);
      if (typeof n.name !== "string" || !NAME.test(n.name)) errors.push(`${prefix}name: must match #ChangelogName`);
      if (!isRefTag(n.tag)) errors.push(`${prefix}tag: must be non-whitespace string or null`);
      if (n.notes !== null && !isSchemaURL(n.notes)) errors.push(`${prefix}notes: must be #URL or null`);
      if (n.slogan !== null && !isChangelogLinkSlogan(n.slogan)) errors.push(`${prefix}slogan: must be #ChangelogLinkSlogan or null`);
      return;
    default:
      errors.push(`${prefix}type: invalid neighbor type ${JSON.stringify(n.type)}`);
  }
}
var isEmoji2 = (s) => {
  if (typeof s !== "string") return false;
  const len = [...s].length;
  return len >= 1 && len <= 8 && !EMOJI_FORBIDDEN.test(s);
};
var isValidTime = (s) => {
  if (typeof s !== "string" || !TIME_FORM.test(s)) return false;
  const d = new Date(s);
  return !Number.isNaN(d.getTime()) && d.toISOString().replace(".000Z", "Z") === s;
};
var isSchemaURL = (s) => typeof s === "string" && URL_FORM.test(s);
function checkExactKeys(obj, required, prefix, errors) {
  const keys = Object.keys(obj);
  for (const k of required) {
    if (!Object.hasOwn(obj, k)) errors.push(`${prefix}${k}: field is required`);
  }
  const allowed = new Set(required);
  for (const k of keys) {
    if (!allowed.has(k)) errors.push(`${prefix}${k}: field not allowed`);
  }
}
function validateChangelogVersion(record) {
  const errors = [];
  if (!isPlainObject(record)) return ["record: expected an object"];
  checkExactKeys(record, VERSION_KEYS, "", errors);
  if (record.schema !== CONTRACT) errors.push(`schema: conflicting value ${JSON.stringify(record.schema)} (expected ${CONTRACT})`);
  if (record.type !== TYPE) errors.push(`type: conflicting value ${JSON.stringify(record.type)} (expected "${TYPE}")`);
  const validKind = ["release", "milestone", "revival"].includes(record.kind);
  if (!validKind) errors.push(`kind: invalid value ${JSON.stringify(record.kind)}`);
  if (!isPlainObject(record.project)) {
    errors.push("project: expected an object");
  } else {
    checkExactKeys(record.project, PROJECT_KEYS, "project.", errors);
    const p = record.project;
    if (typeof p.name !== "string" || !NAME.test(p.name)) errors.push("project.name: must match #ChangelogName");
    if (p.emoji !== null && !isEmoji2(p.emoji)) errors.push("project.emoji: must be #Emoji or null");
    if (p.about !== null && !isChangelogLine(p.about)) errors.push("project.about: must be #ChangelogLine or null");
    if (p.url !== null && !isSchemaURL(p.url)) errors.push("project.url: must be #URL or null");
    if (p.kind !== null && (typeof p.kind !== "string" || !NAME.test(p.kind))) errors.push("project.kind: must be #Kind or null");
  }
  if (typeof record.repository !== "string" || !REPO_FORM.test(record.repository)) errors.push("repository: must match #Repository");
  if (typeof record.repository_id !== "number" || !Number.isSafeInteger(record.repository_id) || record.repository_id <= 0) {
    errors.push("repository_id: must be a positive safe integer");
  }
  if (record.tag !== null && (typeof record.tag !== "string" || !STABLE.test(record.tag))) errors.push("tag: must be #ChangelogTag or null");
  if (record.sha !== null && (typeof record.sha !== "string" || !SHA_FORM.test(record.sha))) errors.push("sha: must be #SHA or null");
  if (record.milestone !== null && (typeof record.milestone !== "string" || !NAME.test(record.milestone) || record.milestone === "revived")) {
    errors.push('milestone: must be #ChangelogName (not "revived") or null');
  }
  const timeOk = isValidTime(record.published_at);
  if (!timeOk) errors.push("published_at: must be #Time");
  if (!isChangelogSlogan(record.slogan)) {
    errors.push("slogan: must be #ChangelogSlogan");
  }
  if (record.description !== null && (!isChangelogLine(record.description) || [...record.description].length > 400)) {
    errors.push("description: must be #ChangelogLine of at most 400 runes or null");
  }
  if (!isPlainObject(record.links)) {
    errors.push("links: expected an object");
  } else {
    checkExactKeys(record.links, LINKS_KEYS, "links.", errors);
    for (const k of LINKS_KEYS) {
      if (record.links[k] !== null && !isSchemaURL(record.links[k])) errors.push(`links.${k}: must be #URL or null`);
    }
  }
  if (record.written_by !== "manual" && (typeof record.written_by !== "string" || !WRITTEN_BY_FORM.test(record.written_by))) {
    errors.push("written_by: must match #WrittenBy");
  }
  if (!Array.isArray(record.neighbors)) {
    errors.push("neighbors: expected an array");
  } else {
    const seen = /* @__PURE__ */ new Set();
    for (let i = 0; i < record.neighbors.length; i++) {
      const n = record.neighbors[i];
      if (!isPlainObject(n)) {
        errors.push(`neighbors.${i}: expected an object`);
        continue;
      }
      validateNeighbor(n, `neighbors.${i}.`, errors);
      if (typeof n.type === "string" && typeof n.showcase === "string") {
        const pair = `${n.type} ${n.showcase}`;
        if (seen.has(pair)) errors.push(`neighbors.${i}: duplicate showcase ${pair}`);
        seen.add(pair);
      }
    }
  }
  if (validKind) {
    let key = null;
    if (record.kind === "release") {
      if (typeof record.tag !== "string") errors.push("tag: required for release");
      if (typeof record.sha !== "string") errors.push("sha: required for release");
      if (record.milestone !== null) errors.push("milestone: must be null for release");
      if (isPlainObject(record.links)) {
        const wantRelease = `https://github.com/${record.repository}/releases/tag/${record.tag}`;
        if (record.links.release !== wantRelease) errors.push(`links.release: must be ${wantRelease}`);
        if (record.links.page !== null) errors.push("links.page: must be null for release");
      }
      if (typeof record.tag === "string") key = record.tag;
    } else if (record.kind === "milestone") {
      if (record.tag !== null) errors.push("tag: must be null for milestone");
      if (record.sha !== null) errors.push("sha: must be null for milestone");
      if (typeof record.milestone !== "string") errors.push("milestone: required for milestone");
      if (isPlainObject(record.links)) {
        if (record.links.release !== null) errors.push("links.release: must be null for milestone");
        if (record.links.notes !== null) errors.push("links.notes: must be null for milestone");
      }
      if (typeof record.milestone === "string") key = record.milestone;
    } else if (record.kind === "revival") {
      if (record.tag !== null) errors.push("tag: must be null for revival");
      if (record.sha !== null) errors.push("sha: must be null for revival");
      if (record.milestone !== null) errors.push("milestone: must be null for revival");
      if (isPlainObject(record.links)) {
        if (record.links.release !== null) errors.push("links.release: must be null for revival");
        if (record.links.notes !== null) errors.push("links.notes: must be null for revival");
      }
      key = "revived";
    }
    if (timeOk && key !== null) {
      const wantThumb = `${record.published_at.slice(0, 10)}-${key}.png`;
      if (record.thumb !== null && record.thumb !== wantThumb) {
        errors.push(`thumb: must be ${wantThumb} or null`);
      }
    } else if (record.thumb !== null && typeof record.thumb !== "string") {
      errors.push("thumb: must be a string or null");
    }
  }
  return errors;
}

// scripts/ownership.mjs
var FILE = "ownership.yml";
var LABEL = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
var ID = /^[1-9][0-9]*$/;
var LINE = /^([^:\s"'{}]+): \{"([^"]*)": "([^"]*)"\}$/;
var EXPECTED = `expected <name>: {"<repository id>": "owner/repo"}`;
var MISSING = `${FILE} is missing; every showcase holds its names in it`;
var isId = (s) => ID.test(s) && Number.isSafeInteger(Number(s));
var before = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) < 0;
function parse(text2) {
  const names2 = /* @__PURE__ */ new Map();
  if (text2 === "") return { names: names2 };
  const lines = text2.split("\n");
  const tail = lines.pop();
  if (tail !== "") lines.push(null);
  let last = null;
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    const m = lines[i] === null ? null : LINE.exec(lines[i]);
    if (!m || !NAME.test(m[1]) || !isId(m[2]) || !LABEL.test(m[3])) return { error: `${FILE}:${n}: ${EXPECTED}` };
    const [, name, id, label] = m;
    if (names2.has(name)) return { error: `${FILE}:${n}: ${name} appears twice` };
    if (last !== null && !before(last, name)) return { error: `${FILE}:${n}: ${name} is out of order; lines are sorted by name` };
    names2.set(name, { id: Number(id), label });
    last = name;
  }
  return { names: names2 };
}
var line = (name, { id, label }) => `${name}: {${JSON.stringify(String(id))}: ${JSON.stringify(label)}}`;
function serialize(names2) {
  const sorted = [...names2].sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
  return sorted.map(([name, v]) => `${line(name, v)}
`).join("");
}
var heldBy = (name, { id, label }) => `${name} is held by ${label} (repository ${id}) in ${FILE}; choose another name, or a maintainer moves the line`;
function recordProblem(names2, name, id) {
  const owner = names2.get(name);
  if (!owner) return `${name} has records but no line in ${FILE}`;
  if (owner.id !== id) return `repository ${id} does not hold ${name}; ${FILE} gives it to ${owner.label} (${owner.id})`;
  return null;
}

// scripts/check.mjs
var KINDS = ["release", "milestone", "revival"];
var placeOf = (record) => ({ project: record.project?.name, stem: stemOf(dayOf(record.published_at), keyOf(record)) });
function placeProblems(project, stem, record, picture) {
  const problems = [];
  if (!KINDS.includes(record?.kind)) {
    problems.push(`kind must be one of ${KINDS.join(", ")}`);
    return problems;
  }
  const want = placeOf(record);
  if (want.project !== project || want.stem !== stem) problems.push(`the announcement must be ${ROOT}/${want.project}/${want.stem}${RECORD_EXT}`);
  const file = `${stem}${PICTURE_EXT}`;
  if (record.thumb === file && !picture) problems.push(`thumb is ${file}, but there is no ${file}`);
  if (record.thumb === null && picture) problems.push(`${file} is there, but thumb is null`);
  if (picture) for (const p of checkPicture(picture)) problems.push(`${file}: ${p}`);
  return problems;
}
var isDir = (path) => statSync(path).isDirectory();
function readTree(root) {
  const base = join3(root, ROOT);
  const problems = [];
  let projects;
  try {
    projects = readdirSync2(base).sort();
  } catch {
    return { records: [], problems: [`${ROOT}: no such directory under ${root}`] };
  }
  const records = [];
  for (const project of projects) {
    const dir = join3(base, project);
    if (!isDir(dir)) {
      problems.push(`${ROOT}/${project}: only project directories belong in ${ROOT}/`);
      continue;
    }
    const files = readdirSync2(dir).sort();
    for (const file of files) {
      const at = `${ROOT}/${project}/${file}`;
      if (isDir(join3(dir, file))) {
        problems.push(`${at}: a directory does not belong in a project directory`);
        continue;
      }
      if (file.endsWith(PICTURE_EXT)) {
        if (!files.includes(file.slice(0, -PICTURE_EXT.length) + RECORD_EXT)) problems.push(`${at}: no announcement ${file.slice(0, -PICTURE_EXT.length)}${RECORD_EXT} next to the picture`);
        continue;
      }
      if (!file.endsWith(RECORD_EXT)) {
        problems.push(`${at}: only announcements and their pictures belong in ${ROOT}/${project}/`);
        continue;
      }
      const path = join3(dir, file);
      let record;
      try {
        record = JSON.parse(readFileSync(path, "utf8"));
      } catch (err) {
        problems.push(`${at}: not JSON: ${err.message}`);
        continue;
      }
      const stem = file.slice(0, -RECORD_EXT.length);
      const pictureFile = `${stem}${PICTURE_EXT}`;
      const picture = files.includes(pictureFile) ? readFileSync(join3(dir, pictureFile)) : null;
      records.push({ at, project, stem, path, record, picture });
    }
  }
  return { records, problems };
}
function readOwnership(root) {
  let text2;
  try {
    text2 = readFileSync(join3(root, FILE), "utf8");
  } catch (err) {
    return { error: err.code === "ENOENT" ? MISSING : `${FILE}: not readable: ${err.code || err.message}` };
  }
  return parse(text2);
}
function ownershipProblems(root, records) {
  const { names: names2, error } = readOwnership(root);
  if (error) return [error];
  const problems = [];
  const unheld = /* @__PURE__ */ new Set();
  for (const r of records) {
    if (!names2.has(r.project)) {
      if (!unheld.has(r.project)) problems.push(recordProblem(names2, r.project, r.record?.repository_id));
      unheld.add(r.project);
      continue;
    }
    const id = r.record?.repository_id;
    if (!Number.isSafeInteger(id)) continue;
    const p = recordProblem(names2, r.project, id);
    if (p) problems.push(`${r.at}: ${p}`);
  }
  return problems;
}
function check(root, { cue, vet: vet2 = vetFiles2 } = {}) {
  const { records, problems } = readTree(root);
  for (const r of records) for (const p of placeProblems(r.project, r.stem, r.record, r.picture)) problems.push(`${r.at}: ${p}`);
  const known = records.filter((r) => KINDS.includes(r.record?.kind));
  if (known.length && vet2(cue, known.map((r) => r.path), VERSION_DEFINITION).length) {
    for (const r of known) {
      const errors = vet2(cue, [r.path], VERSION_DEFINITION);
      if (errors.length) problems.push(`${r.at}: ${VERSION_DEFINITION}:
${errors.map((e) => `    ${e}`).join("\n")}`);
    }
  }
  const projects = [...new Set(records.map((r) => r.project))];
  problems.push(...ownershipProblems(root, records));
  return { problems, records: records.length, projects: projects.length };
}

// scripts/event.mjs
import { readFileSync as readFileSync2, statSync as statSync2 } from "node:fs";
import { resolve } from "node:path";
var REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
var VISIBILITIES = ["public", "private", "internal"];
var EventInputError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "EventInputError";
  }
};
var isPlainObject2 = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function validateRepository(repo, label = "repository", { requireVisibility = false } = {}) {
  if (!isPlainObject2(repo)) throw new EventInputError(`${label}: expected a JSON object`);
  if (typeof repo.id !== "number" || !Number.isSafeInteger(repo.id) || repo.id <= 0) {
    throw new EventInputError(`${label}: id must be a positive safe integer`);
  }
  if (typeof repo.full_name !== "string" || !REPOSITORY.test(repo.full_name)) {
    throw new EventInputError(`${label}: full_name must be owner/name`);
  }
  if (repo.topics === void 0) {
    throw new EventInputError(`${label}: topics is required and must be an array of strings`);
  }
  if (!Array.isArray(repo.topics) || !repo.topics.every((t) => typeof t === "string")) {
    throw new EventInputError(`${label}: topics must be an array of strings`);
  }
  for (const flag of ["is_template", "archived", "fork"]) {
    if (typeof repo[flag] !== "boolean") {
      throw new EventInputError(`${label}: ${flag} must be a boolean`);
    }
  }
  for (const field of ["description", "homepage", "default_branch"]) {
    if (repo[field] !== void 0 && repo[field] !== null && typeof repo[field] !== "string") {
      throw new EventInputError(`${label}: ${field} must be a string or null`);
    }
  }
  if (repo.private !== void 0 && typeof repo.private !== "boolean") {
    throw new EventInputError(`${label}: private must be a boolean`);
  }
  if (repo.visibility === void 0) {
    if (requireVisibility) {
      throw new EventInputError(`${label}: visibility is required and must be one of ${VISIBILITIES.join(", ")}`);
    }
  } else if (typeof repo.visibility !== "string" || !VISIBILITIES.includes(repo.visibility)) {
    throw new EventInputError(`${label}: visibility must be one of ${VISIBILITIES.join(", ")}`);
  }
  if (repo.license !== void 0 && repo.license !== null) {
    if (!isPlainObject2(repo.license)) throw new EventInputError(`${label}: license must be an object or null`);
    if (repo.license.spdx_id !== void 0 && repo.license.spdx_id !== null && typeof repo.license.spdx_id !== "string") {
      throw new EventInputError(`${label}: license.spdx_id must be a string or null`);
    }
  }
  if (repo.parent !== void 0 && repo.parent !== null) {
    if (!isPlainObject2(repo.parent)) throw new EventInputError(`${label}: parent must be an object or null`);
    if (repo.parent.full_name !== void 0 && repo.parent.full_name !== null && typeof repo.parent.full_name !== "string") {
      throw new EventInputError(`${label}: parent.full_name must be a string or null`);
    }
  }
  return repo;
}
function repositoryFromEvent(payload, label = "event-file", opts = {}) {
  if (!isPlainObject2(payload)) throw new EventInputError(`${label}: expected a JSON object`);
  if (!isPlainObject2(payload.repository)) {
    throw new EventInputError(`${label}: event payload has no repository object (events such as schedule omit .repository; pass repository-file instead)`);
  }
  return validateRepository(payload.repository, `${label} (.repository)`, opts);
}
function checkRepositoryIdentity(repo, { repository, repositoryId } = {}) {
  const refusals = [];
  if (repository !== void 0 && repository !== null && repository !== "") {
    if (String(repository).toLowerCase() !== repo.full_name.toLowerCase()) {
      refusals.push(`${repo.full_name} does not match repository ${repository}`);
    }
  }
  if (repositoryId !== void 0 && repositoryId !== null && repositoryId !== "") {
    const wantId = Number(repositoryId);
    if (!Number.isSafeInteger(wantId) || wantId <= 0 || wantId !== repo.id) {
      refusals.push(`${repo.full_name} has id ${repo.id}, but the workflow runs in repository ${repositoryId}`);
    }
  }
  return refusals;
}
function readJsonInput(path, label, { cwd, allowStdin = false, stdin }) {
  let raw;
  if (allowStdin && path === "-") {
    try {
      raw = stdin !== void 0 ? String(stdin) : readFileSync2(0, "utf8");
    } catch (err) {
      throw new EventInputError(`${label} -: ${err.message}`);
    }
  } else {
    const resolved = resolve(cwd, path);
    try {
      if (!statSync2(resolved).isFile()) throw new EventInputError(`${label} ${path}: not a file`);
      raw = readFileSync2(resolved, "utf8");
    } catch (err) {
      if (err instanceof EventInputError) throw err;
      throw new EventInputError(`${label} ${path}: ${err.code === "ENOENT" ? "no such file" : err.message}`);
    }
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new EventInputError(`${label} ${path}: not valid JSON`);
  }
  if (!isPlainObject2(parsed)) throw new EventInputError(`${label} ${path}: expected a JSON object`);
  return parsed;
}
function loadRepository({
  eventFile = "",
  repositoryFile = "",
  cwd = process.cwd(),
  allowStdin = false,
  stdin,
  requireVisibility = false
} = {}) {
  const hasEvent = Boolean(eventFile);
  const hasRepo = Boolean(repositoryFile);
  if (hasEvent && hasRepo) throw new EventInputError("event-file and repository-file exclude each other");
  if (!hasEvent && !hasRepo) throw new EventInputError("one of event-file or repository-file is required");
  if (hasEvent) {
    const payload2 = readJsonInput(eventFile, "event-file", { cwd, allowStdin, stdin });
    return repositoryFromEvent(payload2, `event-file ${eventFile}`, { requireVisibility });
  }
  const payload = readJsonInput(repositoryFile, "repository-file", { cwd, allowStdin, stdin });
  return validateRepository(payload, `repository-file ${repositoryFile}`, { requireVisibility });
}

// scripts/link.mjs
import { readFileSync as readFileSync3 } from "node:fs";
import { resolve as resolve2 } from "node:path";

// scripts/github.mjs
var APIError = class extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
};
var TRANSIENT = /* @__PURE__ */ new Set([500, 502, 503, 504]);
var sleep = (ms) => new Promise((resolve5) => setTimeout(resolve5, ms));
var encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");
function client(token, { env = process.env, wait = sleep, opaque = false } = {}) {
  const api = (env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");
  const graphqlURL = env.GITHUB_GRAPHQL_URL || `${api}/graphql`;
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "octomation-changelog-action",
    ...token ? { Authorization: `Bearer ${token}` } : {}
  };
  const send = async (url, init) => {
    const retry = init.method === "GET";
    for (let attempt = 1; ; attempt++) {
      let res;
      try {
        res = await fetch(url, { ...init, signal: AbortSignal.timeout(6e4) });
      } catch (err) {
        if (!retry || attempt >= 3) throw new APIError(`${init.method} ${url}: ${err.message}`, 0);
        await wait(1e3 * attempt);
        continue;
      }
      if (retry && TRANSIENT.has(res.status) && attempt < 3) {
        await wait(1e3 * attempt);
        continue;
      }
      return res;
    }
  };
  const rest = async (method, path, body) => {
    const res = await send(`${api}${path}`, {
      method,
      headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
      body: body ? JSON.stringify(body) : void 0
    });
    if (res.status === 404 && method === "GET") return null;
    const text2 = await res.text();
    if (!res.ok) throw new APIError(opaque ? `${method} ${path}: ${res.status}` : `${method} ${path}: ${res.status} ${text2.slice(0, 500)}`, res.status, text2);
    if (!text2) return null;
    try {
      return JSON.parse(text2);
    } catch {
      throw new APIError(opaque ? `${method} ${path}: ${res.status}, not JSON` : `${method} ${path}: ${res.status}, not JSON: ${text2.slice(0, 200)}`, res.status, text2);
    }
  };
  const graphql = async (query, variables) => {
    const res = await send(graphqlURL, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables })
    });
    const text2 = await res.text();
    let json;
    try {
      json = JSON.parse(text2);
    } catch {
      throw new APIError(opaque ? `graphql: ${res.status}, not JSON` : `graphql: ${res.status} ${text2.slice(0, 500)}`, res.status, text2);
    }
    if (!res.ok || json.errors) {
      const types = (json.errors || []).map((e) => e.type).filter(Boolean).join(", ");
      const err = new APIError(opaque ? `graphql: ${res.status}${types ? ` ${types}` : ""}` : `graphql: ${res.status} ${JSON.stringify(json.errors || json).slice(0, 1e3)}`, res.status, text2);
      err.graphql = json.errors || [];
      throw err;
    }
    return json.data;
  };
  return { rest, graphql };
}

// scripts/gate.mjs
var VARIABLE = "PUB_CHANGELOG";
var FORM = '{"<repository id>": "owner/repo"}';
var ID2 = /^[1-9][0-9]*$/;
var OWNER_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
var isId2 = (key) => ID2.test(key) && Number.isSafeInteger(Number(key));
function registryOf(value) {
  let registry;
  try {
    registry = JSON.parse(value);
  } catch {
    return { error: `${VARIABLE} is not valid JSON` };
  }
  if (!registry || typeof registry !== "object" || Array.isArray(registry)) return { error: `${VARIABLE} is not a JSON object; the gate is ${FORM}` };
  if (!Object.keys(registry).every(isId2)) return { error: `${VARIABLE}: a key is not a repository id; the gate is ${FORM}` };
  if (!Object.values(registry).every((v) => typeof v === "string" && OWNER_REPO.test(v))) {
    return { error: `${VARIABLE}: a value is not an owner/repo string; the gate is ${FORM}` };
  }
  return { registry };
}
function decide(registry, { repositoryId, repository }) {
  const key = String(repositoryId);
  if (!Object.hasOwn(registry, key)) return { admitted: false };
  return { admitted: true, stale: registry[key].toLowerCase() !== String(repository).toLowerCase() };
}
var orgOf = (catalog) => catalog.split("/")[0];
var MERGE = 'if type == "object" and (keys | all(test("^[1-9][0-9]*$"))) and all(.[]; type == "string") then . + {($id): $r} else error("PUB_CHANGELOG is not of the form {\\"<repository id>\\": \\"owner/repo\\"}, the earlier form perhaps; rewrite it first") end';
function registration({ catalog, repository, first = false }) {
  const org = orgOf(catalog);
  const id = `id="$(gh api repos/${repository} -q .id)"`;
  const check3 = `gh variable get ${VARIABLE} --org ${org} | jq -e --arg id "$id" '.[$id] != null'`;
  if (first) {
    return `${id} && cid="$(gh api repos/${catalog} -q .id)" && v="$(jq -cn --arg id "$id" --arg r ${repository} '{($id): $r}')" && gh api -X POST orgs/${org}/actions/variables -f name=${VARIABLE} -f value="$v" -f visibility=selected -F "selected_repository_ids[]=$cid" && ${check3}`;
  }
  return `${id} && v="$(gh variable get ${VARIABLE} --org ${org})" && v="$(printf '%s' "$v" | jq -ce --arg id "$id" --arg r ${repository} '${MERGE}')" && gh api -X PATCH orgs/${org}/actions/variables/${VARIABLE} -f value="$v" && ${check3}`;
}
var sharing = (catalog) => `gh api -X PUT orgs/${orgOf(catalog)}/actions/variables/${VARIABLE}/repositories/$(gh api repos/${catalog} -q .id)`;
async function admitted({ rest, catalog, repository, repositoryId }) {
  let found = null;
  try {
    for (let page = 1; page <= 50 && found === null; page++) {
      const res = await rest("GET", `/repos/${catalog}/actions/organization-variables?per_page=30&page=${page}`);
      if (!res) return { status: "refused", reason: `${catalog}: the organization variables are not readable (404); install the App on it, then run the job again` };
      const vars = res.variables ?? [];
      found = vars.find((v) => v.name === VARIABLE) ?? null;
      if (!vars.length || page * 30 >= (res.total_count ?? 0)) break;
    }
  } catch (err) {
    const status = Number(err?.status ?? 0);
    if (status === 401 || status === 403) {
      return {
        status: "refused",
        reason: `${catalog}: the token cannot read the organization variables shared with it (${status}); grant the App the repository permission Variables: read and mint the token without permission-* inputs, or wait out a rate limit, then run the job again`
      };
    }
    return { status: "refused", reason: `${catalog}: the organization variables could not be read (${status || "no response"}); run the job again` };
  }
  const command = registration({ catalog, repository });
  if (!found) {
    const org = orgOf(catalog);
    return {
      status: "refused",
      reason: `${catalog} has no ${VARIABLE} shared with it, so it admits no repository. If ${org} has ${VARIABLE}, its owner shares it with the changelog repository: ${sharing(catalog)}. If it has none, the owner creates it with the first repository: ${registration({ catalog, repository, first: true })}. Then run the job again.`
    };
  }
  const parsed = registryOf(found.value);
  if (parsed.error) return { status: "refused", reason: `${catalog}: ${parsed.error}; the owner fixes the variable` };
  const d = decide(parsed.registry, { repositoryId, repository });
  if (!d.admitted) {
    return { status: "refused", reason: `${catalog} does not admit ${repository} (repository ${repositoryId}). The owner admits it: ${command}. Then run the job again.` };
  }
  return {
    status: "admitted",
    notice: d.stale ? `${catalog} admits ${repository} by its id, but the value of its key in ${VARIABLE} does not name ${repository}; the owner may bring it up to date: ${command}` : null,
    command: d.stale ? command : null
  };
}

// scripts/neighbors.mjs
var pairOf = (link2) => `${link2.type} ${link2.showcase.toLowerCase()}`;
async function neighborsOf(text2, { catalog, cue, check: check3 = vet }) {
  const raw = String(text2 ?? "").trim();
  if (!raw) return { neighbors: [], dropped: [] };
  let links;
  try {
    links = JSON.parse(raw);
  } catch {
    throw new UsageError("links is not JSON: give the JSON array that the jobs link of cd.hub.yml collect");
  }
  if (!Array.isArray(links)) throw new UsageError("links must be a JSON array of links, one for each channel of the release");
  for (const [i, link2] of links.entries()) {
    if (!link2 || typeof link2 !== "object" || Array.isArray(link2)) throw new UsageError(`links[${i}] is not a JSON object`);
  }
  if (!links.length) return { neighbors: [], dropped: [] };
  const problems = check3(await cue(), JSON.stringify(links), NEIGHBORS_DEFINITION);
  if (problems.length) throw new UsageError(`links does not pass ${NEIGHBORS_DEFINITION} of schema/hugs/:
${problems.join("\n")}`);
  const own = String(catalog).toLowerCase();
  const neighbors = [];
  const dropped = [];
  const seen = /* @__PURE__ */ new Set();
  for (const link2 of links) {
    if (link2.showcase.toLowerCase() === own) {
      dropped.push(link2);
      continue;
    }
    const pair = pairOf(link2);
    if (seen.has(pair)) throw new UsageError(`links holds two links of type ${link2.type} to ${link2.showcase}; one channel of a type goes into one showcase`);
    seen.add(pair);
    neighbors.push(link2);
  }
  return { neighbors, dropped };
}

// scripts/publish.mjs
var ATTEMPTS = 5;
var KINDS2 = ["cli", "app", "action", "service", "library", "research", "catalog", "template", "site"];
var REPOSITORY2 = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
var sleep2 = (ms) => new Promise((resolve5) => setTimeout(resolve5, ms));
var refuse2 = (message) => {
  throw new RefusedError(message);
};
var backoff = (attempt) => 1e3 * 2 ** (attempt - 1) + Math.floor(Math.random() * 500);
var isStale = (err) => (err.graphql || []).some((e) => e.type === "STALE_DATA" || /expected branch to point to/i.test(e.message || ""));
var CREATE_COMMIT = `
mutation ($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) {
    commit { oid url }
  }
}`;
var DIRECTORY = /* @__PURE__ */ Symbol("not a file");
async function fileAt(rest, repository, path, ref) {
  const res = await rest("GET", `/repos/${encodePath(repository)}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`);
  if (!res) return null;
  if (Array.isArray(res) || res.type !== "file") return DIRECTORY;
  let content = res.content;
  let encoding = res.encoding;
  if (encoding !== "base64") {
    const blob = await rest("GET", `/repos/${encodePath(repository)}/git/blobs/${res.sha}`);
    if (!blob) refuse2(`${repository}: blob ${res.sha} of ${path} not found`);
    content = blob.content;
    encoding = blob.encoding;
  }
  return Buffer.from(content, encoding === "utf-8" ? "utf8" : "base64");
}
async function sourceRelease(rest, { repository, tag, sha }) {
  const ref = await rest("GET", `/repos/${encodePath(repository)}/git/ref/tags/${encodePath(tag)}`);
  if (!ref) refuse2(`${repository}: no tag ${tag}`);
  if (ref.object.type !== "tag") refuse2(`${repository} ${tag}: a lightweight tag; release tags must be annotated and signed`);
  const obj = await rest("GET", `/repos/${encodePath(repository)}/git/tags/${ref.object.sha}`);
  if (!obj) refuse2(`${repository} ${tag}: the tag object ${ref.object.sha} not found`);
  if (obj.tag !== tag) refuse2(`${repository} ${tag}: the ref points at the tag object of ${obj.tag}`);
  if (obj.object?.type !== "commit") refuse2(`${repository} ${tag}: the tag must point at a commit`);
  if (!obj.verification?.verified) refuse2(`${repository} ${tag}: the tag signature is not verified (${obj.verification?.reason || "unsigned"}); release tags must be signed`);
  const commit = obj.object.sha;
  if (sha && sha !== commit) refuse2(`${repository} ${tag} points at ${commit}, but the workflow runs on ${sha}`);
  const release = await rest("GET", `/repos/${encodePath(repository)}/releases/tags/${encodePath(tag)}`);
  if (!release) refuse2(`${repository}: no published release ${tag}; run the changelog job after the release is published`);
  if (release.draft) refuse2(`${repository} ${tag}: the release is a draft; publish it first`);
  if (release.prerelease) return { skip: `${repository} ${tag} is a prerelease on GitHub: only stable releases are announced` };
  if (!release.published_at) refuse2(`${repository} ${tag}: the release has no publication time`);
  return { sha: commit, publishedAt: toSecond(release.published_at) };
}
async function headOf(rest, catalog) {
  const ref = await rest("GET", `/repos/${catalog}/git/ref/heads/main`);
  if (!ref) refuse2(`${catalog}: no main branch, or the token can't read it`);
  return ref.object.sha;
}
var SHOWCASE_FILE = "hugs.json";
var TYPES = ["install", "brew", "vanity", "skills", "changelog"];
async function showcaseProblem(rest, catalog, head) {
  let bytes;
  try {
    bytes = await fileAt(rest, catalog, SHOWCASE_FILE, head);
  } catch (err) {
    return `${catalog}: ${SHOWCASE_FILE} could not be read (${Number(err?.status) || "no response"}); run the job again`;
  }
  if (bytes === null) return `${catalog} has no ${SHOWCASE_FILE}: it is not a showcase of the Hugs contract; its owner adds ${SHOWCASE_FILE} of type ${TYPE} first`;
  if (bytes === DIRECTORY) return `${catalog}: ${SHOWCASE_FILE} is not a file; the owner has to look at it`;
  let config;
  try {
    config = JSON.parse(bytes.toString("utf8"));
  } catch {
    return `${catalog}: ${SHOWCASE_FILE} is not JSON; the owner has to look at it`;
  }
  if (config?.type !== TYPE) {
    const type = TYPES.includes(config?.type) ? `of type ${config.type}` : "of no known type";
    return `${catalog} is a showcase ${type}, not ${TYPE}; set catalog-repository to a changelog repository`;
  }
  if (!Number.isSafeInteger(config.schema) || config.schema < CONTRACT) {
    if (!Number.isSafeInteger(config.schema)) return `${catalog}: the schema of ${SHOWCASE_FILE} is not a contract number; the owner has to look at it`;
    return `${catalog} accepts contract ${config.schema}, older than contract ${CONTRACT} this action writes; the changelog repository moves to a version of Hugs that reads contract ${CONTRACT} first`;
  }
  return null;
}
async function projectFiles(rest, catalog, head, project) {
  const commit = await rest("GET", `/repos/${catalog}/git/commits/${head}`);
  if (!commit) refuse2(`${catalog}: commit ${head} not found`);
  const tree = await rest("GET", `/repos/${catalog}/git/trees/${commit.tree.sha}`);
  const root = (tree?.tree ?? []).find((e) => e.path === ROOT);
  if (!root) return [];
  if (root.type !== "tree") refuse2(`${catalog}: ${ROOT} is not a directory; the owner has to look at it`);
  const projects = await rest("GET", `/repos/${catalog}/git/trees/${root.sha}`);
  if (projects?.truncated) refuse2(`${catalog}: ${ROOT}/ is too large to list; the owner has to look at it`);
  const dir = (projects?.tree ?? []).find((e) => e.path === project);
  if (!dir) return [];
  if (dir.type !== "tree") refuse2(`${catalog}: ${ROOT}/${project} is not a directory; the owner has to look at it`);
  const files = await rest("GET", `/repos/${catalog}/git/trees/${dir.sha}`);
  if (files?.truncated) refuse2(`${catalog}: ${ROOT}/${project}/ is too large to list; the owner has to look at it`);
  return (files?.tree ?? []).filter((e) => e.type === "blob").map((e) => e.path).sort();
}
async function readRecord(rest, catalog, project, file, head) {
  const bytes = await fileAt(rest, catalog, `${ROOT}/${project}/${file}`, head);
  if (!bytes || bytes === DIRECTORY) return { bytes: null, record: null };
  try {
    return { bytes, record: JSON.parse(bytes.toString("utf8")) };
  } catch {
    return { bytes, record: null };
  }
}
async function readOwnership2(rest, catalog, head) {
  let bytes;
  try {
    bytes = await fileAt(rest, catalog, FILE, head);
  } catch (err) {
    refuse2(`${catalog}: ${FILE} could not be read (${Number(err?.status) || "no response"}); run the job again`);
  }
  if (bytes === null) refuse2(`${catalog}: ${MISSING}`);
  if (bytes === DIRECTORY) refuse2(`${catalog}: ${FILE} is not a file; the owner has to look at it`);
  const { names: names2, error } = parse(bytes.toString("utf8"));
  if (error) refuse2(`${catalog}: ${error}`);
  return names2;
}
async function otherHolder(rest, catalog, head, files, project, id) {
  for (const file of files.filter((f) => f.endsWith(RECORD_EXT))) {
    let record;
    try {
      ;
      ({ record } = await readRecord(rest, catalog, project, file, head));
    } catch (err) {
      refuse2(`${catalog}: the announcements of ${project} could not be read (${Number(err?.status) || "no response"}); run the job again`);
    }
    if (!Number.isSafeInteger(record?.repository_id)) {
      refuse2(`${catalog}: ${ROOT}/${project}/${file} is not a readable announcement, and ${project} has no line in ${FILE}; the showcase is broken, and the owner fixes it first`);
    }
    if (record.repository_id !== id) {
      refuse2(`${catalog}: ${ROOT}/${project}/ holds announcements of another repository, but ${project} has no line in ${FILE}; the showcase is broken, and the owner fixes it first`);
    }
  }
}
function cardFrom(repo, caller, warn) {
  const card = describe(repo.description);
  for (const { field, code } of card.diagnostics) {
    if (field === "project.emoji") warn(`${caller}: the description on GitHub does not start with an emoji the schema takes; the card goes without one`);
    if (code === "not-a-line") warn(`${caller}: the description on GitHub holds a control character; the card goes without its text`);
  }
  const site = homepage(repo.homepage);
  const url = plainURL(site.url) ? site.url : null;
  if (site.diagnostics.length || site.url && !url) {
    warn(`${caller}: the website ${JSON.stringify(repo.homepage)} is not a plain https URL with a host; the card goes without one`);
  }
  return { emoji: card.emoji, about: card.about, url };
}
var WHY_KIND = {
  "multiple-values": (d) => `the topics declare more than one kind (${d}): keep one topic kind--<kind>`,
  "empty-value": () => "the topic kind-- names no kind",
  "invalid-value": (d) => `the topic kind--${d} is not lowercase words joined by single hyphens`,
  "template-without-flag": () => "the topic kind--template needs the Template flag of the repository, which alone says it",
  "kind-against-template-flag": (d) => `the repository is a template, and the topic kind--${d} says otherwise: a template needs no kind topic`
};
function kindFrom(repo, caller, input2, warn) {
  if (input2) return input2;
  const { kind, problem } = repositoryKind(repo.topics, Boolean(repo.is_template));
  if (problem?.class === "form-error") {
    warn(`${caller}: project.kind: form error ${problem.code}${problem.detail === void 0 ? "" : ` (${problem.detail})`}: ${WHY_KIND[problem.code](problem.detail)}; the announcement goes without a kind`);
    return null;
  }
  return kind ?? kindOf(caller.split("/")[1]);
}
async function build(opts, deps = {}) {
  const warn = deps.warn || console.log;
  const src = deps.sourceClient || client(opts.githubToken);
  const { callerRepository: caller, sourceTag: tag } = opts;
  const at = `${caller} ${tag}`;
  const repo = await src.rest("GET", `/repos/${encodePath(caller)}`);
  if (!repo) refuse2(`${caller}: the repository is not readable with the github-token`);
  if (opts.repositoryId && Number(opts.repositoryId) !== repo.id) {
    refuse2(`${caller} has id ${repo.id}, but the workflow runs in repository ${opts.repositoryId}`);
  }
  const released = await sourceRelease(src.rest, { repository: caller, tag, sha: opts.sourceSha });
  if (released.skip) return released;
  const notePath = opts.note.replaceAll("{tag}", tag);
  const note2 = await fileAt(src.rest, caller, notePath, released.sha);
  if (note2 === null) refuse2(`${at}: no release note ${notePath}; set the note input to where the project keeps it`);
  if (note2 === DIRECTORY) refuse2(`${at}: ${notePath} is not a file`);
  const { slogan, description } = readNote(note2.toString("utf8"), { tag, at: `${at} ${notePath}` });
  let thumb = null;
  if (opts.thumb) {
    const bytes = await fileAt(src.rest, caller, opts.thumb, released.sha);
    if (bytes === null) warn(`${at}: no ${opts.thumb}; the announcement goes without a picture`);
    else if (bytes === DIRECTORY) warn(`${at}: ${opts.thumb} is not a file; the announcement goes without a picture`);
    else {
      const problems = checkPicture(bytes);
      if (problems.length) warn(`${at}: ${opts.thumb}: ${problems.join("; ")}; the announcement goes without a picture`);
      else thumb = bytes;
    }
  }
  const { emoji, about, url } = cardFrom(repo, caller, warn);
  const notesUrl = opts.notesUrl ? opts.notesUrl.replaceAll("{tag}", tag) : null;
  if (notesUrl && !plainURL(notesUrl)) throw new UsageError(`notes-url ${notesUrl} is not a plain https URL with a host`);
  const record = releaseRecord({
    project: opts.project,
    emoji,
    about,
    kind: kindFrom(repo, caller, opts.kind, warn),
    url,
    repository: repo.full_name || caller,
    repositoryId: repo.id,
    tag,
    sha: released.sha,
    publishedAt: released.publishedAt,
    slogan,
    description,
    notesUrl,
    thumb: Boolean(thumb),
    writtenBy: opts.writtenBy,
    neighbors: opts.neighbors
  });
  return { record, bytes: Buffer.from(canonical(record)), thumb };
}
async function publish(opts, deps = {}) {
  const log = deps.log || console.log;
  const notice = deps.notice || ((m) => log(annotation("notice", m)));
  const warn = deps.warn || ((m, o = {}) => log(annotation("warning", m, o.title || TITLE)));
  const wait = deps.wait || sleep2;
  const { catalog, callerRepository: caller, sourceTag: tag } = opts;
  if (!REPOSITORY2.test(caller || "")) throw new UsageError(`the caller repository ${caller} is not owner/name`);
  if (!REPOSITORY2.test(catalog || "")) throw new UsageError(`catalog-repository ${catalog} is not owner/name`);
  const project = opts.project || caller.split("/")[1].toLowerCase();
  if (!NAME.test(project)) throw new UsageError(`project ${project} is not kebab-case; set the project input`);
  const base = { project, path: "", commit: "" };
  const done = (decision, fields) => {
    log(`decision: ${decision}${opts.dryRun ? " (dry run, nothing written)" : ""}`);
    return { ...base, decision, changed: false, ...fields };
  };
  if (PRERELEASE.test(tag || "")) {
    notice(`${tag} is a prerelease: only stable releases are announced`);
    return done("skip");
  }
  if (!STABLE.test(tag || "")) throw new UsageError(`tag ${tag}: release tags look like vX.Y.Z`);
  if (opts.kind && !KINDS2.includes(opts.kind)) throw new UsageError(`kind ${opts.kind} is not one of ${KINDS2.join(", ")}`);
  let cueBin = deps.cue;
  const cueOf = async () => cueBin ??= await ensureCue();
  const { neighbors, dropped } = await neighborsOf(opts.links, { catalog, cue: cueOf, check: deps.vet || vet });
  for (const d of dropped) notice(`links: the link of type ${d.type} to ${d.showcase} is the changelog repository itself; the announcement goes without it`);
  const cat = deps.catalogClient || client(opts.token, { opaque: true });
  const src = deps.sourceClient || client(opts.githubToken);
  const built = await build({ ...opts, project, neighbors }, { ...deps, sourceClient: src, warn });
  if (built.skip) {
    notice(built.skip);
    return done("skip");
  }
  const { record, bytes, thumb } = built;
  const { stem } = placeOf(record);
  const placed = placeProblems(project, stem, record, thumb);
  if (placed.length) refuse2(`the announcement does not pass the check of a changelog repository: ${placed.join("; ")}`);
  const problems = (deps.vet || vet)(await cueOf(), bytes.toString("utf8"), VERSION_DEFINITION);
  if (problems.length) refuse2(`the announcement does not pass ${VERSION_DEFINITION} of schema/hugs/:
${problems.join("\n")}`);
  const path = recordPath(project, stem);
  const picture = picturePath(project, stem);
  log(`${caller} ${tag} \u2192 ${catalog} ${path}:
${bytes.toString("utf8").trimEnd()}`);
  if (thumb) log(`${picture}: ${thumb.length} bytes`);
  let relabeled = false;
  let claimed = false;
  for (let attempt = 1; ; attempt++) {
    const head = await headOf(cat.rest, catalog);
    const showcase = await showcaseProblem(cat.rest, catalog, head);
    if (showcase) refuse2(showcase);
    const gate = await admitted({ rest: cat.rest, catalog, repository: caller, repositoryId: record.repository_id });
    if (gate.status !== "admitted") refuse2(gate.reason);
    log(`${catalog} admits ${caller}`);
    if (gate.notice && attempt === 1) warn(gate.notice, { title: VARIABLE, command: gate.command });
    const names2 = await readOwnership2(cat.rest, catalog, head);
    const files = await projectFiles(cat.rest, catalog, head, project);
    const line2 = names2.get(project);
    let ownership = null;
    if (line2 && line2.id !== record.repository_id) refuse2(`${catalog}: ${heldBy(project, line2)}`);
    if (!line2) {
      await otherHolder(cat.rest, catalog, head, files, project, record.repository_id);
      names2.set(project, { id: record.repository_id, label: record.repository });
      ownership = { text: serialize(names2), body: `Claims ${project} for ${record.repository} in ${FILE}.` };
    } else if (line2.label !== record.repository) {
      names2.set(project, { id: record.repository_id, label: record.repository });
      ownership = { text: serialize(names2), body: `Rewrites the label of ${project} in ${FILE} to ${record.repository}.` };
    }
    const same = files.filter((f) => matchesKey(f, tag));
    if (same.length > 1) refuse2(`${catalog} holds ${same.length} announcements of ${project} ${tag}; the owner has to look at it`);
    if (same.length === 1) {
      const held = `${ROOT}/${project}/${same[0]}`;
      const { bytes: current, record: was } = await readRecord(cat.rest, catalog, project, same[0], head);
      if (!was || !Number.isSafeInteger(was.repository_id) || typeof was.sha !== "string") {
        refuse2(`${catalog}: ${held} is not a readable announcement; the owner has to look at it`);
      }
      if (was.repository_id !== record.repository_id || was.sha !== record.sha) {
        refuse2(`${catalog} already announces ${project} ${tag} in ${held}, from another release; the announcement is frozen, the owner edits it by hand`);
      }
      if (!current.equals(bytes)) warn(`${held} differs from this run's announcement; it stays as it is`);
      notice(`${catalog} already announces ${project} ${tag}`);
      if (!ownership) return done("unchanged", { path: held, commit: head });
      if (!line2) {
        if (!claimed) notice(`${catalog}: ${project} has no line in ${FILE}; this run claims it for ${record.repository} in a commit of its own`);
        claimed = true;
      } else {
        if (!relabeled) notice(`${FILE} of ${catalog} names ${line2.label} for ${project}; this run rewrites the line to ${record.repository} in a commit of its own`);
        relabeled = true;
      }
      if (opts.dryRun) return done("unchanged", { path: held });
    } else {
      if (!line2 && !claimed) notice(`${catalog}: ${project} has no line in ${FILE}; this publication claims it for ${record.repository}`);
      if (!line2) claimed = true;
      else if (ownership && !relabeled) notice(`${FILE} of ${catalog} names ${line2.label} for ${project}; the line is rewritten to ${record.repository} in the same commit`);
      if (line2 && ownership) relabeled = true;
      if (opts.dryRun) return done("publish", { path });
    }
    const ownershipOnly = same.length === 1;
    const additions2 = ownershipOnly ? [] : [{ path, contents: bytes.toString("base64") }];
    if (thumb && !ownershipOnly) additions2.push({ path: picture, contents: thumb.toString("base64") });
    if (ownership) additions2.push({ path: FILE, contents: Buffer.from(ownership.text).toString("base64") });
    const message = ownershipOnly ? !line2 ? { headline: `chore(changelog): claim ${project} in ${FILE}`, body: [`${ownership.body} ${ROOT}/${project}/ holds its announcements, and the name had no line.`, "", `Written-by: ${opts.writtenBy}`].join("\n") } : { headline: `chore(changelog): relabel ${project} in ${FILE}`, body: [`${ownership.body} ${ROOT}/${project}/ already announces ${tag}.`, "", `Written-by: ${opts.writtenBy}`].join("\n") } : {
      headline: `chore(changelog): announce ${project} ${tag}`,
      body: [record.slogan, "", ...ownership ? [ownership.body, ""] : [], `Source: ${record.repository}@${record.sha}`, `Written-by: ${opts.writtenBy}`].join("\n")
    };
    let created;
    try {
      const data = await cat.graphql(CREATE_COMMIT, {
        input: {
          branch: { repositoryNameWithOwner: catalog, branchName: "main" },
          message,
          expectedHeadOid: head,
          fileChanges: { additions: additions2 }
        }
      });
      created = data.createCommitOnBranch.commit;
    } catch (err) {
      if (!isStale(err)) {
        if (!err.graphql?.some((e) => e.type === "FORBIDDEN")) throw err;
        const current = await headOf(cat.rest, catalog).catch(() => null);
        if (!current || current === head) throw err;
      }
      if (attempt >= ATTEMPTS) refuse2(`main of ${catalog} kept moving; ${ATTEMPTS} attempts failed, run it again`);
      log(`main moved while publishing (attempt ${attempt}); retrying`);
      await wait(backoff(attempt));
      continue;
    }
    if (ownershipOnly) {
      log(`${!line2 ? "claimed" : "relabeled"} ${project} in ${FILE} in ${created.oid}`);
      return done("unchanged", { changed: true, path: `${ROOT}/${project}/${same[0]}`, commit: created.oid });
    }
    log(`published ${path} in ${created.oid}`);
    return done("publish", { changed: true, path, commit: created.oid });
  }
}

// scripts/link.mjs
var LINK_SPACE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/u;
var linkSlogan = (s) => typeof s === "string" && s !== "." && [...s].length <= MAX_SLOGAN && /^\S/.test(s) && /\S$/.test(s) && !/\s{2}/.test(s) && !/[\p{Cc}\u2028\u2029]/u.test(s) && !/[^.]\.$/.test(s) && !LINK_SPACE.test(s);
function readText(path) {
  try {
    return readFileSync3(path, "utf8");
  } catch (err) {
    if (err.code === "ENOENT" || err.code === "EISDIR") return null;
    throw err;
  }
}
async function link(opts, deps = {}) {
  const log = deps.log || console.log;
  const warn = deps.warn || ((m) => log(annotation("warning", m, TITLE)));
  const { callerRepository: caller, catalog, tag } = opts;
  if (!REPOSITORY2.test(caller || "")) throw new UsageError(`the caller repository ${caller} is not owner/name`);
  if (!REPOSITORY2.test(catalog || "")) throw new UsageError(`catalog-repository ${catalog} is not owner/name; link names the changelog repository the channel publishes into`);
  if (!tag) throw new UsageError("link needs the tag");
  const project = opts.project || caller.split("/")[1].toLowerCase();
  if (!NAME.test(project)) throw new UsageError(`project ${project} is not kebab-case; set the project input`);
  const none = (reason) => ({ link: null, reason });
  if (!STABLE.test(tag)) return none(`${tag} is not a stable release tag, vX.Y.Z`);
  const notes = opts.notesUrl ? opts.notesUrl.replaceAll("{tag}", tag) : null;
  if (notes !== null && !plainURL(notes)) throw new UsageError(`notes-url ${notes} is not a plain https URL with a host`);
  const src = deps.sourceClient || client(opts.githubToken);
  const repo = await src.rest("GET", `/repos/${encodePath(caller)}`);
  if (!repo) throw new RefusedError(`${caller}: the repository is not readable with the github-token`);
  if (repo.private !== false || repo.visibility && repo.visibility !== "public") return none(`${caller} is not public`);
  const release = await src.rest("GET", `/repos/${encodePath(caller)}/releases/tags/${encodePath(tag)}`);
  if (!release) return none(`${caller} has no published release ${tag}`);
  if (release.draft) return none(`${caller} ${tag}: the release is a draft`);
  if (release.prerelease) return none(`${caller} ${tag} is a prerelease on GitHub`);
  const notePath = opts.note.replaceAll("{tag}", tag);
  const text2 = readText(resolve2(opts.workspace || ".", notePath));
  if (text2 === null) return none(`${notePath}: no release note for ${tag}`);
  let { slogan } = readNote(text2, { tag, at: notePath });
  if (!linkSlogan(slogan)) {
    warn(`${notePath}: the slogan "${slogan}" is not one line a neighbour takes (#ChangelogLinkSlogan); the link goes without it`);
    slogan = null;
  }
  return { link: { type: TYPE, showcase: catalog, name: project, tag, notes, slogan } };
}

// scripts/prepare.mjs
import { readFileSync as readFileSync4, writeFileSync as writeFileSync3 } from "node:fs";
import { tmpdir as tmpdir3 } from "node:os";
import { join as join4, resolve as resolve3 } from "node:path";
var refuse3 = (message) => {
  throw new RefusedError(message);
};
function readFile(path) {
  try {
    return readFileSync4(path);
  } catch (err) {
    if (err.code === "ENOENT" || err.code === "EISDIR") return null;
    throw err;
  }
}
async function prepare(opts, deps = {}) {
  const log = deps.log || console.log;
  const warn = deps.warn || ((m) => log(annotation("warning", m, TITLE)));
  const { sourceTag: tag } = opts;
  if (opts.catalog) throw new UsageError("check does not take catalog-repository; check makes no network calls and reads no changelog repository");
  if (opts.callerRepository && !REPOSITORY2.test(opts.callerRepository)) {
    throw new UsageError(`the caller repository ${opts.callerRepository} is not owner/name`);
  }
  if (!STABLE.test(tag || "")) throw new UsageError(`tag ${tag}: check takes a stable release tag, vX.Y.Z`);
  if (opts.kind && !KINDS2.includes(opts.kind)) throw new UsageError(`kind ${opts.kind} is not one of ${KINDS2.join(", ")}`);
  const notesUrl = opts.notesUrl ? opts.notesUrl.replaceAll("{tag}", tag) : null;
  if (notesUrl && !plainURL(notesUrl)) throw new UsageError(`notes-url ${notesUrl} is not a plain https URL with a host`);
  const workspace = opts.workspace || ".";
  let repo;
  try {
    if (opts.repo !== void 0) {
      if (opts.eventFile || opts.repositoryFile) {
        throw new UsageError("repo cannot be combined with event-file or repository-file");
      }
      repo = validateRepository(opts.repo, "repository");
    } else {
      repo = loadRepository({
        eventFile: opts.eventFile,
        repositoryFile: opts.repositoryFile,
        cwd: workspace,
        allowStdin: opts.allowStdin === true,
        stdin: opts.stdin
      });
    }
  } catch (err) {
    if (err instanceof EventInputError) throw new UsageError(err.message);
    throw err;
  }
  const identityRefusals = checkRepositoryIdentity(repo, {
    repository: opts.callerRepository,
    repositoryId: opts.repositoryId
  });
  if (identityRefusals.length) refuse3(identityRefusals.join("; "));
  const caller = repo.full_name;
  const project = opts.project || caller.split("/")[1].toLowerCase();
  if (!NAME.test(project)) throw new UsageError(`project ${project} is not kebab-case; set the project input`);
  const notePath = (opts.note || "docs/content/changelog/{tag}.md").replaceAll("{tag}", tag);
  const text2 = readFile(resolve3(workspace, notePath));
  if (text2 === null) refuse3(`${notePath}: no release note for ${tag}`);
  const note2 = readNote(text2.toString("utf8"), { tag, at: notePath });
  let thumb = null;
  if (opts.thumb) {
    thumb = readFile(resolve3(workspace, opts.thumb));
    if (thumb === null) refuse3(`${opts.thumb}: no picture; set the thumb input to where the project keeps it, or to empty for none`);
    const problems = checkPicture(thumb);
    if (problems.length) refuse3(`${opts.thumb}: ${problems.join("; ")}`);
  }
  const { emoji, about, url } = cardFrom(repo, caller, warn);
  const sha = /^[0-9a-f]{40}$/.test(opts.sourceSha || "") ? opts.sourceSha : "0".repeat(40);
  const record = releaseRecord({
    project,
    emoji,
    about,
    kind: kindFrom(repo, caller, opts.kind, warn),
    url,
    repository: caller,
    repositoryId: repo.id,
    tag,
    sha,
    publishedAt: toSecond(deps.now ? deps.now() : /* @__PURE__ */ new Date()),
    slogan: note2.slogan,
    description: note2.description,
    notesUrl,
    thumb: Boolean(thumb),
    writtenBy: opts.writtenBy,
    neighbors: []
  });
  const bytes = canonical(record);
  const { stem } = placeOf(record);
  const placed = placeProblems(project, stem, record, thumb);
  if (placed.length) refuse3(`the record of ${tag} would not pass the check of a changelog repository: ${placed.join("; ")}`);
  const schemaErrors = validateChangelogVersion(record);
  if (schemaErrors.length) refuse3(`the record of ${tag} would not pass ${VERSION_DEFINITION} of schema/hugs/:
${schemaErrors.join("\n")}`);
  if (deps.cue || deps.vet) {
    const errors = (deps.vet || vet)(deps.cue, bytes, VERSION_DEFINITION);
    if (errors.length) refuse3(`the record of ${tag} would not pass ${VERSION_DEFINITION} of schema/hugs/:
${errors.join("\n")}`);
  }
  log(`${caller} ${tag}: the record its release would get passes:
${bytes.trimEnd()}`);
  const bodyFile = opts.bodyFile || join4(tmpdir3(), `changelog-action-${project}-${tag}.md`);
  writeFileSync3(bodyFile, note2.body);
  return { title: note2.title, body: note2.body, bodyFile, path: recordPath(project, stem), project, record };
}

// scripts/action.mjs
var VERSION = JSON.parse(readFileSync5(new URL("../package.json", import.meta.url), "utf8")).version;
var input = (name, env) => (env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] || "").trim();
var escape = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var OUTPUTS = ["decision", "changed", "commit", "path", "project", "title", "body-file", "link"];
var COMMANDS = ["publish", "check", "link", "vet"];
var FOREIGN = {
  check: ["catalog-repository", "token", "dry-run", "links", "link-file"],
  publish: ["event-file", "repository-file", "link-file"],
  link: ["event-file", "repository-file", "dry-run", "links", "token"]
};
var tagOf = (env) => input("tag", env) || input("source-tag", env);
function writeOutputs(out, env) {
  if (!env.GITHUB_OUTPUT) return;
  appendFileSync(env.GITHUB_OUTPUT, OUTPUTS.filter((k) => out[k] !== void 0).map((k) => `${k}=${String(out[k]).replace(/[\r\n]/g, " ")}
`).join(""));
}
var cell = (s) => String(s ?? "").replace(/[|\r\n<>`]/g, " ");
function summarize(env, notes, table = "") {
  const block = notes.take();
  if (env.GITHUB_STEP_SUMMARY && (block || table)) appendFileSync(env.GITHUB_STEP_SUMMARY, `${block}${table}`);
}
function writeSummary(out, env, { tag, dryRun }, notes) {
  const rows = ["| Project | Release | Decision | Record |", "|:--|:--|:--|:--|", `| ${cell(out.project)} | ${cell(tag)} | ${cell(out.decision)}${dryRun ? " (dry run)" : ""} | ${cell(out.path) || "\u2014"} |`];
  summarize(env, notes, `### Changelog

${rows.join("\n")}
`);
}
var boolean = (name, env) => {
  const v = input(name, env) || "false";
  if (!["true", "false"].includes(v)) throw new UsageError(`${name} must be true or false, not ${v}`);
  return v === "true";
};
async function check2(env, deps, writtenBy, notes) {
  const tag = tagOf(env);
  if (!tag) throw new UsageError("the action needs the input: tag");
  const out = await prepare(
    {
      workspace: env.GITHUB_WORKSPACE || ".",
      sourceTag: tag,
      sourceSha: env.GITHUB_REF === `refs/tags/${tag}` ? env.GITHUB_SHA : "",
      eventFile: input("event-file", env),
      repositoryFile: input("repository-file", env),
      callerRepository: env.GITHUB_REPOSITORY,
      repositoryId: env.GITHUB_REPOSITORY_ID,
      project: input("project", env),
      note: input("note", env) || "docs/content/changelog/{tag}.md",
      thumb: input("thumb", env),
      kind: input("kind", env),
      notesUrl: input("notes-url", env),
      writtenBy,
      bodyFile: join5(env.RUNNER_TEMP || tmpdir4(), `changelog-action-${tag}.md`)
    },
    deps
  );
  writeOutputs({ decision: "pass", changed: false, project: out.project, title: out.title, "body-file": out.bodyFile }, env);
  summarize(env, notes, `### Changelog

| Project | Release | Check |
|:--|:--|:--|
| ${cell(out.project)} | ${cell(tag)} | passes |
`);
  return 0;
}
async function linkStep(env, deps, notes) {
  const workspace = env.GITHUB_WORKSPACE || ".";
  const file = input("link-file", env);
  const path = file ? resolve4(workspace, file) : "";
  if (path) rmSync3(path, { force: true });
  const tag = tagOf(env);
  if (!tag) throw new UsageError("the action needs the input: tag");
  const out = await link(
    {
      workspace,
      tag,
      callerRepository: env.GITHUB_REPOSITORY,
      catalog: input("catalog-repository", env),
      project: input("project", env),
      note: input("note", env) || "docs/content/changelog/{tag}.md",
      notesUrl: input("notes-url", env),
      githubToken: input("github-token", env)
    },
    deps
  );
  const json = out.link ? JSON.stringify(out.link) : "";
  if (path && json) {
    mkdirSync2(dirname2(path), { recursive: true });
    writeFileSync4(path, `${json}
`);
  }
  writeOutputs({ decision: json ? "link" : "none", changed: false, link: json }, env);
  const log = deps.log || console.log;
  log(json ? `changelog link: ${json}` : `changelog link: none, ${out.reason}`);
  const shown = out.link ? `${out.link.showcase} ${out.link.name}` : `none: ${out.reason}`;
  summarize(env, notes, `### Changelog

| Release | Link |
|:--|:--|
| ${cell(tag)} | ${cell(shown)} |
`);
  return 0;
}
async function main(env = process.env, deps = {}) {
  const writtenBy = `${env.GITHUB_ACTION_REPOSITORY || "octomation/changelog-action"}@v${VERSION}`;
  const command = input("command", env) || "publish";
  const notes = collector({ title: TITLE, log: deps.log || console.log, warn: deps.warn });
  deps = { ...deps, warn: notes.warn };
  try {
    if (!COMMANDS.includes(command)) throw new UsageError(`command must be ${COMMANDS.join(" or ")}, not ${command}`);
    if (command === "vet") {
      const root = resolve4(env.GITHUB_WORKSPACE || ".", input("path", env) || ".");
      const result = check(root, { cue: deps.cue || await ensureCue({ env }) });
      if (result.problems.length) throw new RefusedError(result.problems.join("\n"));
      writeOutputs({ decision: "pass", changed: false }, env);
      console.log(`changelog: ${result.records} records, ${result.projects} projects`);
      return 0;
    }
    const foreign = (FOREIGN[command] || []).filter((n) => input(n, env) && !(n === "dry-run" && input(n, env) === "false"));
    if (foreign.length) throw new UsageError(`${command} does not take the input(s): ${foreign.join(", ")}`);
    if (command === "check") return await check2(env, deps, writtenBy, notes);
    if (command === "link") return await linkStep(env, deps, notes);
    const missing = ["token", "catalog-repository"].filter((n) => !input(n, env));
    if (!tagOf(env)) missing.push("tag");
    if (missing.length) throw new UsageError(`the action needs the input(s): ${missing.join(", ")}`);
    const dryRun = boolean("dry-run", env);
    const tag = tagOf(env);
    const out = await publish(
      {
        token: input("token", env),
        githubToken: input("github-token", env),
        catalog: input("catalog-repository", env),
        project: input("project", env),
        sourceTag: tag,
        // the released commit is the one the workflow runs on only when it
        // runs on the tag; a rerun from main announces the tag as it is
        sourceSha: env.GITHUB_REF === `refs/tags/${tag}` ? env.GITHUB_SHA : "",
        callerRepository: env.GITHUB_REPOSITORY,
        repositoryId: env.GITHUB_REPOSITORY_ID,
        note: input("note", env) || "docs/content/changelog/{tag}.md",
        thumb: input("thumb", env),
        kind: input("kind", env),
        notesUrl: input("notes-url", env),
        links: input("links", env),
        writtenBy,
        dryRun
      },
      deps
    );
    writeOutputs(out, env);
    writeSummary(out, env, { tag, dryRun }, notes);
    return 0;
  } catch (err) {
    console.log(`::error::${escape(err.message)}`);
    summarize(env, notes);
    if (command === "vet" || command === "check" && err instanceof RefusedError) writeOutputs({ decision: "refuse", changed: false }, env);
    return err instanceof UsageError || err instanceof EventInputError ? 2 : 1;
  }
}
function isMain() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath2(import.meta.url));
  } catch {
    return false;
  }
}
if (isMain()) process.exitCode = await main();
export {
  COMMANDS,
  VERSION,
  escape,
  main
};
