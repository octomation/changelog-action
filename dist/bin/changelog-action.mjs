#!/usr/bin/env node

// scripts/cli.mjs
import { execFileSync as execFileSync3 } from "node:child_process";
import { readdirSync as readdirSync4, readFileSync as readFileSync4, rmSync as rmSync3, statSync as statSync2 } from "node:fs";
import { tmpdir as tmpdir4 } from "node:os";
import { join as join6, resolve as resolve2 } from "node:path";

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
function standing(names2, { name, id }) {
  const owner = names2.get(name);
  if (!owner) return { status: "free", message: `${name}: free, claimed by the first publication; a maintainer can reserve it now` };
  if (owner.id === id) return { status: "yours", message: `${name}: yours` };
  return { status: "held", message: `${name}: held by ${owner.label} (repository ${owner.id})` };
}
async function readShowcaseFile(showcase, { fetch: fetch2 = globalThis.fetch, rest } = {}) {
  try {
    const res = await fetch2(`https://raw.githubusercontent.com/${showcase}/HEAD/${FILE}`, { signal: AbortSignal.timeout(3e4) });
    if (res.ok) return { text: await res.text() };
  } catch {
  }
  if (rest) {
    try {
      const res = await rest("GET", `/repos/${showcase}/contents/${FILE}`);
      if (res && res.type === "file" && typeof res.content === "string") return { text: Buffer.from(res.content, "base64").toString("utf8") };
      if (res === null && await rest("GET", `/repos/${showcase}`)) return { missing: `${showcase}: ${MISSING}` };
    } catch {
    }
  }
  return { unreadable: `not checked: ${FILE} of ${showcase} is not readable` };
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
function usesOf({ self, pin, version, kept, resolve: resolve3 = tagCommit }) {
  if (self) return { uses: "./", note: null };
  const tag = `v${version}`;
  if (pin) return { uses: `${ACTION}@${pin} # ${tag}`, note: null };
  const r = resolve3(tag);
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
  if (RESERVED.includes(channel) || jobs(lines).some((j) => j.name === channel)) {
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
  const ownStep = mine ? stepInputs(old, isAction)[0] || {} : {};
  const elsewhere = workflowInputs(root, isAction);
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
  const kept = old.map((l) => /^\s*uses:\s*(octomation\/changelog-action@[0-9a-f]{40} # v\d+\.\d+\.\d+)\s*$/.exec(l)?.[1]).find(Boolean);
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

// scripts/prepare.mjs
import { readFileSync as readFileSync3, writeFileSync as writeFileSync4 } from "node:fs";
import { tmpdir as tmpdir3 } from "node:os";
import { join as join5, resolve } from "node:path";

// scripts/attention.mjs
var TITLE = "changelog-action";
var escapeData = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
var escapeProperty = (s) => escapeData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
var annotation = (kind, message, title) => `::${kind}${title ? ` title=${escapeProperty(title)}` : ""}::${escapeData(message)}`;

// scripts/github.mjs
var APIError = class extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
};
var TRANSIENT = /* @__PURE__ */ new Set([500, 502, 503, 504]);
var sleep = (ms) => new Promise((resolve3) => setTimeout(resolve3, ms));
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
    const text = await res.text();
    if (!res.ok) throw new APIError(opaque ? `${method} ${path}: ${res.status}` : `${method} ${path}: ${res.status} ${text.slice(0, 500)}`, res.status, text);
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      throw new APIError(opaque ? `${method} ${path}: ${res.status}, not JSON` : `${method} ${path}: ${res.status}, not JSON: ${text.slice(0, 200)}`, res.status, text);
    }
  };
  const graphql = async (query, variables) => {
    const res = await send(graphqlURL, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables })
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new APIError(opaque ? `graphql: ${res.status}, not JSON` : `graphql: ${res.status} ${text.slice(0, 500)}`, res.status, text);
    }
    if (!res.ok || json.errors) {
      const types = (json.errors || []).map((e) => e.type).filter(Boolean).join(", ");
      const err = new APIError(opaque ? `graphql: ${res.status}${types ? ` ${types}` : ""}` : `graphql: ${res.status} ${JSON.stringify(json.errors || json).slice(0, 1e3)}`, res.status, text);
      err.graphql = json.errors || [];
      throw err;
    }
    return json.data;
  };
  return { rest, graphql };
}

