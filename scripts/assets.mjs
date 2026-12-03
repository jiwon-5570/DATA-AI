import {readFile} from 'node:fs/promises';
export const assetManifest = {'/': ['index.html', 'text/html'], '/styles.css': ['styles.css', 'text/css'],
  '/welcome.js': ['welcome.js', 'text/javascript'], '/welcome.css': ['welcome.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'], '/data.js': ['data.js', 'text/javascript'],
  '/research.js': ['research.js', 'text/javascript'], '/discovery.js': ['discovery.js', 'text/javascript'], '/map.js': ['map.js', 'text/javascript'],
  '/simulation.js': ['simulation.js', 'text/javascript'], '/core/docx.js': ['core/docx.js', 'text/javascript'],
  '/core/ui.js': ['core/ui.js', 'text/javascript'], '/core/storage.js': ['core/storage.js', 'text/javascript'],
  '/core/router.js': ['core/router.js', 'text/javascript'], '/core/migration.js': ['core/migration.js', 'text/javascript'],
  '/core/credits.js': ['core/credits.js', 'text/javascript'],
  '/storage/account-cache.js': ['storage/account-cache.js', 'text/javascript'],
  '/storage/storage-provider.js': ['storage/storage-provider.js', 'text/javascript'],
  '/storage/google-drive-provider.js': ['storage/google-drive-provider.js', 'text/javascript'],
  '/storage/workspace-records.js': ['storage/workspace-records.js', 'text/javascript'],
  '/storage/sync-manager.js': ['storage/sync-manager.js', 'text/javascript'],
  '/storage/storage-view.js': ['storage/storage-view.js', 'text/javascript'],
  '/workspace/models.js': ['workspace/models.js', 'text/javascript'], '/samples/daegu-profile.js': ['samples/daegu-profile.js', 'text/javascript'],
  '/workspace/project-templates.js': ['workspace/project-templates.js', 'text/javascript'],
  '/workspace/module-registry.js': ['workspace/module-registry.js', 'text/javascript'],
  '/projects/budget.js': ['projects/budget.js', 'text/javascript'],
  '/projects/budget-views.js': ['projects/budget-views.js', 'text/javascript'],
  '/projects/analysis.js': ['projects/analysis.js', 'text/javascript'],
  '/samples/specialist-data.js': ['samples/specialist-data.js', 'text/javascript'],
  '/analysis/profiling.js': ['analysis/profiling.js', 'text/javascript'],
  '/analysis/tabular-engine.js': ['analysis/tabular-engine.js', 'text/javascript'],
  '/analysis/dataset-model.js': ['analysis/dataset-model.js', 'text/javascript'],
  '/analysis/api-source.js': ['analysis/api-source.js', 'text/javascript'],
  '/analysis/dataset-access.js': ['analysis/dataset-access.js', 'text/javascript'],
  '/analysis/dataset-analysis.js': ['analysis/dataset-analysis.js', 'text/javascript'],
  '/analysis/dataset-query.js': ['analysis/dataset-query.js', 'text/javascript'],
  '/analysis/project-tools.js': ['analysis/project-tools.js', 'text/javascript'],
  '/analysis/project-execution.js': ['analysis/project-execution.js', 'text/javascript'],
  '/workspace/problem-model.js': ['workspace/problem-model.js', 'text/javascript'],
  '/workspace/problem-view.js': ['workspace/problem-view.js', 'text/javascript'],
  '/workspace/studio-model.js': ['workspace/studio-model.js', 'text/javascript'],
  '/workspace/studio-view.js': ['workspace/studio-view.js', 'text/javascript'],
  '/analysis/xlsx-reader.js': ['analysis/xlsx-reader.js', 'text/javascript'],
  '/analysis/tabular-worker.js': ['analysis/tabular-worker.js', 'text/javascript'],
  '/analysis/tabular-view.js': ['analysis/tabular-view.js', 'text/javascript']};

export async function loadAssets() {
  return Object.fromEntries(await Promise.all(Object.entries(assetManifest).map(async ([path, [file, mime]]) => [
    path, [mime + '; charset=utf-8', await readFile(new URL('../public/' + file, import.meta.url), 'utf8')]
  ])));
}
