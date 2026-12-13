import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENSHOT_ASSETS } from '../site/content.mjs';
import { renderPage } from '../site/render.mjs';

function realPathForOutput(path) {
  let existing = resolve(path);
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) break;
    existing = parent;
  }
  return resolve(realpathSync(existing), relative(existing, resolve(path)));
}

function containsPath(root, path) {
  const rel = relative(root, path);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

export function buildSite({ root, outDir, plugins = [] }) {
  const sourceRoot = realpathSync(root);
  const outputRoot = realPathForOutput(outDir);
  const buildRoot = join(sourceRoot, 'dist');
  if (containsPath(outputRoot, sourceRoot) || (containsPath(sourceRoot, outputRoot) && !containsPath(buildRoot, outputRoot))) {
    throw new Error('网站输出目录不能覆盖源码；仓库内输出请放在 dist 目录');
  }
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const siteSrc = join(root, 'site');
  const assetsOut = join(outDir, 'assets');
  const imagesOut = join(assetsOut, 'images');

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, 'zh'), { recursive: true });
  mkdirSync(join(imagesOut, 'en'), { recursive: true });

  writeFileSync(
    join(outDir, 'index.html'),
    renderPage({ locale: 'en', version: pkg.version, assetPrefix: './', plugins }),
    'utf8'
  );
  writeFileSync(
    join(outDir, 'zh', 'index.html'),
    renderPage({ locale: 'zh', version: pkg.version, assetPrefix: '../', plugins }),
    'utf8'
  );

  copyFileSync(join(siteSrc, 'styles.css'), join(outDir, 'styles.css'));
  copyFileSync(join(siteSrc, 'app.js'), join(outDir, 'app.js'));
  copyFileSync(join(root, 'assets', 'logo.svg'), join(assetsOut, 'logo.svg'));

  for (const item of SCREENSHOT_ASSETS) {
    copyFileSync(join(root, 'docs', 'images', item.file), join(imagesOut, item.file));
    copyFileSync(join(root, 'docs', 'images', 'en', item.file), join(imagesOut, 'en', item.file));
  }

  writeFileSync(join(outDir, '.nojekyll'), '', 'utf8');

  return {
    version: pkg.version,
    outDir,
    pages: ['index.html', 'zh/index.html'],
    images: SCREENSHOT_ASSETS.length * 2
  };
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const args = process.argv.slice(2);
  const catalogAt = args.indexOf('--plugins-catalog');
  const catalogPath = catalogAt >= 0 ? args.splice(catalogAt, 2)[1] : '';
  // The plugin list comes from the plugin repository's catalog.json, e.g. its latest release asset.
  const plugins = catalogPath ? JSON.parse(readFileSync(resolve(catalogPath), 'utf8')).plugins || [] : [];
  const outDir = resolve(args[0] || join(root, 'dist', 'site'));
  console.log(JSON.stringify(buildSite({ root, outDir, plugins })));
}
