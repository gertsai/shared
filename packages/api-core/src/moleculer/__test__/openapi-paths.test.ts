// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import typia from 'typia';

import {
  ApiController,
  createOpenApiPaths,
  createOpenApiService,
  type OpenApiActionOptions,
  type RestConfig,
  type RestMethod,
} from '..';

type TestController = ApiController<'v1', 'docs'>;

function makeController(): TestController {
  return new ApiController({ version: 'v1', name: 'docs' });
}

function registerAction(
  controller: TestController,
  name: string,
  options: {
    rest?: RestConfig<RestMethod, string>;
    openapi?: OpenApiActionOptions;
    visibility?: 'published' | 'public' | 'protected' | 'private';
  } = {},
) {
  return controller.register(name, {
    auth: 'none',
    ...(options.rest !== undefined && { rest: options.rest }),
    ...(options.openapi !== undefined && { openapi: options.openapi }),
    ...(options.visibility !== undefined && {
      moleculer: { visibility: options.visibility },
    }),
    params: typia.createValidate<Record<string, never>>(),
    response: typia.createValidate<{ ok: boolean }>(),
    handler({ respond }) {
      return respond({ ok: true });
    },
  });
}

const documented = (
  summary: string,
  path: string,
): Extract<OpenApiActionOptions, { enabled: true }> => ({
  enabled: true,
  path,
  summary,
  responses: { '200': { description: 'Successful response' } },
});

