const fs = process.getBuiltinModule('node:fs')
const path = process.getBuiltinModule('node:path')

const featureGraph = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'docs', 'feature-graph.json'), 'utf8'),
)

const routeServiceAllowlist = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'docs', 'route-service-allowlist.json'), 'utf8'),
)

const EVERY_FEATURE = 'every feature'
const FEATURE_ROW = /^features\/([a-z-]+)$/

function directionComment(feature, mayImport) {
  if (mayImport.length === 0) {
    return `features/${feature} imports no other feature.`
  }

  return `features/${feature} imports only ${mayImport.join(', ')} among features.`
}

function featureDirectionRules() {
  return featureGraph.rows.flatMap((row) => {
    if (row.from.length !== 1) {
      return []
    }

    const match = row.from[0].match(FEATURE_ROW)

    if (match === null) {
      return []
    }

    const feature = match[1]

    if (row.mayImport.includes(EVERY_FEATURE)) {
      return []
    }

    const allowed = [feature, ...row.mayImport].join('|')

    return [
      {
        name: `${feature}-direction`,
        severity: 'error',
        comment: directionComment(feature, row.mayImport),
        from: { path: `^src/features/${feature}/` },
        to: { path: `^src/features/(?!(${allowed})/)` },
      },
    ]
  })
}

