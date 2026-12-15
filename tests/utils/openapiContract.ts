import type { ValidateFunction } from 'ajv/dist/2020';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import addFormats from 'ajv-formats';
import Ajv2020 from 'ajv/dist/2020';

export interface OpenApiResponse {
  method: string
  path: string
  status: number
  body: unknown
}

export interface ContractValidationResult {
  valid: boolean
  errors: string[]
}

export interface OpenApiDocument {
  openapi?: string
  paths?: Record<string, Record<string, unknown>>
  components?: Record<string, unknown>
  [key: string]: unknown
}

interface CompiledEntry {
  noContent: boolean
  errors: string[]
  validate?: ValidateFunction
}

let ajvInstance: Ajv2020 | null = null;
const validatorCache = new WeakMap<object, Map<string, CompiledEntry>>();
const documentCache = new Map<string, OpenApiDocument>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function defaultDocumentPath(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'api', 'openapi.json');
}

export function loadOpenApiDocument(path?: string): OpenApiDocument {
  const documentPath = path ?? defaultDocumentPath();
  let raw: string;
  try {
    raw = readFileSync(documentPath, 'utf-8');
  }
  catch (error) {
    throw new Error(`unreadable OpenAPI document ${documentPath} (${error instanceof Error ? error.message : String(error)})`);
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      throw new Error('document root is not an object');
    }
    return parsed;
  }
  catch (error) {
    throw new Error(`invalid OpenAPI JSON in ${documentPath} (${error instanceof Error ? error.message : String(error)})`);
  }
}

function getAjv(): Ajv2020 {
  if (ajvInstance === null) {
    ajvInstance = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajvInstance);
  }
  return ajvInstance;
}

function splitPath(path: string): string[] {
  const withoutQuery = path.split('?')[0] ?? path;
  return (withoutQuery.split('#')[0] ?? withoutQuery).split('/');
}

function findPathKey(document: OpenApiDocument, path: string): string | null {
  const paths = isRecord(document.paths) ? document.paths : {};
  if (Object.hasOwn(paths, path)) {
    return path;
  }
  const requestSegments = splitPath(path);
  for (const key of Object.keys(paths)) {
    if (!key.includes('{')) {
      continue;
    }
    const templateSegments = splitPath(key);
    if (templateSegments.length !== requestSegments.length) {
      continue;
    }
    const matches = templateSegments.every((segment, index) => {
      const requestSegment = requestSegments[index];
      if (segment.startsWith('{') && segment.endsWith('}')) {
        return requestSegment !== undefined && requestSegment !== '';
      }
      return segment === requestSegment;
    });
    if (matches) {
      return key;
    }
  }
  return null;
}

function decodePointerSegment(segment: string): string {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~');
}

function resolvePointer(document: OpenApiDocument, ref: string): { value?: unknown, error?: string } {
  if (!ref.startsWith('#/')) {
    return { error: `non-local or unsupported $ref "${ref}"` };
  }
  const segments = ref.slice(2).split('/').map(decodePointerSegment);
  let current: unknown = document;
  for (const segment of segments) {
    if (Array.isArray(current)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0 || index >= current.length) {
        return { error: `unresolvable $ref "${ref}"` };
      }
      current = current[index];
    }
    else if (isRecord(current) && Object.hasOwn(current, segment)) {
      current = current[segment];
    }
    else {
      return { error: `unresolvable $ref "${ref}"` };
    }
  }
  return { value: current };
}

function resolveNode(node: unknown, activeRefs: Set<string>, document: OpenApiDocument, errors: string[]): unknown {
  if (Array.isArray(node)) {
    return node.map(item => resolveNode(item, activeRefs, document, errors));
  }
  if (!isRecord(node)) {
    return node;
  }
  if (typeof node.$ref === 'string') {
    const ref = node.$ref;
    if (activeRefs.has(ref)) {
      errors.push(`cyclic $ref "${ref}"`);
      return {};
    }
    const resolved = resolvePointer(document, ref);
    if (resolved.error !== undefined) {
      errors.push(resolved.error);
      return {};
    }
    const nextActive = new Set(activeRefs);
    nextActive.add(ref);
    const target = resolveNode(resolved.value, nextActive, document, errors);
    const siblingEntries = Object.entries(node).filter(([key]) => key !== '$ref');
    if (siblingEntries.length === 0) {
      return target;
    }
    const siblings: Record<string, unknown> = {};
    for (const [key, value] of siblingEntries) {
      siblings[key] = resolveNode(value, activeRefs, document, errors);
    }
    return isRecord(target) ? { ...target, ...siblings } : siblings;
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === 'example' || key === 'examples' || key === 'default' || key === 'const' || key === 'enum') {
      result[key] = value;
      continue;
    }
    result[key] = resolveNode(value, activeRefs, document, errors);
  }
  return result;
}

