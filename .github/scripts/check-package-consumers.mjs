// SPDX-License-Identifier: Apache-2.0
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import semver from 'semver';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const registry = 'https://registry.npmjs.org';
const timeout = 120_000;
const publicRoots = ['@gertsai/api-core', '@gertsai/api-pubsub', '@gertsai/m9s-cache'];

function publicRegistryEnvironment(userConfigPath) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(?:NPM_TOKEN|NODE_AUTH_TOKEN|npm_config_.*)$/i.test(key)) {
      delete env[key];
    }
  }
  env.npm_config_userconfig = userConfigPath;
  env.npm_config_globalconfig = `${userConfigPath}.global`;
  env.npm_config_registry = registry;
  return env;
}

function run(command, args, cwd, extra = {}) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    timeout,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, npm_config_registry: registry, ...extra.env },
    ...extra,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed (${result.status ?? result.signal}) in ${cwd}\n${result.stdout ?? ''}${result.stderr ?? ''}`);
  }
  return result.stdout;
}

async function readManifest(packageDirectory) {
  return JSON.parse(await readFile(join(packageDirectory, 'package.json'), 'utf8'));
}

function isInternal(name) {
  return name.startsWith('@gertsai/');
}

/** Pack every public internal dependency reachable from the requested roots. */
async function collectClosure(rootDirectory) {
  const packages = new Map();
  const pending = [...publicRoots];
  while (pending.length > 0) {
    const name = pending.pop();
    if (packages.has(name)) continue;
    const directory = join(rootDirectory, 'packages', name.slice('@gertsai/'.length));
    const manifest = await readManifest(directory);
    if (manifest.name !== name || manifest.private === true) {
      throw new Error(`Expected public workspace package ${name} at ${directory}`);
    }
    packages.set(name, { directory, manifest });
    for (const dependencySet of [manifest.dependencies, manifest.optionalDependencies, manifest.peerDependencies]) {
      for (const dependency of Object.keys(dependencySet ?? {})) {
        if (isInternal(dependency)) pending.push(dependency);
      }
    }
  }
  return packages;
}

function packClosure(packages, packDirectory) {
  const tarballs = new Map();
  const packedManifests = new Map();
  for (const [name, entry] of packages) {
    const expected = `${name.slice('@gertsai/'.length)}-${entry.manifest.version}.tgz`;
    const tarball = join(packDirectory, expected);
    run('pnpm', ['--config.ignore-scripts=true', 'pack', '--out', tarball], entry.directory);
    const manifest = JSON.parse(run('tar', ['-xOf', tarball, 'package/package.json'], root));
    if (manifest.name !== name || manifest.version !== entry.manifest.version) {
      throw new Error(`Unexpected packed identity for ${name}`);
    }
    packedManifests.set(name, manifest);
    tarballs.set(name, tarball);
  }
  // File overrides isolate the registry; they must not relax published ranges.
  for (const [name, manifest] of packedManifests) {
    for (const set of [manifest.dependencies, manifest.optionalDependencies, manifest.peerDependencies]) {
      for (const [dependency, range] of Object.entries(set ?? {})) {
        if (!isInternal(dependency)) continue;
        const target = packedManifests.get(dependency);
        if (!target || typeof range !== 'string' || !semver.validRange(range)) {
          throw new Error(`Unresolved packed contract: ${name} -> ${dependency}@${range}`);
        }
        if (!semver.satisfies(target.version, range)) {
          throw new Error(`Incompatible packed contract: ${name} requires ${dependency}@${range}, packed ${target.version}`);
        }
      }
    }
  }
  return tarballs;
}

async function installConsumer(consumerDirectory, tarballs, pubsubVersion, userConfigPath) {
  const deps = Object.fromEntries([...tarballs].map(([name, tarball]) => [name, `file:${tarball}`]));
  deps['@google-cloud/pubsub'] = pubsubVersion;
  deps['@types/node'] = '^22.0.0';
  deps.moleculer = '^0.14.35';
  deps.ioredis = '^5.8.0';
  deps.typia = '^9.7.0';
  deps.typescript = '5.9.3';
  const overrides = Object.fromEntries([...tarballs].map(([name, tarball]) => [name, `file:${tarball}`]));
  const manifest = {
    name: 'installed-package-consumer',
    version: '1.0.0',
    packageManager: 'pnpm@10.29.2',
    private: true,
    type: 'module',
    dependencies: deps,
    pnpm: { overrides },
  };
  await writeFile(join(consumerDirectory, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const compilerOptions = {
    target: 'ES2022',
    strict: true,
    skipLibCheck: false,
    noEmit: true,
    types: ['node'],
  };
  await writeFile(join(consumerDirectory, 'tsconfig.nodenext.json'), JSON.stringify({
    compilerOptions: { ...compilerOptions, module: 'NodeNext', moduleResolution: 'NodeNext', esModuleInterop: true },
    files: ['consumer.mts', 'consumer.cts'],
  }, null, 2));
  await writeFile(join(consumerDirectory, 'tsconfig.bundler.json'), JSON.stringify({
    compilerOptions: { ...compilerOptions, module: 'ESNext', moduleResolution: 'Bundler' },
    files: ['consumer.bundler.ts'],
  }, null, 2));
  const sample = `import { createGcpLoggerStream as createNodeGcpLoggerStream } from '@gertsai/api-core/runtime/node';
