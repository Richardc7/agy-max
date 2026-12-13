// Mounts a plugin folder into the installed Max for development, without packaging or signing it:
//   node scripts/plugin-dev.mjs mount <plugin-folder>    use the folder as the plugin (its module.json id)
//   node scripts/plugin-dev.mjs unmount <id>             back to the installed copy, if any
//   node scripts/plugin-dev.mjs list                     plugins and where each one loads from
// The running host picks the change up on its next request; reload the window to load new window scripts.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { installationPaths } from '../lib/lifecycle.mjs';
import { createModuleRegistry } from '../packages/core/module-registry.mjs';
import { pluginCompatibilityError } from '../packages/core/catalog.mjs';

export async function runPluginDev(args, { paths = installationPaths(), log = console.log } = {}) {
  const [command, target] = args;
  const version = JSON.parse(readFileSync(join(paths.installed, 'package.json'), 'utf8')).version;
  const registry = createModuleRegistry({ home: paths.home, pluginRoot: paths.installed, installedPluginDir: paths.installed, dataDir: paths.data, version });
  if (command === 'mount' && target) {
    const dir = resolve(target);
    const manifest = JSON.parse(readFileSync(join(dir, 'module.json'), 'utf8'));
    const problem = pluginCompatibilityError(manifest, version);
    if (problem) throw new Error(problem);
    await registry.mountDev(manifest.id, dir);
    log(`mounted ${manifest.id} from ${dir}`);
  } else if (command === 'unmount' && target) {
    await registry.unmountDev(target);
    log(`unmounted ${target}`);
  } else if (command === 'list') {
    for (const mod of registry.listModules()) log(`${mod.id}\t${mod.active ? 'active' : mod.installed ? 'inactive' : '-'}\t${mod.source}\t${mod.localPath || mod.installedVersion || ''}`);
  } else {
    throw new Error('usage: plugin-dev.mjs mount <folder> | unmount <id> | list');
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('plugin-dev.mjs')) {
  runPluginDev(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
