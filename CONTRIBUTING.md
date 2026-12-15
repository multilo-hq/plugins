# Contributing a plugin

Multilo's marketplace lists plugins made by Multilo (`plugins/`) and by partners and the community (`external_plugins/`). Every new plugin and every update is reviewed before it is merged.

## Submitting

1. Build and test your plugin in Multilo first: put the folder anywhere, then add it in **Customize → Plugins** with **Add › Install from folder**.
2. Fork this repository and put the plugin in `external_plugins/<name>/`, or list a plugin kept in your own repository with `"source": { "source": "github", "repo": "owner/repo" }`.
3. Add its entry to `.multilo-plugin/marketplace.json`. The `version` must match the one in its `plugin.json`.
4. Run `npm install` and `npm run validate`, and fix anything it reports.
5. Open a pull request using the template.

To update a plugin, raise its `version` in both places: Multilo updates installed plugins when the version changes.

## What we check

- **It does what it says.** The description is accurate and the plugin is useful for research or writing.
- **It respects the user's work.** No hidden data collection, and nothing is sent anywhere the description doesn't mention. Hooks and MCP servers do only what's needed, and MCP servers use `https://`.
- **It's safe to run.** No obfuscated code, no downloading and running code at install time, no attempts to get around Multilo's permission prompts.
- **It's yours to share.** You have the rights to everything in it, and its `license` is set.
- **It's well written.** Clear names, a README that says what it does and how to use it, and skill descriptions that tell the agent when to use them.

We may ask for changes, and we may remove a plugin that stops meeting these rules. Multilo asks users to approve each hook and MCP server before it runs, but the review is the first line of defence.

## Reporting a problem with a listed plugin

Open an issue in [multilo-hq/multilo](https://github.com/multilo-hq/multilo/issues). For a security problem, see [SECURITY.md](SECURITY.md).
