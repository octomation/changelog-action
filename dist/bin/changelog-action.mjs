#!/usr/bin/env node

// scripts/cli.mjs
import { readdirSync as readdirSync4, readFileSync as readFileSync5, rmSync as rmSync3, statSync as statSync3 } from "node:fs";
import { tmpdir as tmpdir4 } from "node:os";
import { join as join6, resolve as resolve3 } from "node:path";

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
    const text = `${err.stderr || ""}${err.stdout || ""}`.trim();
    return text ? text.split("\n") : [`cue vet exited with ${err.status}`];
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
function frontMatter(text, at = "the release note") {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const m = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(src);
  if (!m) return { fields: {}, body: src };
  const fields = {};
  for (const line of m[1].split("\n")) {
    const kv = /^([A-Za-z_][\w.-]*):(?:\s+(.*))?$/.exec(line);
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
function readNote(text, { tag, at }) {
  const { fields, body } = frontMatter(text, at);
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
var trim = (text) => text.replace(RE_EDGES, "");
var collapse = (text) => trim(text.replace(RE_WS_RUN, " "));
var isWhiteSpace = (ch) => RE_WS.test(ch) && ch.length === 1;
var codePoints = (text) => [...text];
var length = (text) => codePoints(text).length;
function isLine(text) {
  if (typeof text !== "string" || text === "") return false;
  if (text.includes("  ")) return false;
  for (const ch of text) if (isWhiteSpace(ch) && ch !== " " || RE_CC.test(ch)) return false;
  return !isWhiteSpace(text[0]) && !isWhiteSpace(text[text.length - 1]);
}
var isUrl = (text) => RE_URL.test(text);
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
function firstToken(text) {
  const found = RE_WS.exec(text);
  return found === null ? [text, text.length] : [text.slice(0, found.index), found.index];
}
function describe(description) {
  const text = trim(description ?? "");
  if (text === "") {
    return { emoji: null, about: null, diagnostics: [warning("project.emoji", "no-emoji"), warning("project.about", "no-description")] };
  }
  const diagnostics = [];
  const [token, end] = firstToken(text);
  let emoji = null;
  let rest = text;
  if (isEmoji(token) && end < text.length) {
    emoji = token;
    rest = text.slice(end);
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
  const text = trim(value ?? "");
  if (text === "") return { url: null, diagnostics: [] };
  if (isUrl(text)) return { url: text, diagnostics: [] };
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

// node_modules/@octolab/hugs/record-core/contract.mjs
var CONTRACT = 1;

// scripts/schema.mjs
var SCHEMA_DIR = schemaDirectory(import.meta.url);
var SCHEMA = schemaFiles(SCHEMA_DIR);
var VERSION_DEFINITION = "#ChangelogVersion";
function vetFiles2(cue, files, definition) {
  return vetFiles(cue, definition, SCHEMA, files);
}
function vet(cue, text, definition = VERSION_DEFINITION) {
  const dir = mkdtempSync2(join2(tmpdir2(), "changelog-record-"));
  try {
    const file = join2(dir, "record.json");
    writeFileSync2(file, text);
    return vetFiles2(cue, [file], definition).map((line) => line.replaceAll(dir, ".").replaceAll(SCHEMA_DIR, "schema/hugs"));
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
function parse(text) {
  const names2 = /* @__PURE__ */ new Map();
  if (text === "") return { names: names2 };
  const lines = text.split("\n");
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
  let text;
  try {
    text = readFileSync(join3(root, FILE), "utf8");
  } catch (err) {
    return { error: err.code === "ENOENT" ? MISSING : `${FILE}: not readable: ${err.code || err.message}` };
  }
  return parse(text);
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

// scripts/connect.mjs
import { execFileSync as execFileSync2 } from "node:child_process";
import { existsSync, mkdirSync as mkdirSync2, readdirSync as readdirSync3, readFileSync as readFileSync2, writeFileSync as writeFileSync3 } from "node:fs";
import { dirname as dirname2, join as join4 } from "node:path";
var CHANNEL = "changelog";
var REGION_VERSION = 1;
var WORKFLOW = ".github/workflows/cd.hub.yml";
var DEFAULT_NOTE = "docs/content/changelog/{tag}.md";
var ACTION = "octomation/changelog-action";
var INDENT = "      ";
var SKELETON = `# hub:cd.hub v1 \u2014 the hub actions' skills manage the hub: blocks; edit outside them freely
name: Hubs
on:
  workflow_call:
    inputs:
      tag:
        type: string
        required: true
  workflow_dispatch:
    inputs:
      tag:
        description: The released tag to publish again; empty means the latest stable vX.Y.Z
        type: string
        default: ''
permissions:
  contents: read
jobs:
  tag:
    name: Tag
    runs-on: ubuntu-24.04
    outputs:
      tag: \${{ steps.tag.outputs.tag }}
    steps:
      - id: tag
        env:
          GH_TOKEN: \${{ github.token }}
          TAG: \${{ inputs.tag }}
        run: |
          if [ -z "$TAG" ]; then
            TAG=$(gh api "repos/$GITHUB_REPOSITORY/releases" --paginate \\
              --jq '.[] | select(.draft | not) | select(.prerelease | not) | .tag_name' \\
              | grep -E '^v[0-9]+\\.[0-9]+\\.[0-9]+$' | sort -V | tail -n 1)
          fi
          [ -n "$TAG" ] || { echo "::error::no stable vX.Y.Z release"; exit 1; }
          echo "tag=$TAG" >> "$GITHUB_OUTPUT"
  links:
    name: Links
    needs: tag
    runs-on: ubuntu-24.04
    outputs:
      links: \${{ steps.merge.outputs.links }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: \${{ needs.tag.outputs.tag }}
          persist-credentials: false
      # hub:links begin
      # hub:links end
      - name: Merge the links
        id: merge
        run: |
          shopt -s nullglob
          files=(.hub-links/*.json)
          links='[]'
          if ((\${#files[@]})); then links="$(jq -c -s '.' "\${files[@]}")"; fi
          echo "links=\${links}" >> "\${GITHUB_OUTPUT}"
  # hub:publish begin
  # hub:publish end
`;
var MERGE = [
  "- name: Merge the links",
  "  id: merge",
  "  run: |",
  "    shopt -s nullglob",
  "    files=(.hub-links/*.json)",
  "    links='[]'",
  '    if ((${#files[@]})); then links="$(jq -c -s \'.\' "${files[@]}")"; fi',
  '    echo "links=${links}" >> "${GITHUB_OUTPUT}"'
];
var PREVIOUS_MERGE = [
  "- id: merge",
  "  name: Merge the links",
  "  run: |",
  "    mkdir -p .hub-links",
  `    links=$(jq -cn 'reduce inputs as $l ({}; . + {(input_filename | split("/")[-1] | rtrimstr(".json")): $l})' .hub-links/*.json 2>/dev/null || echo '{}')`,
  '    echo "links=$links" >> "$GITHUB_OUTPUT"'
];
var indentOf = (line) => line.search(/\S/);
var quiet = (line) => !line.trim() || /^\s*#/.test(line);
var JOBS = /^jobs:\s*(#.*)?$/;
var JOB = /^ {2}([A-Za-z0-9_-]+):\s*(#.*)?$/;
function jobs(lines) {
  const start = lines.findIndex((l) => JOBS.test(l));
  if (start < 0) return [];
  const list = [];
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    if (quiet(l)) continue;
    if (indentOf(l) === 0) {
      end = i;
      break;
    }
    const m = JOB.exec(l);
    if (m) {
      if (list.length) list.at(-1).to = i;
      list.push({ name: m[1], from: i, to: lines.length });
    }
  }
  if (list.length) list.at(-1).to = end;
  return list;
}
var jobsLine = (lines) => {
  const i = lines.findIndex((l) => JOBS.test(l));
  return i < 0 ? null : i + 1;
};
function mergeStep(lines) {
  const job = jobs(lines).find((j) => j.name === "links");
  if (!job) {
    const at = jobsLine(lines);
    return { error: at ? `line ${at}: jobs has no job links` : "no jobs: and no job links" };
  }
  for (let i = job.from + 1; i < job.to; i++) {
    if (!/^\s*(- )?(id:\s*merge|name:\s*Merge the links)\s*$/.test(lines[i])) continue;
    let dash = i;
    while (dash > job.from && !/^\s*- /.test(lines[dash])) dash--;
    if (dash === job.from) return { error: `line ${i + 1}: the step that collects the links is not a step` };
    const depth = indentOf(lines[dash]);
    let end = dash + 1;
    while (end < job.to && (quiet(lines[end]) || indentOf(lines[end]) > depth)) end++;
    while (end > dash + 1 && quiet(lines[end - 1])) end--;
    return { from: dash, to: end, depth, text: lines.slice(dash, end).map((l) => l.slice(depth)) };
  }
  return { error: `line ${job.from + 1}: the job links has no step Merge the links (id merge)` };
}
function fixMerge(lines) {
  const step2 = mergeStep(lines);
  if (step2.error) throw new UsageError(`${WORKFLOW}: ${step2.error}; nothing was changed`);
  const same = (a, b) => a.length === b.length && a.every((l, i) => l === b[i]);
  if (same(step2.text, MERGE)) return { changed: false };
  if (!same(step2.text, PREVIOUS_MERGE)) {
    throw new UsageError(`${WORKFLOW}: line ${step2.from + 1}: the step Merge the links is not one connect knows; make it the step of the skeleton, which collects the links into one JSON array. Nothing was changed`);
  }
  const pad = " ".repeat(step2.depth);
  const after = MERGE.map((l) => pad + l);
  const before2 = lines.splice(step2.from, step2.to - step2.from, ...after);
  return { changed: true, before: before2, after };
}
var MERGED = "the step Merge the links of the job links replaced: it collects the links into one JSON array, which publish takes";
var RESERVED = ["tag", "links", "install", "brew", "vanity", "skills"];
var OPEN = /^\s*# hub:link:([a-z0-9-]+) v(\d+)\s*$/;
var CLOSE = /^\s*# \/hub:link:([a-z0-9-]+)\s*$/;
var BEGIN = /^\s*# hub:links begin\s*$/;
var END = /^\s*# hub:links end\s*$/;
var scalar = (v) => v.includes("/") && /^[A-Za-z0-9._/][A-Za-z0-9._/{}:?=&%+,;~@!$()*#-]*$/.test(v) && !/: |:$| #/.test(v) ? v : `'${v.replaceAll("'", "''")}'`;
function region({ channel = CHANNEL, uses, catalog, project, notesUrl, note: note2 }) {
  return [
    `${INDENT}# hub:link:${channel} v${REGION_VERSION}`,
    `${INDENT}- name: Link ${channel}`,
    `${INDENT}  continue-on-error: true`,
    `${INDENT}  uses: ${uses}`,
    `${INDENT}  with:`,
    `${INDENT}    command: link`,
    `${INDENT}    tag: \${{ needs.tag.outputs.tag }}`,
    `${INDENT}    catalog-repository: ${scalar(catalog)}`,
    `${INDENT}    link-file: .hub-links/${channel}.json`,
    ...project ? [`${INDENT}    project: ${scalar(project)}`] : [],
    ...notesUrl ? [`${INDENT}    notes-url: ${scalar(notesUrl)}`] : [],
    ...note2 && note2 !== DEFAULT_NOTE ? [`${INDENT}    note: ${scalar(note2)}`] : [],
    `${INDENT}# /hub:link:${channel}`
  ];
}
function usesOf({ self, pin, version, kept, resolve: resolve4 = tagCommit }) {
  if (self) return { uses: "./", note: null };
  const tag = `v${version}`;
  if (pin) return { uses: `${ACTION}@${pin} # ${tag}`, note: null };
  const r = resolve4(tag);
  if (r.sha) return { uses: `${ACTION}@${r.sha} # ${tag}`, note: null };
  if (kept) return { uses: kept, note: `${ACTION} ${tag} could not be resolved to a commit (${r.why}); the commit the region pins is kept: ${kept.replace(`${ACTION}@`, "")}` };
  return { uses: `${ACTION}@${tag} # pin: sha after release`, note: `${ACTION} ${tag} could not be resolved to a commit (${r.why}); the step takes the tag for now: run connect again with the network to pin its commit` };
}
var REMOTE = "https://github.com/octomation/changelog-action.git";
function tagCommit(tag, { remote = process.env.CHANGELOG_ACTION_PIN_REMOTE || REMOTE } = {}) {
  if (String(remote).startsWith("-")) return { sha: null, why: `${remote}: not a repository` };
  let out;
  try {
    out = execFileSync2("git", ["-c", "protocol.ext.allow=never", "ls-remote", "--tags", remote, `refs/tags/${tag}`, `refs/tags/${tag}^{}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 3e4,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }
    });
  } catch (e) {
    const why = String(e.stderr || e.message || "").trim().split("\n").filter(Boolean).pop() || "failed";
    return { sha: null, why: `git ls-remote ${remote}: ${why}` };
  }
  const refs = new Map(out.split("\n").filter(Boolean).map((l) => l.split("	").reverse()));
  const sha = refs.get(`refs/tags/${tag}^{}`) ?? refs.get(`refs/tags/${tag}`);
  if (!sha) return { sha: null, why: `no tag ${tag} in ${remote}` };
  if (!/^[0-9a-f]{40}$/.test(sha)) return { sha: null, why: `git ls-remote ${remote}: ${tag} is ${sha}, not a commit` };
  return { sha };
}
var unquote = (v) => {
  const s = v.trim();
  if (/^'.*'$/.test(s)) return s.slice(1, -1).replaceAll("''", "'");
  return /^".*"$/.test(s) ? s.slice(1, -1) : s;
};
function stepInputs(lines, isAction) {
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*(- )?uses:\s*(\S+)/.exec(lines[i]);
    if (!m || !isAction(m[2])) continue;
    let dash = i;
    while (dash >= 0 && !/^\s*- /.test(lines[dash])) dash--;
    if (dash < 0) continue;
    const depth = lines[dash].search(/\S/);
    let end = dash + 1;
    while (end < lines.length && (!lines[end].trim() || lines[end].search(/\S/) > depth)) end++;
    const step2 = {};
    for (const l of lines.slice(dash, end)) {
      const kv = /^\s+(catalog-repository|project|notes-url|note):\s*(.+?)\s*$/.exec(l);
      if (kv) step2[kv[1]] = unquote(kv[2]);
    }
    found.push(step2);
  }
  return found;
}
function regions(lines) {
  const begins = lines.flatMap((l, i) => BEGIN.test(l) ? [i] : []);
  const ends = lines.flatMap((l, i) => END.test(l) ? [i] : []);
  if (begins.length !== 1 || ends.length !== 1 || ends[0] < begins[0]) return { error: 'the markers "# hub:links begin" and "# hub:links end" are not one pair' };
  const [begin, end] = [begins[0], ends[0]];
  const list = [];
  let open = null;
  for (let i = begin + 1; i < end; i++) {
    const o = OPEN.exec(lines[i]);
    const c = CLOSE.exec(lines[i]);
    if (o) {
      if (open) return { error: `the region hub:link:${open.channel} is not closed` };
      open = { channel: o[1], version: Number(o[2]), from: i };
    } else if (c) {
      if (!open || open.channel !== c[1]) return { error: `the marker /hub:link:${c[1]} closes no region` };
      list.push({ ...open, to: i });
      open = null;
    }
  }
  if (open) return { error: `the region hub:link:${open.channel} is not closed` };
  const seen = /* @__PURE__ */ new Set();
  for (const r of list) {
    if (seen.has(r.channel)) return { error: `the region hub:link:${r.channel} is there twice` };
    seen.add(r.channel);
  }
  return { begin, end, list };
}
var diff = (before2, after) => [...before2.map((l) => `- ${l}`), ...after.map((l) => `+ ${l}`)].join("\n");
function publishRegion(lines, channel) {
  const openRe = new RegExp(`^\\s*# hub:publish:${channel} v(\\d+)\\s*$`);
  const closeRe = new RegExp(`^\\s*# \\/hub:publish:${channel}\\s*$`);
  const opens = lines.flatMap((l, i) => openRe.test(l) ? [i] : []);
  const closes = lines.flatMap((l, i) => closeRe.test(l) ? [i] : []);
  if (opens.length !== 1 || closes.length !== 1 || closes[0] < opens[0]) return null;
  return { from: opens[0], to: closes[0] };
}
function connect(opts) {
  const root = opts.root || ".";
  const file = join4(root, WORKFLOW);
  const channel = opts.channel || CHANNEL;
  if (!NAME.test(channel)) throw new UsageError(`--channel ${channel} is not a name in kebab-case; nothing was changed`);
  if (opts.pin && !/^[0-9a-f]{40}$/.test(opts.pin)) throw new UsageError(`--pin ${opts.pin} is not a commit id of 40 hex digits`);
  const created = !existsSync(file);
  const text = created ? SKELETON : readFileSync2(file, "utf8");
  if (text.includes("\r")) throw new UsageError(`${WORKFLOW} holds carriage returns; nothing was changed`);
  const lines = text.split("\n");
  const pub = publishRegion(lines, channel);
  if (RESERVED.includes(channel) || jobs(lines).some((j) => j.name === channel && !(pub && j.from > pub.from && j.from < pub.to))) {
    throw new UsageError(`--channel ${channel} is the name of a job of the workflow or of another type of the line; choose another name. Nothing was changed`);
  }
  const merged = fixMerge(lines);
  const found = regions(lines);
  if (found.error) throw new UsageError(`${WORKFLOW}: ${found.error}; nothing was changed`);
  const mine = found.list.find((r) => r.channel === channel);
  if (mine && mine.version > REGION_VERSION) {
    const message2 = `${WORKFLOW}: the region hub:link:${channel} v${mine.version} is newer than this version writes (v${REGION_VERSION}); left as it is`;
    if (!merged.changed) return { status: "newer", message: message2 };
    writeFileSync3(file, lines.join("\n"));
    return { status: "newer", message: `${message2}; ${MERGED}`, diff: diff(merged.before, merged.after) };
  }
  const self = isSelf(root);
  const isAction = (ref) => ref.startsWith(`${ACTION}@`) || self && ref === "./";
  const old = mine ? lines.slice(mine.from, mine.to + 1) : [];
  const pubLines = pub ? lines.slice(pub.from, pub.to + 1) : [];
  const ownStep = mine ? stepInputs(old, isAction)[0] || {} : {};
  const elsewhere = [...workflowInputs(root, isAction), ...stepInputs(pubLines, isAction)];
  const pick = (key, given, { guess = true } = {}) => {
    if (given) return given;
    if (ownStep[key]) return ownStep[key];
    if (!guess) return "";
    const values = [...new Set(elsewhere.map((s) => s[key]).filter(Boolean))];
    if (values.length > 1) throw new UsageError(`the workflows use changelog-action with ${values.length} different ${key} values; pass --${key} to choose; nothing was changed`);
    return values[0] || "";
  };
  const catalog = pick("catalog-repository", opts.catalog, { guess: false });
  if (!catalog) throw new UsageError("no changelog repository: pass --catalog-repository <owner/repo>, the changelog repository the release is announced in. Nothing was changed");
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(catalog)) throw new UsageError(`--catalog-repository ${catalog} is not owner/repo; nothing was changed`);
  const project = pick("project", opts.project);
  if (project && !NAME.test(project)) throw new UsageError(`project ${project} is not kebab-case; nothing was changed`);
  const notesUrl = pick("notes-url", opts.notesUrl);
  if (notesUrl && (notesUrl.includes("${{") || !plainURL(notesUrl.replaceAll("{tag}", "v0.0.0")))) throw new UsageError(`notes-url ${notesUrl} is not a plain https URL with a host; nothing was changed`);
  const note2 = pick("note", opts.note) || DEFAULT_NOTE;
  if (note2.includes("${{") || !/^[A-Za-z0-9._/{}-]+$/.test(note2)) throw new UsageError(`note ${note2} is not a plain path; nothing was changed`);
  const shaUses = /^\s*(?:-\s+)?uses:\s*(?:['"])?(octomation\/changelog-action@[0-9a-f]{40})(?:['"])?(\s+#.*)?\s*$/i;
  const kept = [...old, ...pubLines].map((l) => {
    const m = shaUses.exec(l);
    return m ? `${m[1]}${(m[2] ?? "").trimEnd()}` : null;
  }).find(Boolean);
  const uses = usesOf({ self, pin: opts.pin, version: opts.version, kept, resolve: opts.resolve });
  const want = region({ channel, uses: uses.uses, catalog, project, notesUrl, note: note2 });
  const noted = uses.note ? { note: uses.note } : {};
  let status;
  let message;
  let changes;
  if (mine && mine.version === REGION_VERSION && old.join("\n") === want.join("\n")) {
    status = "unchanged";
    message = `${WORKFLOW}: the region hub:link:${channel} v${REGION_VERSION} is up to date`;
    changes = [];
  } else if (mine) {
    lines.splice(mine.from, old.length, ...want);
    status = "updated";
    message = `${WORKFLOW}: the region hub:link:${channel} replaced with v${REGION_VERSION}`;
    changes = [diff(old, want)];
  } else {
    const before2 = found.list.filter((r) => r.channel < channel).at(-1);
    lines.splice(before2 ? before2.to + 1 : found.begin + 1, 0, ...want);
    status = created ? "created" : "added";
    message = created ? `${WORKFLOW}: created from the skeleton hub:cd.hub v1 with the region hub:link:${channel} v${REGION_VERSION}; the job hub of the release workflow, which calls it, and the jobs that publish come with the skills of the hub actions` : `${WORKFLOW}: the region hub:link:${channel} v${REGION_VERSION} added`;
    changes = [diff([], want)];
  }
  if (merged.changed) {
    if (status === "unchanged") {
      status = "updated";
      message = `${WORKFLOW}: the region hub:link:${channel} v${REGION_VERSION} is up to date`;
    }
    message += `; ${MERGED}`;
    changes.push(diff(merged.before, merged.after));
  }
  if (status === "unchanged") return { status, message, ...noted };
  if (created) mkdirSync2(dirname2(file), { recursive: true });
  writeFileSync3(file, lines.join("\n"));
  return { status, message, diff: changes.join("\n"), ...noted };
}
function isSelf(root) {
  try {
    return /^name:\s*Changelog announcement\s*$/m.test(readFileSync2(join4(root, "action.yml"), "utf8")) && existsSync(join4(root, "scripts/link.mjs"));
  } catch {
    return false;
  }
}
function workflowInputs(root, isAction) {
  const dir = join4(root, ".github/workflows");
  if (!existsSync(dir)) return [];
  return readdirSync3(dir).filter((f) => /\.ya?ml$/.test(f) && `.github/workflows/${f}` !== WORKFLOW).sort().flatMap((f) => stepInputs(readFileSync2(join4(dir, f), "utf8").split("\n"), isAction));
}

// scripts/event.mjs
import { readFileSync as readFileSync3, statSync as statSync2 } from "node:fs";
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
      raw = stdin !== void 0 ? String(stdin) : readFileSync3(0, "utf8");
    } catch (err) {
      throw new EventInputError(`${label} -: ${err.message}`);
    }
  } else {
    const resolved = resolve(cwd, path);
    try {
      if (!statSync2(resolved).isFile()) throw new EventInputError(`${label} ${path}: not a file`);
      raw = readFileSync3(resolved, "utf8");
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

// scripts/prepare.mjs
import { readFileSync as readFileSync4, writeFileSync as writeFileSync4 } from "node:fs";
import { tmpdir as tmpdir3 } from "node:os";
import { join as join5, resolve as resolve2 } from "node:path";

// scripts/attention.mjs
var TITLE = "changelog-action";
var escapeData = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var escapeProperty = (s) => escapeData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
var annotation = (kind, message, title) => `::${kind}${title ? ` title=${escapeProperty(title)}` : ""}::${escapeData(message)}`;

// scripts/publish.mjs
var KINDS2 = ["cli", "app", "action", "service", "library", "research", "catalog", "template", "site"];
var REPOSITORY2 = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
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
function kindFrom(repo, caller, input, warn) {
  if (input) return input;
  const { kind, problem } = repositoryKind(repo.topics, Boolean(repo.is_template));
  if (problem?.class === "form-error") {
    warn(`${caller}: project.kind: form error ${problem.code}${problem.detail === void 0 ? "" : ` (${problem.detail})`}: ${WHY_KIND[problem.code](problem.detail)}; the announcement goes without a kind`);
    return null;
  }
  return kind ?? kindOf(caller.split("/")[1]);
}

// scripts/prepare.mjs
var refuse2 = (message) => {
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
  if (identityRefusals.length) refuse2(identityRefusals.join("; "));
  const caller = repo.full_name;
  const project = opts.project || caller.split("/")[1].toLowerCase();
  if (!NAME.test(project)) throw new UsageError(`project ${project} is not kebab-case; set the project input`);
  const notePath = (opts.note || "docs/content/changelog/{tag}.md").replaceAll("{tag}", tag);
  const text = readFile(resolve2(workspace, notePath));
  if (text === null) refuse2(`${notePath}: no release note for ${tag}`);
  const note2 = readNote(text.toString("utf8"), { tag, at: notePath });
  let thumb = null;
  if (opts.thumb) {
    thumb = readFile(resolve2(workspace, opts.thumb));
    if (thumb === null) refuse2(`${opts.thumb}: no picture; set the thumb input to where the project keeps it, or to empty for none`);
    const problems = checkPicture(thumb);
    if (problems.length) refuse2(`${opts.thumb}: ${problems.join("; ")}`);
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
  if (placed.length) refuse2(`the record of ${tag} would not pass the check of a changelog repository: ${placed.join("; ")}`);
  const schemaErrors = validateChangelogVersion(record);
  if (schemaErrors.length) refuse2(`the record of ${tag} would not pass ${VERSION_DEFINITION} of schema/hugs/:
${schemaErrors.join("\n")}`);
  if (deps.cue || deps.vet) {
    const errors = (deps.vet || vet)(deps.cue, bytes, VERSION_DEFINITION);
    if (errors.length) refuse2(`the record of ${tag} would not pass ${VERSION_DEFINITION} of schema/hugs/:
${errors.join("\n")}`);
  }
  log(`${caller} ${tag}: the record its release would get passes:
${bytes.trimEnd()}`);
  const bodyFile = opts.bodyFile || join5(tmpdir3(), `changelog-action-${project}-${tag}.md`);
  writeFileSync4(bodyFile, note2.body);
  return { title: note2.title, body: note2.body, bodyFile, path: recordPath(project, stem), project, record };
}

// scripts/cli.mjs
var USAGE = `usage: changelog-action check [--root DIR]
       changelog-action connect --catalog-repository OWNER/REPO [--root DIR] [--channel NAME] [--project NAME] [--notes-url URL] [--note PATH] [--pin SHA]
       changelog-action preview (--event-file FILE|- | --repository-file FILE|-) [--root DIR] [--tag vX.Y.Z] [--repository OWNER/NAME] [--project NAME] [--note PATH] [--thumb PATH] [--kind KIND] [--notes-url URL]`;
var VERSION = JSON.parse(readFileSync5(new URL("../package.json", import.meta.url), "utf8")).version;
var FLAGS = {
  check: ["--root"],
  connect: ["--root", "--channel", "--catalog-repository", "--project", "--notes-url", "--note", "--pin"],
  preview: ["--root", "--event-file", "--repository-file", "--tag", "--repository", "--project", "--note", "--thumb", "--kind", "--notes-url"]
};
var FORBIDDEN_FLAGS = {
  check: {
    "--catalog": "--catalog: not with check; use --root DIR to check a changelog checkout",
    "--catalog-repository": "--catalog-repository: not with check; use --root DIR to check a changelog checkout",
    "--hub": "--hub: not with check; use --root DIR to check a changelog checkout"
  },
  preview: {
    "--catalog": "--catalog: not with preview; preview makes no network calls and reads no changelog repository",
    "--catalog-repository": "--catalog-repository: not with preview; preview makes no network calls and reads no changelog repository",
    "--hub": "--hub: not with preview; preview makes no network calls and reads no changelog repository"
  }
};
function parse2(args) {
  const [command, ...rest] = args;
  if (!FLAGS[command]) return { error: command ? `unknown command ${command}` : "no command" };
  const opts = { command, root: "." };
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    const eq = arg.indexOf("=");
    const flag = eq < 0 ? arg : arg.slice(0, eq);
    const value = eq < 0 ? rest[++i] : arg.slice(eq + 1);
    if (FORBIDDEN_FLAGS[command]?.[flag]) return { error: FORBIDDEN_FLAGS[command][flag] };
    if (!FLAGS[command].includes(flag) || value === void 0 || value === "" && flag !== "--thumb") return { error: `unexpected ${arg}${eq < 0 && value !== void 0 ? ` ${value}` : ""}` };
    if (flag === "--root") opts.root = value;
    else if (flag === "--channel") opts.channel = value;
    else if (flag === "--catalog-repository") opts.catalog = value;
    else if (flag === "--event-file") opts.eventFile = value;
    else if (flag === "--repository-file") opts.repositoryFile = value;
    else if (flag === "--project") opts.project = value;
    else if (flag === "--notes-url") opts.notesUrl = value;
    else if (flag === "--note") opts.note = value;
    else if (flag === "--pin") opts.pin = value;
    else if (flag === "--tag") opts.tag = value;
    else if (flag === "--repository") opts.repository = value;
    else if (flag === "--thumb") opts.thumb = value;
    else if (flag === "--kind") opts.kind = value;
    else return { error: `unexpected ${arg}${eq < 0 && value !== void 0 ? ` ${value}` : ""}` };
  }
  return { opts };
}
function newestTag(root, note2 = DEFAULT_NOTE) {
  const parts = note2.split("/");
  const at = parts.findIndex((p) => p.includes("{tag}"));
  if (at < 0) return null;
  const [head, ...rest] = parts[at].split("{tag}");
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const name = new RegExp(`^${esc(head)}(v\\d+\\.\\d+\\.\\d+)${rest.map(esc).join("\\1")}$`);
  let names2;
  try {
    names2 = readdirSync4(join6(root, ...parts.slice(0, at)));
  } catch {
    return null;
  }
  const tags = names2.map((n) => name.exec(n)?.[1]).filter((t) => t && STABLE.test(t)).filter((t) => {
    try {
      return statSync3(join6(root, note2.replaceAll("{tag}", t))).isFile();
    } catch {
      return false;
    }
  });
  const key = (t) => t.slice(1).split(".").map(Number);
  return tags.sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
  })[0] ?? null;
}
async function preview(opts, { env, out, err, stdin, deps }) {
  const root = resolve3(opts.root);
  const note2 = opts.note || DEFAULT_NOTE;
  const tag = opts.tag || newestTag(root, note2);
  if (!tag) throw new UsageError(`no release note ${note2} with a stable tag under ${root}; pass --tag vX.Y.Z`);
  const repository = opts.repository || env.GITHUB_REPOSITORY || void 0;
  const warnings = [];
  const warn = (m) => {
    warnings.push(m);
    err(`warning: ${m}`);
  };
  const result = await prepare(
    {
      workspace: root,
      sourceTag: tag,
      sourceSha: "",
      eventFile: opts.eventFile || "",
      repositoryFile: opts.repositoryFile || "",
      allowStdin: true,
      stdin,
      callerRepository: repository,
      repositoryId: env.GITHUB_REPOSITORY_ID || "",
      project: opts.project || "",
      note: note2,
      thumb: opts.thumb ?? "docs/public/thumb.png",
      kind: opts.kind || "",
      notesUrl: opts.notesUrl || "",
      writtenBy: `octomation/changelog-action@v${VERSION}`,
      bodyFile: join6(tmpdir4(), `changelog-action-preview-${process.pid}.md`)
    },
    { ...deps, log: out, warn }
  );
  rmSync3(result.bodyFile, { force: true });
  out(`preview: ${result.path} would be announced for ${result.record.repository} ${tag}${warnings.length ? `, with ${warnings.length} warning${warnings.length === 1 ? "" : "s"}` : ""}`);
  return 0;
}
async function cli(args, { env = process.env, out = console.log, err = console.error, stdin, cue, resolve: resolve4 } = {}) {
  const { opts, error } = parse2(args);
  if (error) {
    err(`changelog-action: ${error}
${USAGE}`);
    return 2;
  }
  if (opts.command === "preview") {
    try {
      return await preview(opts, { env, out, err, stdin, deps: { ...cue ? { cue } : {} } });
    } catch (e) {
      err(`changelog-action: ${e instanceof RefusedError ? "refused: " : ""}${e.message}`);
      return e instanceof UsageError || e instanceof EventInputError ? 2 : 1;
    }
  }
  if (opts.command === "connect") {
    try {
      const r = connect({ ...opts, version: VERSION, resolve: resolve4 });
      out(r.message);
      if (r.diff) out(r.diff);
      if (r.note) err(`changelog-action: note: ${r.note}`);
      return 0;
    } catch (e) {
      err(`changelog-action: ${e.message}`);
      return e instanceof UsageError ? 2 : 1;
    }
  }
  let bin;
  try {
    bin = cue || await ensureCue({ env });
  } catch (e) {
    err(`changelog-action: ${e.message}`);
    return 1;
  }
  const result = check(opts.root, { cue: bin });
  if (result.problems.length) {
    const n = result.problems.length;
    err(`changelog: ${n} problem${n === 1 ? "" : "s"}
${result.problems.map((p) => `  ${p}`).join("\n")}`);
    return 1;
  }
  out(`changelog: ${result.records} records, ${result.projects} projects`);
  return 0;
}

// scripts/command.mjs
process.exitCode = await cli(process.argv.slice(2));