function compileResponse(
  document: OpenApiDocument,
  method: string,
  pathKey: string,
  statusKey: string,
  responseObject: unknown,
): CompiledEntry {
  const errors: string[] = [];
  const resolvedResponse = resolveNode(responseObject, new Set<string>(), document, errors);
  if (errors.length > 0) {
    return { noContent: false, errors };
  }
  const content = isRecord(resolvedResponse) && isRecord(resolvedResponse.content) ? resolvedResponse.content : undefined;
  const media = content !== undefined && isRecord(content['application/json']) ? content['application/json'] : undefined;
  const schema = media?.schema;
  if (schema === undefined) {
    const noContent = statusKey === '204' || content === undefined || Object.keys(content).length === 0;
    if (noContent) {
      return { noContent: true, errors: [] };
    }
    return {
      noContent: false,
      errors: [`response ${method.toUpperCase()} ${pathKey} ${statusKey} declares content without an application/json schema`],
    };
  }
  try {
    const validate = getAjv().compile(schema as object);
    return { noContent: false, errors: [], validate };
  }
  catch (error) {
    return {
      noContent: false,
      errors: [`response ${method.toUpperCase()} ${pathKey} ${statusKey} schema compile error: ${error instanceof Error ? error.message : String(error)}`],
    };
  }
}

function getCompiledEntry(
  document: OpenApiDocument,
  method: string,
  pathKey: string,
  statusKey: string,
  responseObject: unknown,
): CompiledEntry {
  let cache = validatorCache.get(document);
  if (cache === undefined) {
    cache = new Map<string, CompiledEntry>();
    validatorCache.set(document, cache);
  }
  const cacheKey = `${method} ${pathKey} ${statusKey}`;
  const cached = cache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }
  const entry = compileResponse(document, method, pathKey, statusKey, responseObject);
  cache.set(cacheKey, entry);
  return entry;
}

function loadDocument(args: { document?: OpenApiDocument, documentPath?: string }): { document?: OpenApiDocument, error?: string } {
  if (args.document !== undefined) {
    return { document: args.document };
  }
  const path = args.documentPath ?? defaultDocumentPath();
  const cached = documentCache.get(path);
  if (cached !== undefined) {
    return { document: cached };
  }
  try {
    const document = loadOpenApiDocument(path);
    documentCache.set(path, document);
    return { document };
  }
  catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export function validateOpenApiResponse(args: {
  response: OpenApiResponse
  document?: OpenApiDocument
  documentPath?: string
}): ContractValidationResult {
  const loaded = loadDocument(args);
  if (loaded.document === undefined) {
    return { valid: false, errors: [loaded.error ?? 'unreadable OpenAPI document'] };
  }
  const document = loaded.document;
  const method = args.response.method.toLowerCase();
  const pathKey = findPathKey(document, args.response.path);
  if (pathKey === null) {
    return { valid: false, errors: [`unknown path "${args.response.path}" for ${args.response.method.toUpperCase()}`] };
  }
  const paths = isRecord(document.paths) ? document.paths : {};
  const pathItem = paths[pathKey];
  if (!isRecord(pathItem) || !isRecord(pathItem[method])) {
    return { valid: false, errors: [`unknown method "${args.response.method.toUpperCase()}" on path "${pathKey}"`] };
  }
  const operation = pathItem[method];
  const responses = isRecord(operation.responses) ? operation.responses : {};
  const statusKey = String(args.response.status);
  if (!Object.hasOwn(responses, statusKey)) {
    return {
      valid: false,
      errors: [`undeclared status ${statusKey} for ${method.toUpperCase()} ${pathKey}`],
    };
  }
  const entry = getCompiledEntry(document, method, pathKey, statusKey, responses[statusKey]);
  if (entry.noContent) {
    if (args.response.body === undefined || args.response.body === null) {
      return { valid: true, errors: [] };
    }
    return {
      valid: false,
      errors: [`response ${method.toUpperCase()} ${pathKey} ${statusKey} declares no content but a body was provided`],
    };
  }
  if (entry.errors.length > 0 || entry.validate === undefined) {
    return { valid: false, errors: entry.errors.length > 0 ? entry.errors : [`no validator for ${method.toUpperCase()} ${pathKey} ${statusKey}`] };
  }
  const valid = entry.validate(args.response.body);
  if (valid) {
    return { valid: true, errors: [] };
  }
  const errors = (entry.validate.errors ?? []).map(error => `${error.instancePath || '/'}: ${error.message ?? 'is invalid'}`);
  return { valid: false, errors };
}
