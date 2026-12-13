// Runs one agent hook declared by a plugin (module.json `agentHooks`). Antigravity starts it as
//   node plugin-hook.mjs <pluginId> <script> <event>
// with the hook payload on stdin. The plugin script then sees itself as process.argv[1] and the event as
// process.argv[2], the same as a hook started directly. Whenever the plugin is not active or anything fails, the
// neutral answer is printed so a hook can never block a turn.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { installationPaths } from '../lib/lifecycle.mjs';
import { registerPluginSettings } from '../lib/settings.mjs';
import { createModuleRegistry } from '../packages/core/module-registry.mjs';
import { registerPluginResolver } from '../packages/core/plugin-resolver.mjs';
import { isValidModuleId } from '../packages/core/catalog.mjs';

const [, , id = '', script = '', event = ''] = process.argv;
const pass = () => process.stdout.write(`${JSON.stringify(event === 'PreToolUse' ? { decision: 'allow' } : {})}\n`);

export async function resolveHookScript(pluginId, scriptPath, { paths = installationPaths(), registry = null } = {}) {
  if (!isValidModuleId(pluginId) || typeof scriptPath !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,200}$/.test(scriptPath) || scriptPath.split('/').includes('..')) return null;
  const modules = registry || createModuleRegistry({ home: paths.home, pluginRoot: paths.installed, installedPluginDir: paths.installed, dataDir: paths.data });
  const dir = modules.moduleDir(pluginId);
  if (!dir) return null;
  const manifest = modules.moduleManifest(pluginId) || {};
  const declared = Object.values(manifest.agentHooks || {}).some(spec => Object.values(spec?.events || {}).some(list => Array.isArray(list) && list.some(h => h?.script === scriptPath)));
  if (!declared) return null;
  return { dir, manifest, file: join(dir, scriptPath) };
}

async function main() {
  const target = await resolveHookScript(id, script);
  if (!target) { pass(); return; }
  registerPluginResolver();
  // The hook reads settings the plugin defines itself, so they are registered as they are in the host.
  if (typeof target.manifest.settingsSchema === 'string') {
    try {
      const schema = await import(pathToFileURL(join(target.dir, target.manifest.settingsSchema)).href);
      if (schema.PLUGIN_SETTINGS) registerPluginSettings(schema.PLUGIN_SETTINGS);
    } catch {}
  }
  process.argv = [process.argv[0], target.file, event];
  await import(pathToFileURL(target.file).href);
}

if (id && script) main().catch(pass);
