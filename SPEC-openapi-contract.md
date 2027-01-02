# Spec Delta: Contract-First Links API

Status: proposed

Original spec: [SPEC.md](SPEC.md)

## Objective

Make a machine-readable file, `openapi.yaml`, the source of truth for the LinkPulse HTTP API. API changes start in that file, and automated tests fail when the code and the contract disagree.

This is for the developer, who can then read, import (for example into Postman or Swagger Editor) and change the API from one place. It adds no endpoints and changes no API behavior.

## Current Behavior

- The contract is prose and tables in the "API Contract" section of `SPEC.md`.
- Tests check individual responses, but nothing checks that the document and the code agree.

## New Behavior

### The contract file

`openapi.yaml` sits in the project root, uses OpenAPI 3.1, and describes exactly what exists today:

| Operation | `operationId` | Responses |
|---|---|---|
| `POST /api/links` | `createLink` | `201`, `400`, `413`, `415`, `500` |
| `GET /{code}` | `followLink` | `302`, `404`, `500` |
| `GET /healthz` | `getHealth` | `200`, `503` |

- Shared schemas: `CreateLinkRequest`, `Link`, `Health` and `Error`. All are closed: a field that is not in the contract is an error.
- Each error response lists the `error.code` values it can return.
- The `302` response documents the `Location` and `Cache-Control` headers.
- Every request and response body has at least one example.
- `url` is a plain string with a maximum length, not `format: uri`, because `google.com` is valid input.
- Rules a schema cannot express are written in descriptions: assumed `https://`, rejected credentials, rejected own host, normalization, and a new code for every request.
- A malformed `{code}` returns `404`, not `400`. This is stated in the contract.
- `info.version` starts at `1.0.0` and follows semantic versioning. It versions the contract, not the app.
- The only server listed is `http://localhost:3000`.

Example of the intended style:

```yaml
paths:
  /api/links:
    post:
      operationId: createLink
      summary: Create a short link
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/CreateLinkRequest'
            examples:
              withoutScheme:
                value: { url: google.com }
```

### How changes are made from now on

1. Change `openapi.yaml` and its version.
2. Run the contract tests and see them fail.
3. Change the code until they pass.

### Contract tests

They run as part of `npm test`, against the real app and test database, and check that:

1. `openapi.yaml` is a valid OpenAPI 3.1 document.
2. Every operation in the contract exists in the app, and every app route is in the contract. Fastify's automatic `HEAD` routes are exempt.
3. Every response listed in the table above is produced at least once and matches its documented status, content type, headers and body.
4. Every request example is accepted, and every example matches its own schema.
5. Request bodies that break the schema are rejected with `400`.

If the contract gains a response that no test produces, the tests fail.

### Tech stack additions

Development dependencies only. The running app gains none.

| Package | Purpose |
|---|---|
| `yaml` | Read the contract |
| `@seriousme/openapi-schema-validator` | Check that it is valid OpenAPI |
| `ajv`, `ajv-formats` | Check bodies and headers against its schemas |

### Commands

```
Contract tests: docker compose run --rm app npm test -- tests/integration/contract.test.ts
```

### Project structure

```
openapi.yaml                          → API contract, the source of truth
tests/integration/contract.test.ts    → Checks the app against the contract
tests/integration/openapi.ts          → Loads the contract and validates responses
```

### Documents

- The "API Contract" section of `SPEC.md` is reduced to a link to `openapi.yaml`, plus internal rules that clients cannot see, such as the random source and the collision retry limit.
- The README links to `openapi.yaml` and describes the three-step change process.

## Success Criteria

1. `openapi.yaml` passes OpenAPI 3.1 validation and covers all three operations and all ten responses.
2. All contract checks above run in `npm test` and pass.
3. Each of these deliberate mismatches, tried temporarily, makes a contract test fail: a renamed response field, an extra response field, a changed status code, an undocumented route, and a documented operation that does not exist.
4. All 103 existing tests pass without being changed.
5. No file in `src/` changes behavior, and production dependencies are unchanged.
6. Lint, typecheck, build and the coverage target still pass.
7. No API rule is described in both `SPEC.md` and `openapi.yaml`.

## Boundaries

Everything in `SPEC.md` still applies, with these additions.

**Always**
- Change `openapi.yaml` before the code it describes.

**Ask first**
- Breaking contract changes: removing or renaming a field, changing a status code, or making input stricter.
- Changing API behavior if the contract work reveals a mismatch or bug.

**Never**
- Loosen the contract just to make a failing contract test pass.

## Out of Scope (Deferred)

- **New endpoints** (list, details, update, delete): each comes later as a contract change first.
- **Validating requests from the contract at runtime**: would rewrite the routes and add a production dependency.
- **Generating TypeScript types**: `openapi-typescript` 7 requires TypeScript 5, and this project uses TypeScript 7.
- **An interactive documentation page**: the file can be opened in existing tools.

## Open Questions

None.
