// SPDX-License-Identifier: Apache-2.0
import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createRequire } from 'node:module';

const STORE_ID = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const MODEL_ID = '01ARZ3NDEKTSV4RRFFQ69G5FAW';
const EXPECTED_API_TOKEN = 'fixture-api-token';
const EXPECTED_CLIENT_ID = 'fixture-client';
const EXPECTED_CLIENT_SECRET = 'fixture-client-secret';
const EXPECTED_AUDIENCE = 'https://fixture-openfga.local/';
const ACCESS_TOKEN = 'fixture-access-token';

interface AxiosRuntime {
  defaults: { adapter: unknown };
  getAdapter(adapter: unknown): (config: unknown) => Promise<unknown>;
}

export interface AuthHttpRequest {
  readonly method: string | undefined;
  readonly path: string;
  readonly authorization: string | undefined;
}

function checkMatches(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object' || !('tuple_key' in payload)) return false;
  const tuple = payload.tuple_key;
  if (!tuple || typeof tuple !== 'object') return false;
  return 'user' in tuple && tuple.user === 'user:alice' &&
    'relation' in tuple && tuple.relation === 'viewer' &&
    'object' in tuple && tuple.object === 'document:report';
}

export interface AuthHttpFixture {
  apiUrl: string;
  issuer: string;
  storeId: string;
  modelId: string;
  expectedApiToken: string;
  expectedClientId: string;
  expectedClientSecret: string;
  expectedAudience: string;
  readonly requests: AuthHttpRequest[];
  resetRequests(): void;
  close(): Promise<void>;
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(value));
}

function validAuthorization(request: IncomingMessage): boolean {
  return request.headers.authorization === `Bearer ${EXPECTED_API_TOKEN}` ||
    request.headers.authorization === `Bearer ${ACCESS_TOKEN}`;
}
async function closeServer(server: Server): Promise<void> {
  if (!server.listening) return;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}


async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  requests: AuthHttpRequest[],
): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  requests.push({
    method: request.method,
    path: url.pathname,
    authorization: request.headers.authorization,
  });
  if (request.method === 'POST' && url.pathname === '/oauth/token') {
    const credentials = new URLSearchParams(await readBody(request));
    if (
      credentials.get('client_id') !== EXPECTED_CLIENT_ID ||
      credentials.get('client_secret') !== EXPECTED_CLIENT_SECRET ||
      credentials.get('audience') !== EXPECTED_AUDIENCE ||
      credentials.get('grant_type') !== 'client_credentials'
    ) {
      sendJson(response, 401, { error: 'invalid_client' });
      return;
    }
    sendJson(response, 200, { access_token: ACCESS_TOKEN, expires_in: 3600, token_type: 'Bearer' });
    return;
  }

  if (!validAuthorization(request)) {
    sendJson(response, 401, { code: 'unauthenticated', message: 'authorization required' });
    return;
  }

  if (request.method === 'GET' && url.pathname === '/stores') {
    sendJson(response, 200, { stores: [{ id: STORE_ID, name: 'gerts' }] });
    return;
  }
  if (request.method === 'GET' && url.pathname === `/stores/${STORE_ID}/authorization-models`) {
    sendJson(response, 200, { authorization_models: [{ id: MODEL_ID }] });
    return;
  }
  if (request.method === 'POST' && url.pathname === `/stores/${STORE_ID}/check`) {
    const payload: unknown = JSON.parse(await readBody(request));
    sendJson(response, 200, { allowed: checkMatches(payload) });
    return;
  }
  sendJson(response, 404, { code: 'not_found', message: 'fixture route not found' });
}

export async function startAuthHttpFixture(): Promise<AuthHttpFixture> {
  const sdkEntry = createRequire(import.meta.url).resolve('@openfga/sdk');
  const sdkRequire = createRequire(sdkEntry);
  const axiosInterop = sdkRequire('axios') as { default: AxiosRuntime };
  const axios = axiosInterop.default;
  const previousAdapter = axios.defaults.adapter;
  const httpAdapter = axios.getAdapter(previousAdapter);
  const requests: AuthHttpRequest[] = [];
  const server: Server = createServer((request, response) => {
    void handleRequest(request, response, requests).catch(() => {
      if (!response.headersSent) sendJson(response, 500, { message: 'fixture request failed' });
      else response.destroy();
    });
  });

  try {
    const listening = once(server, 'listening');
    server.listen(0, '127.0.0.1');
    await listening;

    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Loopback fixture did not bind to a TCP port');
    }

    const port = String(address.port);
    const origin = `127.0.0.1:${port}`;
    const localOrigin = `http://${origin}`;

    axios.defaults.adapter = async (rawConfig: unknown): Promise<unknown> => {
      if (typeof rawConfig !== 'object' || rawConfig === null || !('url' in rawConfig) ||
        typeof rawConfig.url !== 'string') {
        throw new Error('Auth HTTP fixture blocked a request without a URL');
      }
      const config = rawConfig as {
        url: string;
        baseURL?: unknown;
        proxy?: unknown;
        maxRedirects?: unknown;
      };
      let requestUrl: URL;
      try {
        requestUrl = new URL(
          config.url,
          typeof config.baseURL === 'string' ? config.baseURL : undefined,
        );
      } catch {
        throw new Error('Auth HTTP fixture blocked an invalid request URL');
      }
      if (
        requestUrl.hostname !== '127.0.0.1' ||
        requestUrl.port !== port ||
        (requestUrl.protocol !== 'http:' && requestUrl.protocol !== 'https:')
      ) {
        throw new Error(`Auth HTTP fixture blocked outbound origin ${requestUrl.origin}`);
      }
      if (requestUrl.protocol === 'https:') requestUrl.protocol = 'http:';
      return httpAdapter({
        ...config,
        url: requestUrl.href,
        proxy: false,
        maxRedirects: 0,
      });
    };

    let closed = false;
    return {
      apiUrl: localOrigin,
      issuer: origin,
      storeId: STORE_ID,
      modelId: MODEL_ID,
      expectedApiToken: EXPECTED_API_TOKEN,
      expectedClientId: EXPECTED_CLIENT_ID,
      expectedClientSecret: EXPECTED_CLIENT_SECRET,
      expectedAudience: EXPECTED_AUDIENCE,
      requests,
      resetRequests() {
        requests.length = 0;
      },
      async close() {
        if (closed) return;
        closed = true;
        axios.defaults.adapter = previousAdapter;
        await closeServer(server);
      },
    };
  } catch (error) {
    axios.defaults.adapter = previousAdapter;
    await closeServer(server);
    throw error;
  }
}
