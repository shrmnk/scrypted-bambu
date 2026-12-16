import assert from "node:assert/strict";
import { test } from "node:test";

import { redactUrl } from "./redact.ts";

test("userinfo is stripped from a stream url", () => {
  assert.equal(
    redactUrl("rtsps://bblp:example-code@192.168.1.50:322/streaming/live/1"),
    "rtsps://***@192.168.1.50:322/streaming/live/1"
  );
});

test("a username without a password is stripped too", () => {
  assert.equal(
    redactUrl("rtsps://bblp@192.168.1.50:322/streaming/live/1"),
    "rtsps://***@192.168.1.50:322/streaming/live/1"
  );
});

test("a url without userinfo is returned unchanged", () => {
  const url = "http://127.0.0.1:1234/";
  assert.equal(redactUrl(url), url);
});

test("empty and undefined pass through", () => {
  assert.equal(redactUrl(undefined), undefined);
  assert.equal(redactUrl(""), "");
});

test("a value that is not a url passes through unchanged", () => {
  assert.equal(redactUrl("not a url"), "not a url");
});
