import assert from "node:assert/strict";
import { test } from "node:test";
import { safeInternalPath } from "../lib/supabase/redirects";

test("OAuth return paths remain internal after URL normalization", () => {
  assert.equal(safeInternalPath("/settings?tab=privacy#presence"), "/settings?tab=privacy#presence");
  assert.equal(safeInternalPath("/room/../settings"), "/settings");
  for (const path of ["https://example.test/", "//example.test/", "/safe/..//example.test/", "/%2e//example.test/", "/\t/example.test/", "/\\example.test/"]) {
    assert.equal(safeInternalPath(path), "/");
  }
});