function routeServiceAllowlistPattern() {
  const listed = Object.keys(routeServiceAllowlist)

  if (listed.length === 0) {
    return '^$'
  }

  const routes = listed.map((route) => {
    const escaped = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

    return `src/app/api/${escaped}`
  })

  return `^(${routes.join('|')})$`
}

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Import cycles break module init order and hide design problems.',
      from: {},
      to: { circular: true, dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'core-is-pure',
      severity: 'error',
      comment: 'src/core imports only src/core and packages.',
      from: { path: '^src/core/' },
      to: { path: '^src/(server|features|lib|ui|app)/' },
    },
    {
      name: 'server-stays-server',
      severity: 'error',
      comment: 'src/server never imports UI or client helpers.',
      from: { path: '^src/server/' },
      to: { path: '^src/(features|ui|lib)/' },
    },
    {
      name: 'client-never-imports-server',
      severity: 'error',
      comment: 'Client code runs in the webview. It reaches the server only through routes.',
      from: { path: '^src/(features|ui|lib)/' },
      to: { path: '^src/server/' },
    },
    {
      name: 'ui-is-generic',
      severity: 'error',
      comment: 'src/ui and src/lib know nothing about features.',
      from: { path: '^src/(ui|lib)/' },
      to: { path: '^src/features/' },
    },
    {
      name: 'tauri-only-in-platform',
      severity: 'error',
      comment: 'Only the desktop platform bridge imports Tauri.',
      from: { pathNot: '^src/lib/platform/desktop\\.ts$' },
      to: { path: '@tauri-apps' },
    },
    {
      name: 'node-builtins-only-on-server',
      severity: 'error',
      comment: 'Client and core code run in the webview.',
      from: { path: '^src/(features|ui|lib|core)/' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'no-dev-deps-in-app',
      severity: 'error',
      comment:
        'ffmpeg-static is dev-only and loaded behind a NODE_ENV check (src/server/media/ffmpeg.ts).',
      from: { path: '^src/' },
      to: {
        dependencyTypes: ['npm-dev'],
        pathNot: 'node_modules/(@types/|ffmpeg-static/)',
      },
    },
    {
      name: 'feature-cycles',
      severity: 'error',
      comment: 'Two features importing each other. Move the shared part to core, lib or ui.',
      from: { path: '^src/features/([^/]+)/' },
      to: {
        path: '^src/features/([^/]+)/',
        pathNot: '^src/features/$1/',
        circular: true,
      },
    },
    ...featureDirectionRules(),
    {
      name: 'features-use-studio-file-input',
      severity: 'error',
      comment: 'One window file input. Features route files through the studio shell.',
      from: {
        path: '^src/features/(generator|media-picker|history|preview|player|settings|updates)/',
      },
      to: { path: '^src/features/media-input/' },
    },
    {
      name: 'only-app-composes-studio',
      severity: 'error',
      comment: 'Only the app shell composes the studio feature.',
      from: { pathNot: '^src/(features/studio|app)/' },
      to: { path: '^src/features/studio/' },
    },
    {
      name: 'repos-are-persistence',
      severity: 'error',
      comment: 'Repos only read and write storage.',
      from: { path: '^src/server/repos/' },
      to: { path: '^src/server/(jobs|services|providers|storage|media|secrets)/' },
    },
    {
      name: 'media-is-a-library',
      severity: 'error',
      comment: 'Media helpers serve jobs, services and providers, never the reverse.',
      from: { path: '^src/server/media/' },
      to: { path: '^src/server/(jobs|services|providers|storage|repos)/' },
    },
    {
      name: 'adapters-stay-adapters',
      severity: 'error',
      comment: 'Provider and storage adapters never import jobs, services or repos.',
      from: { path: '^src/server/(providers|storage)/' },
      to: { path: '^src/server/(jobs|services|repos)/' },
    },
    {
      name: 'routes-skip-adapter-internals',
      severity: 'error',
      comment: 'Routes call services, not provider or storage internals.',
      from: { path: '^src/app/' },
      to: { path: '^src/server/(providers|storage)/[^/]+/' },
    },
    {
      name: 'storage-skips-providers',
      severity: 'error',
      comment: 'Storage never depends on provider modules.',
      from: { path: '^src/server/storage/' },
      to: { path: '^src/server/providers/' },
    },
    {
      name: 'engine-modules-standalone',
      severity: 'error',
      comment:
        'Engine .mjs modules ship alone in engines/, so they import only packages, builtins or peers.',
      from: { path: '^src/server/tools/.*\\.mjs$' },
      to: { path: '^src/', pathNot: '^src/server/tools/' },
    },
    {
      name: 'sync-is-a-primitive',
      severity: 'error',
      comment:
        'sync and fs are primitives and import only each other, paths, global-state and errors.',
      from: { path: '^src/server/(sync|fs)/' },
      to: { path: '^src/server/(?!(sync|fs)/)(?!(paths|global-state|errors)\\.ts$)' },
    },
    {
      name: 'repos-and-fs-bottom',
      severity: 'error',
      comment:
        'repos and fs import only repos, fs, sync and the root leaves errors, global-state, mask-files, paths and tool-log.',
      from: { path: '^src/server/(repos|fs)/' },
      to: {
        path: '^src/server/(?!(repos|fs|sync)/)(?!(errors|global-state|mask-files|paths|tool-log)\\.ts$)',
      },
    },
    {
      name: 'providers-no-upward',
      severity: 'error',
      comment: 'Providers never import tools, jobs or services.',
      from: { path: '^src/server/providers/' },
      to: { path: '^src/server/(tools|jobs|services)/' },
    },
    {
      name: 'providers-no-local-media-lookup',
      severity: 'error',
      comment: 'Providers get prepared payloads. Jobs resolve uploads and masks before dispatch.',
      from: { path: '^src/server/providers/' },
      to: { path: '^src/server/uploads/' },
    },
    {
      name: 'tools-no-orchestration',
      severity: 'error',
      comment: 'Tools are kernels. Jobs and services call them, never the reverse.',
      from: { path: '^src/server/tools/' },
      to: { path: '^src/server/(jobs|services)/' },
    },
    {
      name: 'jobs-never-reach-services',
      severity: 'error',
      comment: 'Catches the detour through a helper that jobs-no-services cannot see.',
      from: { path: '^src/server/jobs/' },
      to: { path: '^src/server/services/', reachable: true },
    },
    {
      name: 'jobs-no-services',
      severity: 'error',
      comment: 'Jobs never import services. Services orchestrate jobs, not the reverse.',
      from: { path: '^src/server/jobs/' },
      to: { path: '^src/server/services/' },
    },
    {
      name: 'routes-call-services',
      severity: 'error',
      comment:
        'Routes call services and root helpers, not server sublayers. docs/route-service-allowlist.json holds paths relative to src/app/api for existing violators. Each route lists the imports it already had. tests/route-service-allowlist.test.ts rejects a new one, so the list can only shrink.',
      from: {
        path: '^src/app/api/.*route\\.ts$',
        pathNot: routeServiceAllowlistPattern(),
      },
      to: {
        path: '^src/server/(repos|fs|jobs|tools|providers|storage|remote|catalog|health|uploads|media|scene)/',
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '^(\\.next|src-tauri|docs|tests/fixtures)/' },
    // Include type-only imports. no-circular still skips them so type cycles stay legal.
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
}
