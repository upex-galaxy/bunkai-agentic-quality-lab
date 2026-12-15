import type { OpenApiDocument } from '@utils/openapiContract';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadOpenApiDocument, validateOpenApiResponse } from '@utils/openapiContract';
import { describe, expect, it } from 'bun:test';

const VALID_UUID = '11111111-1111-4111-8111-111111111111';

const document: OpenApiDocument = {
  openapi: '3.1.0',
  info: { title: 'Contract fixture', version: '1.0.0' },
  paths: {
    '/api/v1/runs': {
      post: {
        responses: {
          201: {
            description: 'Run created',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RunEnvelope' },
              },
            },
          },
        },
      },
    },
    '/api/v1/runs/{id}': {
      get: {
        responses: {
          200: {
            description: 'Run',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/RunEnvelope' },
              },
            },
          },
        },
      },
      delete: {
        responses: {
          204: { description: 'Run deleted' },
        },
      },
    },
    '/api/v1/composed': {
      post: {
        responses: {
          200: {
            description: 'Composed',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    {
                      type: 'object',
                      required: ['kind'],
                      properties: { kind: { const: 'run' } },
                    },
                    {
                      anyOf: [
                        {
                          type: 'object',
                          required: ['id'],
                          properties: { id: { type: 'string', format: 'uuid' } },
                        },
                        {
                          type: 'object',
                          required: ['legacy'],
                          properties: { legacy: { type: 'string' } },
                        },
                      ],
                    },
                  ],
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/oneof': {
      post: {
        responses: {
          200: {
            description: 'One of',
            content: {
              'application/json': {
                schema: {
                  oneOf: [
                    {
                      type: 'object',
                      required: ['id'],
                      properties: { id: { type: 'string', format: 'uuid' } },
                    },
                    {
                      type: 'object',
                      required: ['slug'],
                      properties: { slug: { type: 'string' } },
                    },
                  ],
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/no-schema': {
      get: {
        responses: {
          200: {
            description: 'Text only',
            content: { 'text/plain': { schema: { type: 'string' } } },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      RunEnvelope: {
        type: 'object',
        required: ['data'],
        properties: {
          data: { $ref: '#/components/schemas/Run' },
        },
      },
      Run: {
        type: 'object',
        required: ['id', 'status', 'owner'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          status: { type: 'string', enum: ['queued', 'running'] },
          owner: { $ref: '#/components/schemas/Owner' },
        },
      },
      Owner: {
        type: 'object',
        required: ['email'],
        properties: {
          email: { type: 'string', format: 'email' },
        },
      },
    },
  },
};

function runBody(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      id: VALID_UUID,
      status: 'queued',
      owner: { email: 'owner@example.com' },
      ...overrides,
    },
  };
}

describe('validateOpenApiResponse: passing cases', () => {
  it('accepts a $ref schema with nested objects and uuid format on POST 201', () => {
    const result = validateOpenApiResponse({
      document,
      response: { method: 'POST', path: '/api/v1/runs', status: 201, body: runBody() },
    });
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('matches a templated path segment by segment and normalises the method', () => {
    const result = validateOpenApiResponse({
      document,
      response: { method: 'GeT', path: `/api/v1/runs/${VALID_UUID}`, status: 200, body: runBody() },
    });
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('accepts an empty body on a declared 204 response', () => {
    const result = validateOpenApiResponse({
      document,
      response: { method: 'delete', path: `/api/v1/runs/${VALID_UUID}`, status: 204, body: undefined },
    });
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('accepts an allOf plus anyOf composed schema', () => {
    const result = validateOpenApiResponse({
      document,
      response: {
        method: 'POST',
        path: '/api/v1/composed',
        status: 200,
        body: { kind: 'run', id: VALID_UUID },
      },
    });
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('accepts exactly one matching oneOf branch', () => {
    const result = validateOpenApiResponse({
      document,
      response: { method: 'POST', path: '/api/v1/oneof', status: 200, body: { slug: 'run-1' } },
    });
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('rejects a body matching more than one oneOf branch', () => {
    const result = validateOpenApiResponse({
      document,
      response: {
        method: 'POST',
        path: '/api/v1/oneof',
        status: 200,
        body: { id: VALID_UUID, slug: 'run-1' },
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('loads an explicit document path offline', () => {
    const dir = mkdtempSync(join(tmpdir(), 'openapi-contract-'));
    const path = join(dir, 'openapi.json');
    writeFileSync(path, JSON.stringify(document));
    expect(loadOpenApiDocument(path).openapi).toBe('3.1.0');
  });
});

describe('validateOpenApiResponse: failing schema cases', () => {
  it('reports missing required properties and wrong types', () => {
    const body = { data: { id: VALID_UUID, status: 42 } };
    const result = validateOpenApiResponse({
      document,
      response: { method: 'POST', path: '/api/v1/runs', status: 201, body },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.some(error => error.includes('/data') && error.includes('owner'))).toBe(true);
    expect(result.errors.some(error => error.includes('/data/status') && error.includes('string'))).toBe(true);
  });

  it('reports a bad uuid format value with its instance path and Ajv message', () => {
    const result = validateOpenApiResponse({
      document,
      response: {
        method: 'POST',
        path: '/api/v1/runs',
        status: 201,
        body: runBody({ id: 'not-a-uuid' }),
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some(error => error.includes('/data/id') && error.includes('uuid'))).toBe(true);
  });

  it('reports a body on a declared no-content 204 response', () => {
    const result = validateOpenApiResponse({
      document,
      response: { method: 'DELETE', path: `/api/v1/runs/${VALID_UUID}`, status: 204, body: { id: VALID_UUID } },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([expect.stringContaining('declares no content')]);
  });

  it('reports a body-bearing response without an application/json schema', () => {
    const result = validateOpenApiResponse({
      document,
      response: { method: 'GET', path: '/api/v1/no-schema', status: 200, body: 'text' },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([expect.stringContaining('without an application/json schema')]);
  });
});

describe('validateOpenApiResponse: lookup and reference failures', () => {
  it('reports an undeclared status', () => {
    const result = validateOpenApiResponse({
      document,
      response: { method: 'POST', path: '/api/v1/runs', status: 202, body: runBody() },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([expect.stringContaining('undeclared status 202')]);
  });

  it('reports an unknown path', () => {
    const result = validateOpenApiResponse({
      document,
      response: { method: 'GET', path: '/api/v1/unknown', status: 200, body: {} },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([expect.stringContaining('unknown path')]);
  });

  it('reports an unknown method on a known path', () => {
    const result = validateOpenApiResponse({
      document,
      response: { method: 'PATCH', path: '/api/v1/runs', status: 201, body: runBody() },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([expect.stringContaining('unknown method "PATCH"')]);
  });

  it('reports a non-local $ref', () => {
    const externalDoc: OpenApiDocument = {
      openapi: '3.1.0',
      paths: {
        '/external': {
          get: {
            responses: {
              200: {
                description: 'External',
                content: {
                  'application/json': {
                    schema: { $ref: 'https://example.invalid/schema.json' },
                  },
                },
              },
            },
          },
        },
      },
    };
    const result = validateOpenApiResponse({
      document: externalDoc,
      response: { method: 'GET', path: '/external', status: 200, body: {} },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([expect.stringContaining('non-local or unsupported $ref')]);
  });

  it('reports an unresolvable $ref', () => {
    const missingDoc: OpenApiDocument = {
      openapi: '3.1.0',
      paths: {
        '/missing': {
          get: {
            responses: {
              200: {
                description: 'Missing',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/Missing' },
                  },
                },
              },
            },
          },
        },
      },
      components: { schemas: {} },
    };
    const result = validateOpenApiResponse({
      document: missingDoc,
      response: { method: 'GET', path: '/missing', status: 200, body: {} },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([expect.stringContaining('unresolvable $ref')]);
  });

  it('reports a cyclic $ref instead of hanging', () => {
    const cyclicDoc: OpenApiDocument = {
      openapi: '3.1.0',
      paths: {
        '/cyclic': {
          get: {
            responses: {
              200: {
                description: 'Cyclic',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/Loop' },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Loop: {
            type: 'object',
            properties: {
              next: { $ref: '#/components/schemas/Loop' },
            },
          },
        },
      },
    };
    const result = validateOpenApiResponse({
      document: cyclicDoc,
      response: { method: 'GET', path: '/cyclic', status: 200, body: { next: {} } },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([expect.stringContaining('cyclic $ref')]);
  });
});
