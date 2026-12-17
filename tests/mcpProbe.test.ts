import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMcpEndpoint } from "../src/lib/mcpProbe";

test("normalizes a public MCP endpoint and preserves its path", () => {
  const url = normalizeMcpEndpoint("https://example.com/mcp");
  assert.equal(url.toString(), "https://example.com/mcp");
});

test("defaults an endpoint without a scheme to https", () => {
  const url = normalizeMcpEndpoint("example.com/mcp");
  assert.equal(url.toString(), "https://example.com/mcp");
});

test("rejects localhost and private IPv4 targets", () => {
  assert.throws(() => normalizeMcpEndpoint("http://localhost/mcp"));
  assert.throws(() => normalizeMcpEndpoint("http://127.0.0.1/mcp"));
  assert.throws(() => normalizeMcpEndpoint("http://10.0.0.1/mcp"));
  assert.throws(() => normalizeMcpEndpoint("http://192.168.1.1/mcp"));
});

test("rejects credentials and nonstandard ports", () => {
  assert.throws(() => normalizeMcpEndpoint("https://user:pass@example.com/mcp"));
  assert.throws(() => normalizeMcpEndpoint("https://example.com:8443/mcp"));
});

import { parseRpcJson } from "../src/lib/mcpProbe";

test("MCP probe reads event-prefixed streams with comments, IDs and multiple data lines", () => {
  const response = { jsonrpc: "2.0", id: 2, result: { tools: [] } };
  const data = JSON.stringify(response);
  const frames = [
    ": heartbeat",
    'data: {"jsonrpc":"2.0","method":"notifications/progress"}',
    'event: message\nid: 19\ndata: {"jsonrpc":"2.0","id":2,\ndata: "result":{"tools":[]}}'
  ].join("\n\n");
  for (const input of [data, "data: " + data, "event: message\ndata: " + data, frames, frames.replaceAll("\n", "\r\n")]) {
    assert.deepEqual(parseRpcJson(input, 2), response);
    assert.equal(parseRpcJson(input, 1), null);
  }
  assert.equal(parseRpcJson('data: {"jsonrpc":"2.0","id":2,"error":{"code":-32601}}', 2), null);
  assert.throws(() => parseRpcJson("event: message\ndata: {", 1));
});