// scripts/publish.mjs
var KINDS2 = ["cli", "app", "action", "service", "library", "research", "catalog", "template", "site"];
var REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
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
    return readFileSync3(path);
  } catch (err) {
    if (err.code === "ENOENT" || err.code === "EISDIR") return null;
    throw err;
  }
}
async function prepare(opts, deps = {}) {
  const log = deps.log || console.log;
  const warn = deps.warn || ((m) => log(annotation("warning", m, TITLE)));
  const { callerRepository: caller, sourceTag: tag, catalog } = opts;
  if (!REPOSITORY.test(caller || "")) throw new UsageError(`the caller repository ${caller} is not owner/name`);
  if (catalog && !REPOSITORY.test(catalog)) throw new UsageError(`catalog-repository ${catalog} is not owner/name`);
  if (!STABLE.test(tag || "")) throw new UsageError(`tag ${tag}: check takes a stable release tag, vX.Y.Z`);
  const project = opts.project || caller.split("/")[1].toLowerCase();
  if (!NAME.test(project)) throw new UsageError(`project ${project} is not kebab-case; set the project input`);
  if (opts.kind && !KINDS2.includes(opts.kind)) throw new UsageError(`kind ${opts.kind} is not one of ${KINDS2.join(", ")}`);
  const notesUrl = opts.notesUrl ? opts.notesUrl.replaceAll("{tag}", tag) : null;
  if (notesUrl && !plainURL(notesUrl)) throw new UsageError(`notes-url ${notesUrl} is not a plain https URL with a host`);
  const workspace = opts.workspace || ".";
  const notePath = opts.note.replaceAll("{tag}", tag);
  const text = readFile(resolve(workspace, notePath));
  if (text === null) refuse2(`${notePath}: no release note for ${tag}`);
  const note2 = readNote(text.toString("utf8"), { tag, at: notePath });
  let thumb = null;
  if (opts.thumb) {
    thumb = readFile(resolve(workspace, opts.thumb));
    if (thumb === null) refuse2(`${opts.thumb}: no picture; set the thumb input to where the project keeps it, or to empty for none`);
    const problems = checkPicture(thumb);
    if (problems.length) refuse2(`${opts.thumb}: ${problems.join("; ")}`);
  }
  const src = deps.sourceClient || client(opts.githubToken);
  const repo = await src.rest("GET", `/repos/${encodePath(caller)}`);
  if (!repo) refuse2(`${caller}: the repository is not readable with the github-token`);
  if (opts.repositoryId && Number(opts.repositoryId) !== repo.id) refuse2(`${caller} has id ${repo.id}, but the workflow runs in repository ${opts.repositoryId}`);
  const { emoji, about, url } = cardFrom(repo, caller, warn);
  const sha = /^[0-9a-f]{40}$/.test(opts.sourceSha || "") ? opts.sourceSha : "0".repeat(40);
  const record = releaseRecord({
    project,
    emoji,
    about,
    kind: kindFrom(repo, caller, opts.kind, warn),
    url,
    repository: repo.full_name || caller,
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
  const cue = deps.cue || await ensureCue();
  const errors = (deps.vet || vet)(cue, bytes, VERSION_DEFINITION);
  if (errors.length) refuse2(`the record of ${tag} would not pass ${VERSION_DEFINITION} of schema/hugs/:
${errors.join("\n")}`);
  log(`${caller} ${tag}: the record its release would get passes:
${bytes.trimEnd()}`);
  if (catalog) {
    const read = await readShowcaseFile(catalog, { fetch: deps.fetch, rest: src.rest });
    const parsed = read.text === void 0 ? null : parse(read.text);
    if (!parsed) warn(read.missing || read.unreadable);
    else if (parsed.error) refuse2(`${catalog}: ${parsed.error}`);
    else {
      const s = standing(parsed.names, { name: project, id: repo.id });
      if (s.status === "held") refuse2(`${catalog}: ${s.message}`);
      log(`${catalog}: ${s.message}`);
    }
  } else log(`${FILE} is not checked: no catalog-repository`);
  const bodyFile = opts.bodyFile || join5(tmpdir3(), `changelog-action-${project}-${tag}.md`);
  writeFileSync4(bodyFile, note2.body);
  return { title: note2.title, body: note2.body, bodyFile, path: recordPath(project, stem), project, record };
}

// scripts/cli.mjs
var USAGE = `usage: changelog-action check [--root DIR]
       changelog-action connect --catalog-repository OWNER/REPO [--root DIR] [--channel NAME] [--project NAME] [--notes-url URL] [--note PATH] [--pin SHA]
       changelog-action preview [--root DIR] [--tag vX.Y.Z] [--repository OWNER/NAME] [--catalog-repository OWNER/REPO] [--project NAME] [--note PATH] [--thumb PATH] [--kind KIND] [--notes-url URL]`;
var VERSION = JSON.parse(readFileSync4(new URL("../package.json", import.meta.url), "utf8")).version;
var FLAGS = {
  check: ["--root"],
  connect: ["--root", "--channel", "--catalog-repository", "--project", "--notes-url", "--note", "--pin"],
  preview: ["--root", "--tag", "--repository", "--catalog-repository", "--project", "--note", "--thumb", "--kind", "--notes-url"]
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
    if (!FLAGS[command].includes(flag) || value === void 0 || value === "" && flag !== "--thumb") return { error: `unexpected ${arg}${eq < 0 && value !== void 0 ? ` ${value}` : ""}` };
    if (flag === "--root") opts.root = value;
    else if (flag === "--channel") opts.channel = value;
    else if (flag === "--catalog-repository") opts.catalog = value;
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
      return statSync2(join6(root, note2.replaceAll("{tag}", t))).isFile();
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
function originOf(root) {
  let url;
  try {
    url = execFileSync3("git", ["-C", root, "config", "--get", "remote.origin.url"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
  const m = /^(?:(?:https?|ssh|git):\/\/(?:[^@/\s]+@)?github\.com(?::[0-9]+)?\/|[^@/:\s]+@github\.com:)([A-Za-z0-9-]+\/[A-Za-z0-9._-]+?)(?:\.git)?\/?$/i.exec(url);
  return m ? m[1] : null;
}
async function preview(opts, { env, out, err, deps }) {
  const root = resolve2(opts.root);
  const note2 = opts.note || DEFAULT_NOTE;
  const tag = opts.tag || newestTag(root, note2);
  if (!tag) throw new UsageError(`no release note ${note2} with a stable tag under ${root}; pass --tag vX.Y.Z`);
  const repository = opts.repository || originOf(root);
  if (!repository) throw new UsageError(`${root}: no origin on github.com; pass --repository OWNER/NAME`);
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
      callerRepository: repository,
      repositoryId: "",
      project: opts.project || "",
      note: note2,
      thumb: opts.thumb ?? "docs/public/thumb.png",
      kind: opts.kind || "",
      notesUrl: opts.notesUrl || "",
      catalog: opts.catalog || "",
      githubToken: env.GITHUB_TOKEN || env.GH_TOKEN || "",
      writtenBy: `octomation/changelog-action@v${VERSION}`,
      bodyFile: join6(tmpdir4(), `changelog-action-preview-${process.pid}.md`)
    },
    { ...deps, log: out, warn }
  );
  rmSync3(result.bodyFile, { force: true });
  out(`preview: ${result.path} would be announced for ${repository} ${tag}${warnings.length ? `, with ${warnings.length} warning${warnings.length === 1 ? "" : "s"}` : ""}`);
  return 0;
}
async function cli(args, { env = process.env, out = console.log, err = console.error, cue, resolve: resolve3, sourceClient, fetch: fetch2 } = {}) {
  const { opts, error } = parse2(args);
  if (error) {
    err(`changelog-action: ${error}
${USAGE}`);
    return 2;
  }
  if (opts.command === "preview") {
    try {
      return await preview(opts, { env, out, err, deps: { ...cue ? { cue } : {}, ...sourceClient ? { sourceClient } : {}, ...fetch2 ? { fetch: fetch2 } : {} } });
    } catch (e) {
      err(`changelog-action: ${e instanceof RefusedError ? "refused: " : ""}${e.message}`);
      return e instanceof UsageError ? 2 : 1;
    }
  }
  if (opts.command === "connect") {
    try {
      const r = connect({ ...opts, version: VERSION, resolve: resolve3 });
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
