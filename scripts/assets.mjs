import {readFile} from 'node:fs/promises';
export const assetManifest = {'/': ['index.html', 'text/html'], '/styles.css': ['styles.css', 'text/css'],
  '/welcome.js': ['welcome.js', 'text/javascript'], '/welcome.css': ['welcome.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'], '/data.js': ['data.js', 'text/javascript'],
  '/research.js': ['research.js', 'text/javascript'], '/discovery.js': ['discovery.js', 'text/javascript'], '/map.js': ['map.js', 'text/javascript'],
  '/simulation.js': ['simulation.js', 'text/javascript'], '/core/docx.js': ['core/docx.js', 'text/javascript'],
  '/core/ui.js': ['core/ui.js', 'text/javascript'], '/core/storage.js': ['core/storage.js', 'text/javascript'],
  '/core/router.js': ['core/router.js', 'text/javascript'], '/core/migration.js': ['core/migration.js', 'text/javascript'],
  '/core/credits.js': ['core/credits.js', 'text/javascript'],
  '/workspace/models.js': ['workspace/models.js', 'text/javascript'], '/samples/daegu-profile.js': ['samples/daegu-profile.js', 'text/javascript'],
  '/analysis/profiling.js': ['analysis/profiling.js', 'text/javascript']};

export async function loadAssets() {
  return Object.fromEntries(await Promise.all(Object.entries(assetManifest).map(async ([path, [file, mime]]) => [
    path, [mime + '; charset=utf-8', await readFile(new URL('../public/' + file, import.meta.url), 'utf8')]
  ])));
}
