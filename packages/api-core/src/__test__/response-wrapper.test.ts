/**
 * Response Wrapper Tests
 *
 * Tests for RFC-030 response transformation in envelope/response-wrapper.ts.
 */

import { describe, it, expect } from 'vitest';
import type { Context } from 'moleculer';
import type { GatewayResponse, IncomingRequest } from 'moleculer-web';
import { parseHttpProblemDetails } from '@gertsai/errors/http';
import pjson from '../../package.json';
import { APIError } from '../lib/error';
import { createApiService } from '../moleculer/apiGateService.template';
import {
  detectObjectType,
  getIdPrefix,
  wrapSuccessResponse,
  wrapErrorResponse,
  buildResponsePayload,
} from '@gertsai/api-envelope';
import { OrchestraApiResponse } from '../lib/apiResponse/OrchestraApiResponse.class';
import { ResponseCode } from '../lib/apiResponse/types';

// ============================================================================
// Mock Context
// ============================================================================

function createMockContext(meta: Record<string, unknown> = {}): Context {
  return {
    id: 'test-context-id',
    nodeID: 'test-node',
    meta: {
      tenantId: 'test-tenant',
      ...meta,
    },
  } as unknown as Context;
}

// ============================================================================
// detectObjectType Tests
// ============================================================================

describe('detectObjectType', () => {
  describe('Array Detection', () => {
    it('should detect entity list from path', () => {
      expect(detectObjectType([], '/api/v1/entities')).toBe('entity.list');
    });

    it('should detect relationship list from path', () => {
      expect(detectObjectType([], '/api/v1/relationships')).toBe('relationship.list');
    });

    it('should detect community list from path', () => {
      expect(detectObjectType([], '/api/v1/communities')).toBe('community.list');
    });

    it('should detect chunk list from path', () => {
      expect(detectObjectType([], '/api/v1/chunks')).toBe('chunk.list');
    });

    it('should default to list for unknown array path', () => {
      expect(detectObjectType([], '/api/v1/unknown')).toBe('list');
    });
  });

  describe('Object Type Detection', () => {
    it('should detect query result', () => {
      expect(detectObjectType({ answer: 'Test', sources: [] })).toBe('query.result');
    });

    it('should detect query analysis', () => {
      expect(detectObjectType({ category: 'factual', recommendedMode: 'local' })).toBe(
        'query.analysis',
      );
    });

    it('should detect entity', () => {
      expect(detectObjectType({ type: 'Person', name: 'John' })).toBe('entity');
    });

    it('should detect relationship', () => {
      expect(detectObjectType({ sourceId: '1', targetId: '2' })).toBe('relationship');
    });

    it('should detect community', () => {
      expect(detectObjectType({ memberCount: 10, level: 1 })).toBe('community');
    });

    it('should detect job status', () => {
      expect(detectObjectType({ jobId: 'job-1', status: 'running' })).toBe('job.status');
    });

    it('should detect stats', () => {
      expect(detectObjectType({ entities: 100, relationships: 200 })).toBe('stats');
    });

    it('should detect health', () => {
      expect(detectObjectType({ status: 'ok', uptime: 1000 })).toBe('health');
      expect(detectObjectType({ status: 'ok', healthy: true })).toBe('health');
    });

    it('should detect graph export', () => {
      expect(detectObjectType({ format: 'json', stats: {} })).toBe('graph.export');
    });
  });

  describe('Path-Based Detection', () => {
    it('should detect query from path', () => {
      expect(detectObjectType({}, '/api/v1/query')).toBe('query.result');
    });

    it('should detect ingest job from path', () => {
      expect(detectObjectType({}, '/api/v1/ingest/file')).toBe('job');
    });

    it('should detect scheduler from path', () => {
      expect(detectObjectType({}, '/api/v1/scheduler/status')).toBe('scheduler.status');
    });

    it('should detect vector from path', () => {
      expect(detectObjectType({}, '/api/v1/vector/search')).toBe('vector.search');
    });
  });
});

// ============================================================================
// getIdPrefix Tests
// ============================================================================

