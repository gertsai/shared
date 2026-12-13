// SPDX-License-Identifier: Apache-2.0
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

interface ValidationIssue {
  readonly path: string;
  readonly expected: string;
  readonly value: unknown;
}

type ValidationResult =
  | { readonly success: true; readonly data: unknown }
  | {
      readonly success: false;
      readonly errors: readonly ValidationIssue[];
      readonly data: unknown;
    };

interface IngestDocumentAction {
  readonly options: {
    readonly params: (input: unknown) => ValidationResult;
  };
}

const requireFromHere = createRequire(import.meta.url);
const { ingestDocument } = requireFromHere(
  '../dist/src/services/ingest/src/actions/ingest-document.action.js',
) as { ingestDocument: IngestDocumentAction };

const validateIngestDocument = ingestDocument.options.params;

describe('emitted ingest action params validator', () => {
  it('accepts a valid request with optional metadata', () => {
    const request = {
      docId: 'native-validator-regression',
      text: 'A valid document body',
      metadata: { source: 'test', tags: ['valid'] },
    };

    expect(validateIngestDocument(request)).toMatchObject({
      success: true,
      data: request,
    });
  });

  it('rejects a request with an invalid text field and reports that field', () => {
    const result = validateIngestDocument({
      docId: 'native-validator-regression',
      text: 42,
    });

    expect(result.success).toBe(false);
    if (result.success) return;

    expect(result.errors).toContainEqual(
      expect.objectContaining({ path: '$input.text', expected: 'string' }),
    );
  });
});
