#!/usr/bin/env node
// Checks the marketplace and every plugin in this repository the way Multilo
// reads them: names, versions, manifests, skills, commands, agents, hooks and
// MCP servers. A plugin listed from its own GitHub repository is not fetched:
// its entry is checked here, its files in its own repository.
// Run: node scripts/validate.mjs   (exit 1 on any error)
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import Ajv from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parse as parseYaml } from "yaml";

const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_MD = 256 * 1024;
const errors = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const marketSchema = ajv.compile(JSON.parse(readFileSync("schemas/marketplace.schema.json", "utf8")));
const pluginSchema = ajv.compile(JSON.parse(readFileSync("schemas/plugin.schema.json", "utf8")));

function stat(path) {
  try { return statSync(path); } catch { return null; }
}
function json(path) {
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (e) { err(path, `not valid JSON (${e.message})`); return null; }
}
function frontmatter(path) {
  const st = stat(path);
  if (!st) { err(path, "can't be read"); return null; }
  if (st.size > MAX_MD) err(path, "larger than 256 KB, so Multilo won't load it");
  const m = readFileSync(path, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  try {
    const data = parseYaml(m[1]);
    return isObj(data) ? data : {};
  } catch (e) {
    err(path, `frontmatter is not valid YAML (${e.message.split("\n")[0]})`);
    return {};
  }
}
const asList = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
/** Paths a plugin.json field names, inside the plugin folder; plus the default folder. */
function folders(dir, manifestValue, fallback) {
  const out = new Set([join(dir, fallback)]);
  for (const p of asList(manifestValue)) {
    if (typeof p !== "string") continue;
    const full = resolve(dir, p);
    if (!full.startsWith(resolve(dir))) { err(dir, `"${p}" points outside the plugin`); continue; }
    out.add(full);
  }
  return [...out];
}
function mdFiles(path) {
  const st = stat(path);
  if (!st) return [];
  if (st.isFile()) return path.endsWith(".md") ? [path] : [];
  return readdirSync(path).filter((f) => f.endsWith(".md")).map((f) => join(path, f));
}
function checkMcp(where, conf) {
  const servers = isObj(conf?.mcpServers) ? conf.mcpServers : isObj(conf) ? conf : {};
  for (const [name, server] of Object.entries(servers)) {
    if (!isObj(server)) { err(where, `MCP server "${name}" must be an object`); continue; }
    if (server.url && !/^https:\/\//.test(server.url)) err(where, `MCP server "${name}" must use an https:// URL`);
  }
  return Object.keys(servers).length;
}

const market = json(".multilo-plugin/marketplace.json");
if (market && !marketSchema(market)) err("marketplace.json", ajv.errorsText(marketSchema.errors));
const entries = Array.isArray(market?.plugins) ? market.plugins : [];

const seen = new Set();
const listed = new Set();
let local = 0;
for (const entry of entries) {
  if (!isObj(entry) || typeof entry.name !== "string") continue; // reported by the schema above
  const where = `plugin "${entry.name}"`;
  if (seen.has(entry.name)) err(where, "listed twice");
  seen.add(entry.name);
  if (typeof entry.source !== "string") continue; // its own repository: checked there
  local++;
  const dir = entry.source.replace(/^\.\//, "");
  listed.add(dir);
  if (!stat(dir)?.isDirectory()) { err(where, `${entry.source} does not exist`); continue; }
  if (dir.split("/").pop() !== entry.name) err(where, "its folder name must match its name");

  const manifestPath = join(dir, ".multilo-plugin/plugin.json");
  if (!existsSync(manifestPath)) { err(where, "has no .multilo-plugin/plugin.json"); continue; }
  const manifest = json(manifestPath);
  if (!isObj(manifest)) continue;
  if (!pluginSchema(manifest)) err(manifestPath, ajv.errorsText(pluginSchema.errors));
  if (manifest.name !== entry.name) err(where, `plugin.json name "${manifest.name}" differs from the marketplace`);
  if (manifest.version !== entry.version) err(where, `plugin.json version ${manifest.version} differs from the marketplace's ${entry.version}`);
  if (!existsSync(join(dir, "README.md"))) err(where, "has no README.md");

  let parts = 0;
  for (const skillsDir of folders(dir, manifest.skills, "skills")) {
    if (!stat(skillsDir)?.isDirectory()) continue;
    for (const s of readdirSync(skillsDir)) {
      if (!stat(join(skillsDir, s))?.isDirectory()) continue;
      parts++;
      const md = join(skillsDir, s, "SKILL.md");
      if (!existsSync(md)) { err(where, `${s} has no SKILL.md`); continue; }
      const fm = frontmatter(md);
      if (!fm) { err(md, "has no frontmatter"); continue; }
      if (!NAME.test(String(fm.name ?? ""))) err(md, "needs a lowercase `name`");
      else if (fm.name !== s) err(md, `name "${fm.name}" should match its folder "${s}"`);
      if (!fm.description) err(md, "needs a `description` (it's how the agent knows when to use the skill)");
    }
  }
  const commandPaths = isObj(manifest.commands) ? [] : manifest.commands;
  for (const md of folders(dir, commandPaths, "commands").flatMap(mdFiles)) {
    parts++;
    const fm = frontmatter(md);
    if (!fm?.description) err(md, "needs a `description` in its frontmatter");
  }
  if (isObj(manifest.commands)) parts += Object.keys(manifest.commands).length;
  for (const md of folders(dir, manifest.agents, "agents").flatMap(mdFiles)) {
    parts++;
    const fm = frontmatter(md);
    if (!fm) { err(md, "has no frontmatter"); continue; }
    if (!NAME.test(String(fm.name ?? ""))) err(md, "needs a lowercase `name`");
    if (!fm.description) err(md, "needs a `description`");
  }
  if (isObj(manifest.hooks)) parts++;
  for (const h of [join(dir, "hooks/hooks.json"), ...asList(typeof manifest.hooks === "string" ? manifest.hooks : null).map((p) => resolve(dir, p))]) {
    if (existsSync(h)) { parts++; json(h); }
  }
  if (isObj(manifest.mcpServers)) parts += checkMcp(manifestPath, manifest.mcpServers);
  for (const m of [join(dir, ".mcp.json"), ...asList(typeof manifest.mcpServers === "string" ? manifest.mcpServers : null).map((p) => resolve(dir, p))]) {
    if (existsSync(m)) { parts++; checkMcp(m, json(m)); }
  }
  if (parts === 0) err(where, "contributes nothing: add a skill, command, agent, hook or MCP server");
}

for (const base of ["plugins", "external_plugins"]) {
  if (!existsSync(base)) continue;
  for (const d of readdirSync(base)) {
    if (d.startsWith(".")) continue;
    if (!listed.has(`${base}/${d}`)) err(`${base}/${d}`, "is not listed in marketplace.json");
  }
}

if (errors.length) {
  console.error(errors.map((e) => `✖ ${e}`).join("\n"));
  process.exit(1);
}
console.log(`✔ marketplace valid; ${local} plugins in this repository checked, ${seen.size - local} in their own repositories`);