describe('getIdPrefix', () => {
  it('should return correct prefix for query types', () => {
    expect(getIdPrefix('query.result')).toBe('qry');
    expect(getIdPrefix('query.analysis')).toBe('qry');
    expect(getIdPrefix('vector.search')).toBe('qry');
  });

  it('should return correct prefix for entity types', () => {
    expect(getIdPrefix('entity')).toBe('ent');
    expect(getIdPrefix('entity.list')).toBe('lst');
  });

  it('should return correct prefix for relationship types', () => {
    expect(getIdPrefix('relationship')).toBe('rel');
    expect(getIdPrefix('relationship.list')).toBe('lst');
  });

  it('should return correct prefix for community types', () => {
    expect(getIdPrefix('community')).toBe('com');
    expect(getIdPrefix('community.list')).toBe('lst');
  });

  it('should return correct prefix for document types', () => {
    expect(getIdPrefix('document')).toBe('doc');
    expect(getIdPrefix('chunk')).toBe('chk');
  });

  it('should return correct prefix for job types', () => {
    expect(getIdPrefix('job')).toBe('job');
    expect(getIdPrefix('job.status')).toBe('job');
    expect(getIdPrefix('scheduler.status')).toBe('job');
  });

  it('should return correct prefix for system types', () => {
    expect(getIdPrefix('health')).toBe('sys');
    expect(getIdPrefix('stats')).toBe('sys');
  });

  it('should return lst for unknown types', () => {
    expect(getIdPrefix('unknown' as any)).toBe('lst');
  });
});

// ============================================================================
// wrapSuccessResponse Tests
// ============================================================================

describe('wrapSuccessResponse', () => {
  it('should wrap successful response', () => {
    const ctx = createMockContext();
    const orchResponse = new OrchestraApiResponse(ResponseCode.SUCCESS, {
      answer: 'Test answer',
      sources: [],
    });

    const result = wrapSuccessResponse({
      ctx,
      orchResponse,
      path: '/api/v1/query',
    });

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ answer: 'Test answer', sources: [] });
    expect(result.object).toBe('query.result');
    expect(result.tenant_id).toBe('test-tenant');
    expect(result.id).toMatch(/^qry_[a-zA-Z0-9]{12,}$/);
    expect(result.created).toBeTypeOf('number');
  });

  it('should include usage info when present', () => {
    const ctx = createMockContext();
    const orchResponse = new OrchestraApiResponse(ResponseCode.SUCCESS, {
      answer: 'Test',
      sources: [],
      usage: {
        prompt_tokens: 100,
        completion_tokens: 50,
        total_tokens: 150,
      },
    });

    const result = wrapSuccessResponse({
      ctx,
      orchResponse,
    });

    expect(result.usage).toBeDefined();
    expect(result.usage?.prompt_tokens).toBe(100);
    expect(result.usage?.completion_tokens).toBe(50);
    expect(result.usage?.total_tokens).toBe(150);
  });

  it('should include trace ID when present in meta', () => {
    const ctx = createMockContext({ traceId: 'trace-123' });
    const orchResponse = new OrchestraApiResponse(ResponseCode.SUCCESS, {});

    const result = wrapSuccessResponse({
      ctx,
      orchResponse,
    });

    expect(result.trace_id).toBe('trace-123');
  });

  it('should include legacy fields', () => {
    const ctx = createMockContext();
    const orchResponse = new OrchestraApiResponse(ResponseCode.SUCCESS, {});

    const result = wrapSuccessResponse({
      ctx,
      orchResponse,
      packageJson: { name: '@example/test', version: '1.0.0' },
      nodeName: 'test-node',
    });

    expect(result._legacy).toBeDefined();
    expect(result._legacy.tracking_id).toBe('test-context-id');
    expect(result._legacy.app).toEqual({
      name: 'test-node',
      node_id: 'test-node',
      package: '@example/test',
      version: '1.0.0',
    });
  });

  it('should use default tenant when not in meta', () => {
    const ctx = createMockContext({});
    (ctx.meta as Record<string, unknown>).tenantId = undefined;
    const orchResponse = new OrchestraApiResponse(ResponseCode.SUCCESS, {});

    const result = wrapSuccessResponse({
      ctx,
      orchResponse,
    });

    expect(result.tenant_id).toBe('default');
  });
});

