// SPDX-License-Identifier: Apache-2.0
import type { OpenApiV3_1 } from '@samchon/openapi';

import type { OpenApiActionOptions } from '../lib/controller/types';

type RegisteredDocumentedAction = {
  path: string;
  rest: string | undefined;
  options: {
    openapi?: OpenApiActionOptions;
    moleculer?: { visibility?: string };
  };
};

type OpenApiOperationParameter = NonNullable<
  OpenApiV3_1.IOperation['parameters']
>[number];

const REST_METHODS: Readonly<Record<string, OpenApiV3_1.Method>> = {
  GET: 'get',
  POST: 'post',
  DELETE: 'delete',
  PUT: 'put',
  PATCH: 'patch',
};

/**
 * Build OpenAPI paths from explicitly documented ApiController registrations.
 * This pure projection does not change action registrations or metadata.
 */
export function createOpenApiPaths(
  registeredActions: readonly RegisteredDocumentedAction[],
): Record<string, OpenApiV3_1.IPath> {
  const paths: Record<string, OpenApiV3_1.IPath> = {};
  const operationIds = new Set<string>();
  const operations = new Set<string>();
  const templatePaths = new Map<string, string>();

  for (const action of registeredActions) {
    const documentation = action.options.openapi;
    if (!documentation || documentation.enabled !== true || !action.rest) continue;

    const visibility = action.options.moleculer?.visibility;
    if (visibility !== undefined && visibility !== 'published') continue;

    const routeMatch = /^(\S+)\s+(\/.*)$/.exec(action.rest);
    if (!routeMatch) continue;

    const methodName = routeMatch[1];
    const route = routeMatch[2];
    if (!methodName || !route) continue;

    const method = REST_METHODS[methodName];
    if (!method) continue;

    normalizeOpenApiPath(route);

    const {
      enabled,
      path: publicPath,
      parameters: documentedParameters = [],
      summary,
      description,
      ...operationFields
    } = documentation;
    void enabled;

    const normalizedPath = normalizeOpenApiPath(publicPath);
    const operationId = action.path;
    const pathTemplate = normalizedPath.path.replace(/\{[^{}]+\}/g, '{}');
    const operationKey = `${method} ${pathTemplate}`;

    if (operationIds.has(operationId)) {
      throw new Error(`OpenAPI operationId collision for action '${operationId}'`);
    }
    if (operations.has(operationKey)) {
      throw new Error(
        `OpenAPI operation collision for ${methodName} ${normalizedPath.path}`,
      );
    }

    const existingPath = templatePaths.get(pathTemplate);
    if (existingPath && existingPath !== normalizedPath.path) {
      throw new Error(
        `OpenAPI path template parameter names must match for equivalent paths '${normalizedPath.path}'`,
      );
    }

    const pathParameterNames = new Set(normalizedPath.parameters);
    const existingPathParameters = new Set<string>();
    const parameters: OpenApiOperationParameter[] = [];

    for (const parameter of documentedParameters) {
      if ('$ref' in parameter) {
        if (pathParameterNames.size > 0) {
          throw new Error(
            `OpenAPI path parameters must be inline for action '${operationId}'`,
          );
        }
        parameters.push(parameter);
        continue;
      }

      if (parameter.in === 'path') {
        if (!parameter.name || !pathParameterNames.has(parameter.name)) {
          throw new Error(`OpenAPI path parameter is not present in path '${normalizedPath.path}'`);
        }
        if (existingPathParameters.has(parameter.name)) {
          throw new Error(
            `Duplicate OpenAPI path parameter '${parameter.name}' for action '${operationId}'`,
          );
        }
        existingPathParameters.add(parameter.name);
        parameters.push({ ...parameter, required: true });
        continue;
      }

      parameters.push(parameter);
    }

    for (const name of pathParameterNames) {
      if (existingPathParameters.has(name)) continue;
      parameters.push({
        name,
        in: 'path',
        required: true,
        schema: { type: 'string' },
      });
    }

    const operation: OpenApiV3_1.IOperation = {
      ...operationFields,
      operationId,
      summary,
      ...(description !== undefined && { description }),
      parameters,
    };

    paths[normalizedPath.path] = {
      ...paths[normalizedPath.path],
      [method]: operation,
    };
    operationIds.add(operationId);
    operations.add(operationKey);
    templatePaths.set(pathTemplate, normalizedPath.path);
  }

  return paths;
}

function normalizeOpenApiPath(path: string): { path: string; parameters: string[] } {
  if (!path.startsWith('/') || path.startsWith('//')) {
    throw new Error('OpenAPI path must be an absolute path');
  }

  const parameters = new Set<string>();
  const normalizedPath = path
    .split('/')
    .map((segment) => {
      if (segment.startsWith(':')) {
        const name = segment.slice(1);
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
          throw new Error(`Unsupported OpenAPI path template '${segment}'`);
        }
        parameters.add(name);
        return `{${name}}`;
      }

      if (segment.includes('{') || segment.includes('}')) {
        const match = /^\{([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(segment);
        if (!match?.[1]) {
          throw new Error(`Unsupported OpenAPI path template '${segment}'`);
        }
        parameters.add(match[1]);
        return segment;
      }

      if (/[?:*#\s]/.test(segment)) {
        throw new Error(`Unsupported OpenAPI path template '${segment}'`);
      }
      return segment;
    })
    .join('/');

  return { path: normalizedPath, parameters: [...parameters] };
}
