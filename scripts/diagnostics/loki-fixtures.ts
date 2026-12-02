import assert from "node:assert/strict";
import {parseDocument} from "yaml";

export interface LokiFixture {
  path: string;
  good: string;
  bad: string;
}

export const lokiChunks = 6;
export const lokiExample = ".sreda/diagnostic-sources/loki-3.7.8/loki-local-config.yaml";

export function lokiFixture(example: string, options: LokiFixture[], invalid: ReadonlySet<string>) {
  const doc = parseDocument(example);
  assert.equal(doc.errors.length, 0);
  options.forEach((field, index) => doc.setIn(field.path.split("."), "SREDA_LOKI_SCALAR_" + index));
  return doc.toString().replace(/SREDA_LOKI_SCALAR_(\d+)/g, (_, index: string) => {
    const field = options[Number(index)];
    return invalid.has(field.path) ? field.bad : field.good;
  });
}