// ============================================================================
// wrapErrorResponse Tests
// ============================================================================

describe('wrapErrorResponse (RFC 9457 ProblemDetails)', () => {
  // Wave 14.6 (PRD-054 / EVID-057 §Error Envelope — FINAL): `wrapErrorResponse`
  // now produces canonical RFC 9457 `ProblemDetails` (per ADR-006 §A1.5). The
  // RFC-030 hybrid envelope's taxonomy-specific extras (`type`, `code`,
  // `retryable`, `retry_after`, `stage`, `tenant_id`, `requestId`, `timestamp`)
  // live in `details` per RFC 9457 §3.2 ("extension members"). `correlationId`
  // replaces `trace_id`.

  it('should wrap error response as ProblemDetails', () => {
    const ctx = createMockContext({ requestId: 'req_from_ctx' });
    const orchResponse = new OrchestraApiResponse(
      ResponseCode.NOT_FOUND,
      {},
      { message: 'Resource not found' },
    );

    const result = wrapErrorResponse({
      ctx,
      orchResponse,
      path: '/api/v1/entity/123',
    });

    expect(result.status).toBe(404);
    expect(result.title).toBe('Resource not found');
    expect(result.detail).toBe('Resource not found');
    expect(result.type).toBe('urn:gertsai:errors:not-found');
    expect(result.details?.type).toBe('not_found_error');
    expect(result.details?.requestId).toBe('req_from_ctx');
    expect(result.details?.timestamp).toBeDefined();
  });

  it('should map response codes to ProblemDetails URN types', () => {
    const ctx = createMockContext();

    // 400 -> validation bucket
    const badRequest = new OrchestraApiResponse(ResponseCode.BAD_REQUEST, {});
    const badRequestResult = wrapErrorResponse({ ctx, orchResponse: badRequest });
    expect(badRequestResult.type).toBe('urn:gertsai:errors:validation');
    expect(badRequestResult.details?.type).toBe('bad_request_error');

    // 401 -> unauthenticated bucket
    const unauthorized = new OrchestraApiResponse(ResponseCode.NOT_AUTHORIZED, {});
    const unauthorizedResult = wrapErrorResponse({ ctx, orchResponse: unauthorized });
    expect(unauthorizedResult.type).toBe('urn:gertsai:errors:unauthenticated');
    expect(unauthorizedResult.details?.type).toBe('authentication_error');

    // 403 -> permission bucket
    const forbidden = new OrchestraApiResponse(ResponseCode.FORBIDDEN, {});
    const forbiddenResult = wrapErrorResponse({ ctx, orchResponse: forbidden });
    expect(forbiddenResult.type).toBe('urn:gertsai:errors:permission');
    expect(forbiddenResult.details?.type).toBe('permission_error');

    // 429 -> rate-limit bucket
    const rateLimit = new OrchestraApiResponse(ResponseCode.TOO_MANY_REQUESTS, {});
    const rateLimitResult = wrapErrorResponse({ ctx, orchResponse: rateLimit });
    expect(rateLimitResult.type).toBe('urn:gertsai:errors:rate-limit');
    expect(rateLimitResult.details?.type).toBe('rate_limit_error');

    // 500 -> server bucket
    const internal = new OrchestraApiResponse(ResponseCode.INTERNAL_ERROR, {});
    const internalResult = wrapErrorResponse({ ctx, orchResponse: internal });
    expect(internalResult.type).toBe('urn:gertsai:errors:server');
    expect(internalResult.details?.type).toBe('server_error');
  });

  it('should map auth response codes to domain error codes in details', () => {
    const ctx = createMockContext();

    const missingApiKey = new OrchestraApiResponse(ResponseCode.NOT_AUTHORIZED, {});
    expect(wrapErrorResponse({ ctx, orchResponse: missingApiKey }).details?.code).toBe(
      'MISSING_API_KEY',
    );

    const invalidApiKey = new OrchestraApiResponse(ResponseCode.NOT_AUTHORIZED__TOKEN_INVALID, {});
    expect(wrapErrorResponse({ ctx, orchResponse: invalidApiKey }).details?.code).toBe(
      'INVALID_API_KEY',
    );

    const insufficientScope = new OrchestraApiResponse(ResponseCode.INSUFFICIENT_SCOPE, {});
    expect(wrapErrorResponse({ ctx, orchResponse: insufficientScope }).details?.code).toBe(
      'INSUFFICIENT_SCOPE',
    );
  });

  it('preserves the wire status, classification and retry contract for every error code', () => {
    const expectations: ReadonlyArray<{
      codes: ReadonlyArray<ResponseCode>;
      type: string;
      urn: string;
      errorCode: string;
      retryable: boolean;
    }> = [
      { codes: [ResponseCode.BAD_REQUEST], type: 'bad_request_error', urn: 'validation', errorCode: 'INVALID_PARAMS', retryable: false },
      { codes: [ResponseCode.BAD_REQUEST__INVALID_PARAMS], type: 'validation_error', urn: 'validation', errorCode: 'INVALID_PARAMS', retryable: false },
      { codes: [ResponseCode.BAD_REQUEST__INVALID_RESPONSE, ResponseCode.UNPROCESSABLE_ENTITY], type: 'validation_error', urn: 'validation', errorCode: 'VALIDATION_ERROR', retryable: false },
      { codes: [ResponseCode.NOT_AUTHORIZED], type: 'authentication_error', urn: 'unauthenticated', errorCode: 'MISSING_API_KEY', retryable: false },
      { codes: [ResponseCode.NOT_AUTHORIZED__TOKEN_INVALID], type: 'authentication_error', urn: 'unauthenticated', errorCode: 'INVALID_API_KEY', retryable: false },
      { codes: [ResponseCode.NOT_AUTHORIZED__TOKEN_EXPIRED], type: 'authentication_error', urn: 'unauthenticated', errorCode: 'EXPIRED_API_KEY', retryable: true },
      { codes: [ResponseCode.NOT_AUTHORIZED__USER_NOT_FOUND], type: 'authentication_error', urn: 'unauthenticated', errorCode: 'TENANT_NOT_FOUND', retryable: false },
      { codes: [ResponseCode.NOT_AUTHORIZED__USER_INACTIVE, ResponseCode.PROXY_AUTHENTICATION_REQUIRED, ResponseCode.UNAUTHORIZED_REQUEST], type: 'authentication_error', urn: 'unauthenticated', errorCode: 'OPERATION_FAILED', retryable: false },
      { codes: [ResponseCode.FORBIDDEN, ResponseCode.FORBIDDEN__INSUFFICIENT_RIGHTS, ResponseCode.INSUFFICIENT_SCOPE], type: 'permission_error', urn: 'permission', errorCode: 'INSUFFICIENT_SCOPE', retryable: false },
      { codes: [ResponseCode.UNAVAILABLE_FOR_LEGAL_REASONS], type: 'permission_error', urn: 'permission', errorCode: 'OPERATION_FAILED', retryable: false },
      { codes: [ResponseCode.NOT_FOUND, ResponseCode.NOT_FOUND__ACTION_NOT_FOUND], type: 'not_found_error', urn: 'not-found', errorCode: 'ENTITY_NOT_FOUND', retryable: false },
      { codes: [ResponseCode.GONE], type: 'not_found_error', urn: 'not-found', errorCode: 'OPERATION_FAILED', retryable: false },
      { codes: [ResponseCode.CONFLICT, ResponseCode.PRECONDITION_FAILED], type: 'conflict_error', urn: 'conflict', errorCode: 'CONFLICT', retryable: false },
      { codes: [ResponseCode.REQUEST_TIMEOUT, ResponseCode.GATEWAY_TIMEOUT], type: 'timeout_error', urn: 'timeout', errorCode: 'TIMEOUT_ERROR', retryable: true },
      { codes: [ResponseCode.TOO_MANY_REQUESTS], type: 'rate_limit_error', urn: 'rate-limit', errorCode: 'RATE_LIMIT_EXCEEDED', retryable: true },
      { codes: [ResponseCode.SERVICE_UNAVAILABLE, ResponseCode.SERVER_ERROR], type: 'service_unavailable', urn: 'server', errorCode: 'SERVICE_UNAVAILABLE', retryable: true },
      { codes: [ResponseCode.INTERNAL_ERROR, ResponseCode.BAD_GATEWAY], type: 'server_error', urn: 'server', errorCode: 'INTERNAL_ERROR', retryable: true },
      { codes: [ResponseCode.PAYMENT_REQUIRED], type: 'bad_request_error', urn: 'validation', errorCode: 'OPERATION_FAILED', retryable: true },
      {
        codes: [
          ResponseCode.METHOD_NOT_ALLOWED,
          ResponseCode.NOT_ACCEPTABLE, ResponseCode.LENGTH_REQUIRED,
          ResponseCode.PAYLOAD_TOO_LARGE, ResponseCode.URI_TOO_LONG,
          ResponseCode.UNSUPPORTED_MEDIA_TYPE, ResponseCode.RANGE_NOT_SATISFIABLE,
          ResponseCode.EXPECTATION_FAILED, ResponseCode.IM_A_TEAPOT,
          ResponseCode.MISDIRECTED_REQUEST, ResponseCode.LOCKED,
          ResponseCode.FAILED_DEPENDENCY, ResponseCode.TOO_EARLY,
          ResponseCode.UPGRADE_REQUIRED, ResponseCode.PRECONDITION_REQUIRED,
          ResponseCode.REQUEST_HEADER_FIELDS_TOO_LARGE, ResponseCode.ACCESS_DENIED,
          ResponseCode.INVALID_CLIENT, ResponseCode.INVALID_GRANT,
          ResponseCode.INVALID_REQUEST, ResponseCode.INVALID_SCOPE,
          ResponseCode.INVALID_TOKEN, ResponseCode.REVOKED_TOKEN,
          ResponseCode.UNAUTHORIZED_CLIENT, ResponseCode.UNSUPPORTED_GRANT_TYPE,
          ResponseCode.UNSUPPORTED_RESPONSE_TYPE,
        ],
        type: 'bad_request_error', urn: 'validation',
        errorCode: 'OPERATION_FAILED', retryable: false,
      },
      {
        codes: [
          ResponseCode.NOT_IMPLEMENTED, ResponseCode.HTTP_VERSION_NOT_SUPPORTED,
          ResponseCode.VARIANT_ALSO_NEGOTIATES, ResponseCode.INSUFFICIENT_STORAGE,
          ResponseCode.LOOP_DETECTED, ResponseCode.NOT_EXTENDED,
          ResponseCode.NETWORK_AUTHENTICATION_REQUIRED, ResponseCode.INVALID_ARGUMENT,
        ],
        type: 'server_error', urn: 'server',
        errorCode: 'INTERNAL_ERROR', retryable: false,
      },
    ];
    const covered = new Set<ResponseCode>();
    for (const expected of expectations) {
      for (const code of expected.codes) {
        const response = new OrchestraApiResponse(code, {});
        const wrapped = wrapErrorResponse({ ctx: createMockContext(), orchResponse: response });
        const status = Number(code.slice(0, 3));
        expect(wrapped.status, code).toBe(status);
        expect(wrapped.type, code).toBe(`urn:gertsai:errors:${expected.urn}`);
        expect(wrapped.details, code).toMatchObject({
          type: expected.type,
          code: expected.errorCode,
          retryable: expected.retryable,
        });
        expect(wrapped._legacy.http_code, code).toBe(status);
        covered.add(code);
      }
    }
    expect(covered).toEqual(new Set(
      Object.values(ResponseCode).filter((code) => Number(code.slice(0, 3)) >= 400),
    ));
  });

  it('uses status fallback for unknown hierarchical and inherited response-code names', () => {
    const ctx = createMockContext();

    for (const code of ['400/bad_request/unknown', 'toString', 'constructor']) {
      const response = new OrchestraApiResponse(
        ResponseCode.UNPROCESSABLE_ENTITY,
        {},
        { code, http_code: 422 },
      );
      const wrapped = wrapErrorResponse({ ctx, orchResponse: response });

      expect(wrapped.status, code).toBe(422);
      expect(wrapped.details?.type, code).toBe('validation_error');
      expect(wrapped.details?.code, code).toBe('VALIDATION_ERROR');
    }
  });

  it('keeps a valid status when optional retryability metadata is malformed', () => {
    const response = new OrchestraApiResponse(ResponseCode.NOT_FOUND, {}, {
      retryable: 'invalid',
    });

    const wrapped = wrapErrorResponse({
      ctx: createMockContext(),
      orchResponse: response,
    });

    expect(wrapped.status).toBe(404);
    expect(wrapped.details?.type).toBe('not_found_error');
    expect(wrapped.details?.retryable).toBe(false);
  });

  it('classifies generic client errors without claiming an internal failure', () => {
    const ctx = createMockContext();
    const response = new OrchestraApiResponse(ResponseCode.BAD_REQUEST, {}, {
      code: '418/custom',
      http_code: 418,
    });

    const wrapped = wrapErrorResponse({ ctx, orchResponse: response });

    expect(wrapped.status).toBe(418);
    expect(wrapped.details?.type).toBe('bad_request_error');
    expect(wrapped.details?.code).toBe('OPERATION_FAILED');
    expect(wrapped.details?.retryable).toBe(false);
  });

  it('uses status categories and preserves explicit retryability metadata', () => {
    const ctx = createMockContext();
    const timeout = new OrchestraApiResponse(ResponseCode.REQUEST_TIMEOUT, {}, {
      code: '408/custom',
    });
    const notRetryableLimit = new OrchestraApiResponse(ResponseCode.TOO_MANY_REQUESTS, {}, {
      retryable: false,
    });
    const retryableBadRequest = new OrchestraApiResponse(ResponseCode.BAD_REQUEST, {}, {
      retryable: true,
    });

    const unavailable = new OrchestraApiResponse(ResponseCode.INTERNAL_ERROR, {}, {
      code: '503/custom',
      http_code: 503,
    });
    const timeoutResult = wrapErrorResponse({ ctx, orchResponse: timeout });
    expect(timeoutResult.status).toBe(408);
    expect(timeoutResult.details?.type).toBe('timeout_error');
    expect(timeoutResult.details?.code).toBe('TIMEOUT_ERROR');
    const unavailableResult = wrapErrorResponse({ ctx, orchResponse: unavailable });
    expect(unavailableResult.status).toBe(503);
    expect(unavailableResult.details?.type).toBe('service_unavailable');
    expect(unavailableResult.details?.code).toBe('SERVICE_UNAVAILABLE');
    expect(unavailableResult.details?.retryable).toBe(true);
    expect(timeoutResult.details?.retryable).toBe(true);

    const limitResult = wrapErrorResponse({ ctx, orchResponse: notRetryableLimit });
    expect(limitResult.details?.retryable).toBe(false);
    expect(limitResult.details?.retryAfter).toBeUndefined();
    expect(
      wrapErrorResponse({ ctx, orchResponse: retryableBadRequest }).details?.retryable,
    ).toBe(true);
  });

  it.each([100, 200, 204, 302, 399, 600, Number.NaN, Number.POSITIVE_INFINITY])(
    'falls back to status 500 for non-error or invalid HTTP status %s',
    (httpCode) => {
      const ctx = createMockContext();
      const response = new OrchestraApiResponse(ResponseCode.INTERNAL_ERROR, {}, {
        http_code: httpCode,
      });
      const wrapped = wrapErrorResponse({ ctx, orchResponse: response });
      expect(wrapped.status).toBe(500);
      expect(wrapped.details?.type).toBe('server_error');
      expect(wrapped.details?.code).toBe('INTERNAL_ERROR');
    },
  );

  it('preserves the established 409 conflict code and legacy fields', () => {
    const ctx = createMockContext();
    const response = new OrchestraApiResponse(ResponseCode.CONFLICT, {});

    const wrapped = wrapErrorResponse({ ctx, orchResponse: response });

    expect(wrapped.status).toBe(409);
    expect(wrapped.details?.type).toBe('conflict_error');
    expect(wrapped.details?.code).toBe('CONFLICT');
    expect(wrapped._legacy.code).toBe(ResponseCode.CONFLICT);
    expect(wrapped._legacy.http_code).toBe(409);
  });

  it('should detect retryable errors via details.retryable', () => {
    const ctx = createMockContext();

    // Rate limit should be retryable
    const rateLimit = new OrchestraApiResponse(ResponseCode.TOO_MANY_REQUESTS, {});
    expect(wrapErrorResponse({ ctx, orchResponse: rateLimit }).details?.retryable).toBe(true);

    // 401 should not be retryable
    const unauthorized = new OrchestraApiResponse(ResponseCode.NOT_AUTHORIZED, {});
    expect(wrapErrorResponse({ ctx, orchResponse: unauthorized }).details?.retryable).toBe(false);
  });

  it('should include retryAfter in details for rate limit errors', () => {
    const ctx = createMockContext();
    const orchResponse = new OrchestraApiResponse(ResponseCode.TOO_MANY_REQUESTS, {});

    const result = wrapErrorResponse({
      ctx,
      orchResponse,
    });

    expect(result.details?.retryAfter).toBe(60);
  });

  it('should detect stage from path and store it in details', () => {
    const ctx = createMockContext();
    const orchResponse = new OrchestraApiResponse(ResponseCode.INTERNAL_ERROR, {});

    // Query path -> retrieval stage
    expect(
      wrapErrorResponse({
        ctx,
        orchResponse,
        path: '/api/v1/query',
      }).details?.stage,
    ).toBe('retrieval');

    // Ingest path -> extraction stage
    expect(
      wrapErrorResponse({
        ctx,
        orchResponse,
        path: '/api/v1/ingest/file',
      }).details?.stage,
    ).toBe('extraction');

    // Auth path -> authentication stage
    expect(
      wrapErrorResponse({
        ctx,
        orchResponse,
        path: '/api/v1/auth/login',
      }).details?.stage,
    ).toBe('authentication');
  });

  it('should include legacy sidecar fields', () => {
    const ctx = createMockContext();
    const orchResponse = new OrchestraApiResponse(ResponseCode.INTERNAL_ERROR, {
      details: 'error',
    });

    const result = wrapErrorResponse({
      ctx,
      orchResponse,
    });

    expect(result._legacy).toBeDefined();
    expect(result._legacy.tracking_id).toBe('test-context-id');
    // request_id mirrors into _legacy for apiGate X-Request-ID header
    expect(typeof result._legacy.request_id).toBe('string');
  });

  it('should use error message fallback', () => {
    const ctx = createMockContext();
    const orchResponse = new OrchestraApiResponse(ResponseCode.INTERNAL_ERROR, {});
    const error = new Error('Custom error message');

    const result = wrapErrorResponse({
      ctx,
      orchResponse,
      error,
    });

    // Should prefer Orchestra message if available, otherwise use error.message
    expect(result.title).toContain('error');
    expect(result.detail).toContain('error');
  });
});