import { createGcpLoggerStream as createMoleculerGcpLoggerStream } from '@gertsai/api-core/moleculer';
import { ApiController, createOpenApiPaths } from '@gertsai/api-core/moleculer';
import typia from 'typia';
import { PipelineRunner } from '@gertsai/api-core/pipeline';
import { CacheStore } from '@gertsai/m9s-cache';
import { RedisCacheDriver } from '@gertsai/m9s-cache/redis';
import { M9sCacheCacher } from '@gertsai/m9s-cache/moleculer';
import type { SubscriptionProcessingEvents } from '@gertsai/api-pubsub';
import { extractClientIp } from '@gertsai/api-core/contracts';
import type { IncomingMessage } from 'node:http';
import type { StatusError } from '@google-cloud/pubsub/build/src/message-stream.js';

type IsAny<T> = 0 extends (1 & T) ? true : false;
type Assert<T extends true> = T;
type Equal<Left, Right> =
  (<T>() => T extends Left ? 1 : 2) extends (<T>() => T extends Right ? 1 : 2)
    ? ((<T>() => T extends Right ? 1 : 2) extends (<T>() => T extends Left ? 1 : 2) ? true : false)
    : false;
type _Pipeline = Assert<IsAny<typeof PipelineRunner> extends false ? true : false>;
type _Cache = Assert<IsAny<typeof CacheStore> extends false ? true : false>;
type _Redis = Assert<IsAny<typeof RedisCacheDriver> extends false ? true : false>;
type _Cacher = Assert<IsAny<typeof M9sCacheCacher> extends false ? true : false>;
type CallbackError = Parameters<NonNullable<SubscriptionProcessingEvents['error']>>[0];
type _CallbackErrorIsNotAny = Assert<IsAny<CallbackError> extends false ? true : false>;
type _StatusErrorIsNotAny = Assert<IsAny<StatusError> extends false ? true : false>;
type _CallbackErrorMatchesStatusError = Assert<Equal<CallbackError, StatusError>>;

const nodeDescriptor = createNodeGcpLoggerStream();
const moleculerDescriptor = createMoleculerGcpLoggerStream();
const nodeStream: NodeJS.WritableStream = nodeDescriptor.stream;
const moleculerStream: NodeJS.WritableStream = moleculerDescriptor.stream;
const nodeLevel: typeof moleculerDescriptor.level = nodeDescriptor.level;
const moleculerLevel: typeof nodeDescriptor.level = moleculerDescriptor.level;
type _NodeStreamIsNotAny = Assert<IsAny<typeof nodeDescriptor.stream> extends false ? true : false>;
type _MoleculerStreamIsNotAny = Assert<IsAny<typeof moleculerDescriptor.stream> extends false ? true : false>;
type _NodeLevelIsNotAny = Assert<IsAny<typeof nodeDescriptor.level> extends false ? true : false>;
type _MoleculerLevelIsNotAny = Assert<IsAny<typeof moleculerDescriptor.level> extends false ? true : false>;
declare const request: IncomingMessage;
const clientIp: string = extractClientIp(request, {
  trustRealIp: false,
  trustForwardedFor: false,
});
const events: SubscriptionProcessingEvents = {
  error(error) {
    const callbackError: CallbackError = error;
    const statusError: StatusError = error;
    const callbackErrorFromStatus: CallbackError = statusError;
    const code: number = callbackError.code;
    const message: string = callbackError.message;
    void callbackErrorFromStatus;
    void code;
    void message;
  },
};
void nodeStream;
void moleculerStream;
void nodeLevel;
void moleculerLevel;
void clientIp;
void events;

