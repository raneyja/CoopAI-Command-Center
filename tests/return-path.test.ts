import assert from "node:assert/strict";
import test from "node:test";
import { safeReturnPath } from "../lib/return-path";

test("a return path stays on this site and rejects open redirects", () => {
  assert.equal(safeReturnPath("/invite/abc"), "/invite/abc");
  assert.equal(safeReturnPath("/account?setup=1"), "/account?setup=1");
  assert.equal(safeReturnPath("/"), "/");
  assert.equal(safeReturnPath(""), "/");
  assert.equal(safeReturnPath("https://evil.example/phish"), "/");
  assert.equal(safeReturnPath("//evil.example"), "/");
  assert.equal(safeReturnPath("/\\evil.example"), "/");
  assert.equal(safeReturnPath("\\/evil.example"), "/");
  assert.equal(safeReturnPath("/%2f%2fevil.example"), "/");
  assert.equal(safeReturnPath("/%5cevil.example"), "/");
  assert.equal(safeReturnPath("/%252f%252fevil.example"), "/");
  assert.equal(safeReturnPath("/\\@evil.example"), "/");
  assert.equal(safeReturnPath("/%0d%0aLocation:%20https://evil.example"), "/");
});