// ============================================================================
// buildResponsePayload Tests
// ============================================================================

describe('gateway error responses', () => {
  function responseDouble() {
    return {
      $ctx: createMockContext(),
      statusCode: 200,
      body: '',
      setHeader: (_name: string, _value: string) => undefined,
      writeHead(status: number) {
        this.statusCode = status;
        return this;
      },
      end(body: string) {
        this.body = body;
        return this;
      },
    } as unknown as GatewayResponse & {
      statusCode: number;
      body: string;
    };
  }

  it.each([
    [ResponseCode.CONFLICT, 409],
    [ResponseCode.UNPROCESSABLE_ENTITY, 422],
  ] as const)(
    'writes typed APIError %s with canonical and legacy negotiation',
    (code, status) => {
      const gateway = createApiService({
        name: 'response-wrapper-test',
        version: 'v1',
        useGertsEnvelope: true,
      }, pjson);
      const onError = gateway.settings?.onError;
      const request = {
        url: '/api/v1/test',
        headers: {},
        query: {},
      } as unknown as IncomingRequest;

      for (const legacy of [false, true]) {
        const response = responseDouble();
        const negotiatedRequest = legacy
          ? { ...request, query: { format: 'legacy' } } as IncomingRequest
          : request;
        onError?.(
          negotiatedRequest,
          response,
          new APIError(code, undefined, 'request rejected'),
        );

        expect(response.statusCode).toBe(status);
        const body = JSON.parse(response.body) as Record<string, unknown>;
        if (legacy) {
          expect(body.http_code).toBe(status);
          expect(body.code).toBe(code);
        } else {
          expect(body.status).toBe(status);
          expect(body.type).toBe(
            status === 409
              ? 'urn:gertsai:errors:conflict'
              : 'urn:gertsai:errors:validation',
          );
          if (status === 422) {
            expect(parseHttpProblemDetails(body as never).name).toBe('ValidationError');
          }
        }
      }
    },
  );

  it('uses the actual route callback argument order for legacy opt-out', () => {
    const gateway = createApiService({
      name: 'after-call-test',
      version: 'v1',
      useGertsEnvelope: true,
      routes: [{ path: '/api/v1' }],
    }, pjson);
    const callback = gateway.settings?.routes?.[0]?.onAfterCall;
    expect(callback).toBeTypeOf('function');
    const ctx = createMockContext();
    const route = { path: '/api/v1' };
    const request = {
      url: '/api/v1/test',
      headers: { accept: 'application/vnd.orchestra+json' },
      query: {},
    } as unknown as IncomingRequest;
    const response = responseDouble();

    const result = callback?.(
      ctx,
      route as never,
      request,
      response,
      {
        code: ResponseCode.SUCCESS,
        data: { answer: 'ok' },
        success: true,
        raw: false,
      } as never,
    ) as Record<string, unknown>;

    expect(result.code).toBe(ResponseCode.SUCCESS);
    expect(result.data).toEqual({ answer: 'ok' });
    expect(result.success).toBe(true);
  });
});

