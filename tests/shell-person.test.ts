import assert from "node:assert/strict";
import test from "node:test";
import { seatWord, shellPerson } from "../lib/shell-person";

test("the account chip uses the customer role words", () => {
  assert.equal(seatWord("admin"), "Admin");
  assert.equal(seatWord("standard"), "Standard user");
  assert.equal(seatWord(null), undefined);
  assert.equal(seatWord("member"), undefined);
});

test("every signed-in shell gets the same name and email", () => {
  assert.deepEqual(shellPerson({ name: "Ada", email: "ada@example.com" }, "Admin"), {
    viewerName: "Ada",
    viewerEmail: "ada@example.com",
    viewerRole: "Admin",
  });
  assert.deepEqual(shellPerson(null), {
    viewerName: "",
    viewerEmail: "",
    viewerRole: undefined,
  });
});