function verifyOpenApiPaths(controller: ApiController<'v1', 'items'>): void {
  const registeredAction = controller.register('get', {
    auth: 'none',
    rest: 'GET /:id',
    params: typia.createValidate<{ id: string }>(),
    response: typia.createValidate<{ id: string }>(),
    handler: ({ respond, params }) => respond({ id: params.id }),
    openapi: {
      enabled: true,
      path: '/api/v1/items/{id}',
      summary: 'Read item',
      description: 'Read an item by ID.',
      responses: { '200': { description: 'OK' } },
    },
  });
  const paths = createOpenApiPaths([registeredAction]);
  void paths;
}

void verifyOpenApiPaths;
`;
  await writeFile(join(consumerDirectory, 'consumer.mts'), sample);
  await writeFile(join(consumerDirectory, 'consumer.cts'), sample);
  await writeFile(join(consumerDirectory, 'consumer.bundler.ts'), sample);

  const install = () => run('pnpm', ['install', '--prefer-offline', '--ignore-scripts', '--no-frozen-lockfile', '--registry', registry], consumerDirectory, {
    env: publicRegistryEnvironment(userConfigPath),
  });
  const check = (compiler) => {
    const tsc = join(consumerDirectory, 'node_modules', compiler, 'bin', 'tsc');
    for (const mode of ['nodenext', 'bundler']) {
      run(process.execPath, [tsc, '--project', `tsconfig.${mode}.json`], consumerDirectory);
    }
  };
  install();
  check('typescript');
  const smoke = `
    import { createRequire } from 'node:module';
    import { strictEqual } from 'node:assert';
    const require = createRequire(import.meta.url);
    for (const [entry, symbol] of Object.entries({
      '@gertsai/api-core/pipeline': 'PipelineRunner',
      '@gertsai/api-core/moleculer': 'ApiController',
      '@gertsai/api-core/runtime/node': 'createGcpLoggerStream',
      '@gertsai/api-core/contracts': 'extractClientIp',
      '@gertsai/api-pubsub': 'createSubscriberSchemaFragment',
      '@gertsai/m9s-cache': 'CacheStore',
      '@gertsai/m9s-cache/moleculer': 'M9sCacheCacher',
      '@gertsai/m9s-cache/redis': 'RedisCacheDriver',
    })) {
      strictEqual(typeof (await import(entry))[symbol], 'function', entry + ' import');
      strictEqual(typeof require(entry)[symbol], 'function', entry + ' require');
    }
  `;
  run(process.execPath, ['--input-type=module', '--eval', smoke], consumerDirectory);

  // Typia 9 still needs the JS compiler. Only the native check needs the
  // upstream JSDoc correction (TS8023); leave the 5.9 install untouched.
  deps['@typescript/native'] = 'npm:typescript@7.0.2';
  const dateVersion = pubsubVersion === '4.0.0' ? '3.0.1' : '4.0.0';
  await writeFile(join(consumerDirectory, 'precise-date.patch'),
    await readFile(join(root, '.github/scripts/precise-date-ts7.patch')));
  manifest.pnpm.patchedDependencies = { [`@google-cloud/precise-date@${dateVersion}`]: 'precise-date.patch' };
  await writeFile(join(consumerDirectory, 'package.json'), JSON.stringify(manifest, null, 2));
  install();
  check('@typescript/native');
  console.log(`Pub/Sub ${pubsubVersion}: ESM/CJS, TS 5.9 stock, TS 7 with precise-date ${dateVersion} JSDoc patch passed`);
}

async function main() {
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'gertsai-package-consumers-'));
  try {
    const packDirectory = join(temporaryRoot, 'packs');
    const userConfigPath = join(temporaryRoot, 'npmrc');
    await mkdir(packDirectory);
    await writeFile(userConfigPath, `registry=${registry}\n@gertsai:registry=${registry}\n`);
    await writeFile(`${userConfigPath}.global`, '\n');
    const packages = await collectClosure(root);
    const tarballs = packClosure(packages, packDirectory);
    for (const version of ['4.0.0', '4.11.0']) {
      const consumerDirectory = join(temporaryRoot, `consumer-${version}`);
      await mkdir(consumerDirectory);
      await installConsumer(consumerDirectory, tarballs, version, userConfigPath);
    }
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