describe('buildResponsePayload', () => {
  it('should include legacy fields when requested', () => {
    const response = {
      id: 'qry_abc123def456',
      object: 'query.result' as const,
      created: 1704067200,
      success: true as const,
      data: { answer: 'Test' },
      tenant_id: 'demo',
      _legacy: {
        tracking_id: 'ctx-123',
        app: { name: 'test' },
      },
    };

    const payload = buildResponsePayload(response, true);

    expect(payload.tracking_id).toBe('ctx-123');
    expect(payload.app).toEqual({ name: 'test' });
    expect(payload._legacy).toBeUndefined(); // _legacy field should be spread, not included
  });

  it('should exclude legacy fields when not requested', () => {
    const response = {
      id: 'qry_abc123def456',
      object: 'query.result' as const,
      created: 1704067200,
      success: true as const,
      data: { answer: 'Test' },
      tenant_id: 'demo',
      _legacy: {
        tracking_id: 'ctx-123',
      },
    };

    const payload = buildResponsePayload(response, false);

    expect(payload.tracking_id).toBeUndefined();
    expect(payload._legacy).toBeUndefined();
  });

  it('should preserve main GertsResponse fields', () => {
    const response = {
      id: 'qry_abc123def456',
      object: 'query.result' as const,
      created: 1704067200,
      success: true as const,
      data: { answer: 'Test' },
      tenant_id: 'demo',
    };

    const payload = buildResponsePayload(response, false);

    expect(payload.id).toBe('qry_abc123def456');
    expect(payload.object).toBe('query.result');
    expect(payload.created).toBe(1704067200);
    expect(payload.success).toBe(true);
    expect(payload.data).toEqual({ answer: 'Test' });
    expect(payload.tenant_id).toBe('demo');
  });
});