describe('createOpenApiPaths', () => {
  it('projects registered string and object REST routes to explicit public paths', () => {
    const controller = makeController();
    const getById = registerAction(controller, 'getById', {
      rest: 'GET /:id',
      openapi: {
        ...documented('Get one document', '/api/v1/docs/{id}'),
        description: 'Lookup by id',
      },
    });
    const create = registerAction(controller, 'create', {
      rest: { method: 'POST', path: '/items' },
      openapi: documented('Create a document', '/api/v1/docs/items'),
    });

    const paths = createOpenApiPaths([getById, create]);
    expect(paths).toEqual({
      '/api/v1/docs/{id}': {
        get: {
          operationId: 'v1.docs.getById',
          summary: 'Get one document',
          description: 'Lookup by id',
          responses: { '200': { description: 'Successful response' } },
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          ],
        },
      },
      '/api/v1/docs/items': {
        post: {
          operationId: 'v1.docs.create',
          summary: 'Create a document',
          responses: { '200': { description: 'Successful response' } },
          parameters: [],
        },
      },
    });

    const schema = {
      openapi: '3.1.0',
      info: { title: 'Docs API', version: '1.0.0' },
      paths,
    } satisfies Parameters<typeof createOpenApiService>[0];
    const service = createOpenApiService(schema);
    const localAction = service.actions?.['schema.local'];

    if (
      !localAction ||
      typeof localAction !== 'object' ||
      !('handler' in localAction) ||
      typeof localAction.handler !== 'function'
    ) {
      throw new Error('Expected schema.local to be a Moleculer action schema');
    }

    expect(Reflect.apply(localAction.handler, {}, [{}])).toBe(schema);
  });

  it('does not mutate metadata and forces inline path parameters to required', () => {
    const controller = makeController();
    const openapi: Extract<OpenApiActionOptions, { enabled: true }> = {
      ...documented('Get one document', '/api/v1/docs/:id'),
      parameters: [
        { name: 'id', in: 'path', schema: { type: 'string' } },
      ],
    };
    const action = registerAction(controller, 'getById', {
      rest: 'GET /:id',
      openapi,
    });
    const before = structuredClone(action.options.openapi);

    const paths = createOpenApiPaths([action]);

    expect(paths['/api/v1/docs/{id}']?.get?.parameters).toEqual([
      { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
    ]);
    expect(action.options.openapi).toEqual(before);
    expect(action.options.openapi).toBe(openapi);
    expect(openapi.parameters).toHaveLength(1);
  });

  it('skips disabled, undocumented, non-REST, unpublished and private actions', () => {
    const controller = makeController();
    const actions = [
      registerAction(controller, 'disabled', {
        rest: 'GET /disabled',
        openapi: { enabled: false },
      }),
      registerAction(controller, 'undocumented', { rest: 'GET /undocumented' }),
      registerAction(controller, 'nonRest', {
        openapi: documented('No route', '/api/v1/docs/non-rest'),
      }),
      registerAction(controller, 'protected', {
        rest: 'GET /protected',
        openapi: documented('Internal route', '/api/v1/docs/protected'),
        visibility: 'protected',
      }),
      registerAction(controller, 'private', {
        rest: 'GET /private',
        openapi: documented('Private route', '/api/v1/docs/private'),
        visibility: 'private',
      }),
      registerAction(controller, 'public', {
        rest: 'GET /public',
        openapi: documented('Broker-only route', '/api/v1/docs/public'),
        visibility: 'public',
      }),
    ];

    expect(createOpenApiPaths(actions)).toEqual({});
  });

  it('rejects duplicate inline path parameters', () => {
    const controller = makeController();
    const duplicateParameter = registerAction(controller, 'duplicateParameter', {
      rest: 'GET /:id',
      openapi: {
        ...documented('Duplicate path parameter', '/api/v1/items/{id}'),
        parameters: [
          { name: 'id', in: 'path', schema: { type: 'string' } },
          { name: 'id', in: 'path', schema: { type: 'string' } },
        ],
      },
    });

    expect(() => createOpenApiPaths([duplicateParameter])).toThrow(
      "Duplicate OpenAPI path parameter 'id'",
    );
  });

  it('rejects equivalent path templates with different parameter names across methods', () => {
    const controller = makeController();
    const getById = registerAction(controller, 'getById', {
      rest: 'GET /:id',
      openapi: documented('Get item', '/api/v1/items/{id}'),
    });
    const deleteByName = registerAction(controller, 'deleteByName', {
      rest: 'DELETE /:name',
      openapi: documented('Delete item', '/api/v1/items/{name}'),
    });

    expect(() => createOpenApiPaths([getById, deleteByName])).toThrow(
      'OpenAPI path template parameter names must match for equivalent paths',
    );
  });

  it('allows different methods on the same path template', () => {
    const controller = makeController();
    const getById = registerAction(controller, 'getById', {
      rest: 'GET /:id',
      openapi: documented('Get item', '/api/v1/items/{id}'),
    });
    const deleteById = registerAction(controller, 'deleteById', {
      rest: 'DELETE /:id',
      openapi: documented('Delete item', '/api/v1/items/{id}'),
    });

    expect(createOpenApiPaths([getById, deleteById])).toEqual({
      '/api/v1/items/{id}': {
        get: {
          operationId: 'v1.docs.getById',
          summary: 'Get item',
          responses: { '200': { description: 'Successful response' } },
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          ],
        },
        delete: {
          operationId: 'v1.docs.deleteById',
          summary: 'Delete item',
          responses: { '200': { description: 'Successful response' } },
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          ],
        },
      },
    });
  });

  it('rejects duplicate operation IDs and method/path collisions with different parameters', () => {
    const controller = makeController();
    const first = registerAction(controller, 'first', {
      rest: 'GET /:id',
      openapi: documented('First', '/api/v1/items/{id}'),
    });
    const second = registerAction(controller, 'second', {
      rest: 'GET /:name',
      openapi: documented('Second', '/api/v1/items/{name}'),
    });

    expect(() => createOpenApiPaths([first, second])).toThrow(
      'OpenAPI operation collision for GET /api/v1/items/{name}',
    );
    expect(() => createOpenApiPaths([first, { ...second, path: first.path }])).toThrow(
      `OpenAPI operationId collision for action '${first.path}'`,
    );
  });

  it('rejects unsupported public path templates and unresolved parameter references', () => {
    const controller = makeController();
    const optional = registerAction(controller, 'optional', {
      rest: 'GET /:id',
      openapi: documented('Optional path', '/api/v1/items/:id?'),
    });
    expect(() => createOpenApiPaths([optional])).toThrow('Unsupported OpenAPI path template');

    const numericParameter = registerAction(controller, 'numericParameter', {
      rest: 'GET /:id',
      openapi: documented('Invalid numeric parameter', '/api/v1/items/:1'),
    });
    expect(() => createOpenApiPaths([numericParameter])).toThrow(
      'Unsupported OpenAPI path template',
    );

    const referenced = registerAction(controller, 'referenced', {
      rest: 'GET /:id',
      openapi: {
        ...documented('Referenced path parameter', '/api/v1/items/{id}'),
        parameters: [{ $ref: '#/components/parameters/itemId' }],
      },
    });
    expect(() => createOpenApiPaths([referenced])).toThrow(
      'OpenAPI path parameters must be inline',
    );
  });
});
