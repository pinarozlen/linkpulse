import { readFileSync } from 'node:fs';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import ajvFormats from 'ajv-formats';
import { parse } from 'yaml';

interface MediaType {
  schema: object;
  examples?: Record<string, { value: unknown }>;
}

interface Body {
  content?: Record<string, MediaType>;
  headers?: Record<string, { required?: boolean; schema: object }>;
}

interface Operation {
  operationId: string;
  requestBody?: Body;
  responses: Record<string, Body>;
}

export interface Contract {
  openapi: string;
  paths: Record<string, Record<string, Operation>>;
}

export interface ContractOperation extends Operation {
  method: string;
  path: string;
}

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

/** Replaces references to shared responses. Schema references are left for Ajv. */
function resolveResponse(contract: Contract, response: Body | { $ref: string }): Body {
  if (!('$ref' in response)) {
    return response;
  }
  return response.$ref
    .replace('#/', '')
    .split('/')
    .reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], contract) as Body;
}

export function loadContract(): Contract {
  return parse(readFileSync('openapi.yaml', 'utf8'));
}

export function listOperations(contract: Contract): ContractOperation[] {
  return Object.entries(contract.paths).flatMap(([path, item]) =>
    Object.entries(item)
      .filter(([method]) => METHODS.includes(method))
      .map(([method, operation]) => ({
        ...operation,
        method: method.toUpperCase(),
        path,
        responses: Object.fromEntries(
          Object.entries(operation.responses).map(([status, response]) => [
            status,
            resolveResponse(contract, response),
          ]),
        ),
      })),
  );
}

/** Compiles schemas that may refer to other parts of the contract. */
export function createSchemaCompiler(contract: Contract): (schema: object) => ValidateFunction {
  // The contract is registered as one document, and its non-schema keys are not JSON Schema.
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  ajvFormats.default(ajv);
  ajv.addSchema(contract, 'openapi.yaml');
  const absolute = (schema: object): object =>
    JSON.parse(JSON.stringify(schema).replaceAll('"$ref":"#/', '"$ref":"openapi.yaml#/'));
  return (schema) => ajv.compile(absolute(schema));
}
