const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { once } = require("node:events");
const { createApp } = require("../app");
const { MAX_FILE_BYTES, MAX_REQUEST_BYTES } = require("../lib/reportFiles");
const { discardBuffers } = require("../routes/reports");
const fixtures = require("./fixtures");

let server;
let port;
const boundary = "demo-test-boundary";
const contentType = `multipart/form-data; boundary=${boundary}`;

before(async () => {
  server = createApp({ frontendUrl: "http://localhost:5173", uploadOptions: { timeoutMs: 300, maxConcurrent: 2 } }).listen(0, "127.0.0.1");
  await once(server, "listening");
  port = server.address().port;
});
after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });

function multipart(files = []) {
  const parts = files.map(({ field = "report", filename = "demo.pdf", type = "application/pdf", data = fixtures.pdf() }) => Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`),
    data, Buffer.from("\r\n"),
  ]));
  return Buffer.concat([...parts, Buffer.from(`--${boundary}--\r\n`)]);
}

function send(body, { headers = {}, chunked = false, path = "/api/reports/upload", method = "POST", end = true } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, method, path, headers: {
      "Content-Type": contentType,
      ...(chunked ? {} : { "Content-Length": body.length }), ...headers,
    } }, (res) => {
      let response = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { response += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(response) }));
    });
    req.on("error", reject);
    if (chunked) {
      for (let i = 0; i < body.length; i += 16_384) req.write(body.subarray(i, i + 16_384));
      if (end) req.end();
    } else if (end) req.end(body);
    else { req.flushHeaders(); req.write(body); }
  });
}

function expectError(response, status, code) {
  assert.equal(response.status, status);
  assert.deepEqual(Object.keys(response.body).sort(), ["error", "status"]);
  assert.equal(response.body.status, "error");
  assert.equal(response.body.error.code, code);
  assert.deepEqual(Object.keys(response.body.error).sort(), ["code", "message"]);
  assert.equal(response.headers["cache-control"], "no-store");
}

for (const [extension, type, fixture] of [
  ["pdf", "application/pdf", fixtures.pdf], ["jpg", "image/jpeg", fixtures.jpeg],
  ["jpeg", "image/jpeg", fixtures.jpeg], ["png", "image/png", fixtures.png],
]) {
  test(`accepts synthetic ${extension} and returns only metadata`, async () => {
    const data = fixture();
    const result = await send(multipart([{ filename: `demo.${extension}`, type, data }]));
    assert.equal(result.status, 200);
    assert.deepEqual(Object.keys(result.body).sort(), ["file", "message", "status"]);
    assert.deepEqual(result.body.file, { filename: `demo.${extension}`, size: data.length, detectedType: type });
    assert.match(result.body.message, /Demo-only.*discarded/);
    assert.equal(result.headers["cache-control"], "no-store");
  });
}

test("sanitizes dangerous filenames and supports uppercase extensions", async () => {
  const result = await send(multipart([{ filename: "../<script> patient%0Aname.PDF" }]));
  assert.equal(result.status, 200);
  assert.match(result.body.file.filename, /^[a-zA-Z0-9_-]{1,80}\.pdf$/);
  assert.ok(!JSON.stringify(result.body).includes("<script>"));
});

test("accepts a file exactly at the decimal 10 MB limit", async () => {
  const data = Buffer.alloc(MAX_FILE_BYTES, 32);
  fixtures.pdf().copy(data);
  const result = await send(multipart([{ data }]));
  assert.equal(result.status, 200);
  assert.equal(result.body.file.size, MAX_FILE_BYTES);
});

test("rejects an oversized file below the overall request limit", async () => {
  const data = Buffer.alloc(MAX_FILE_BYTES + 1);
  fixtures.pdf().copy(data);
  expectError(await send(multipart([{ data }])), 413, "FILE_TOO_LARGE");
});

for (const [label, options, status, code] of [
  ["extension", { filename: "demo.exe" }, 415, "INVALID_FILE_TYPE"],
  ["MIME", { type: "text/plain" }, 415, "TYPE_MISMATCH"],
  ["missing MIME", { type: "" }, 415, "TYPE_MISMATCH"],
  ["signature", { data: Buffer.from("not a pdf") }, 415, "SIGNATURE_MISMATCH"],
  ["different supported signature", { data: fixtures.png() }, 415, "SIGNATURE_MISMATCH"],
  ["high-bit PDF impostor", { data: Buffer.from([0xa5, 0xd0, 0xc4, 0xc6, 0xad, 0xb1, 0xae, 0xb4]) }, 415, "SIGNATURE_MISMATCH"],
  ["empty file", { data: Buffer.alloc(0) }, 400, "EMPTY_FILE"],
  ["unexpected field", { field: "other" }, 400, "UNEXPECTED_FIELD"],
]) {
  test(`rejects invalid ${label}`, async () => expectError(await send(multipart([options])), status, code));
}

test("rejects missing files", async () => expectError(await send(multipart()), 400, "MISSING_FILE"));
test("rejects two report files", async () => expectError(await send(multipart([{}, {}])), 400, "UNEXPECTED_FIELD"));
test("rejects a report plus an unexpected file", async () => expectError(await send(multipart([{}, { field: "extra" }])), 400, "UNEXPECTED_FIELD"));
test("rejects text fields", async () => {
  const body = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="note"\r\n\r\nsynthetic\r\n--${boundary}--\r\n`);
  expectError(await send(body), 400, "UNEXPECTED_FIELD");
});
test("rejects malformed and truncated bodies", async () => {
  expectError(await send(Buffer.from("broken multipart")), 400, "MALFORMED_MULTIPART");
  expectError(await send(multipart([{}]).subarray(0, -30)), 400, "MALFORMED_MULTIPART");
});
test("rejects a missing boundary", async () => expectError(await send(multipart([{}]), { headers: { "Content-Type": "multipart/form-data" } }), 400, "MALFORMED_MULTIPART"));
test("rejects non-multipart even when JSON is malformed", async () => expectError(await send(Buffer.from("{"), { headers: { "Content-Type": "application/json" } }), 415, "MULTIPART_REQUIRED"));
test("rejects encoded bodies", async () => expectError(await send(multipart([{}]), { headers: { "Content-Encoding": "gzip" } }), 415, "ENCODING_NOT_SUPPORTED"));
test("enforces the total body limit using declared length", async () => expectError(await send(Buffer.alloc(0), { headers: { "Content-Length": MAX_REQUEST_BYTES + 1 } }), 413, "REQUEST_TOO_LARGE"));
test("enforces the total body limit for chunked requests including overhead", async () => {
  const body = Buffer.concat([Buffer.alloc(70_000, 32), multipart([{ data: Buffer.alloc(MAX_FILE_BYTES, 32) }])]);
  expectError(await send(body, { chunked: true }), 413, "REQUEST_TOO_LARGE");
});
test("accepts a valid chunked request", async () => assert.equal((await send(multipart([{}]), { chunked: true })).status, 200));
test("times out incomplete multipart requests", async () => {
  expectError(await send(Buffer.from(`--${boundary}\r\n`), { chunked: true, end: false }), 408, "UPLOAD_TIMEOUT");
});
test("bounds concurrent requests and releases slots after timeout", async () => {
  const partial = Buffer.from(`--${boundary}\r\n`);
  const first = send(partial, { chunked: true, end: false });
  const second = send(partial, { chunked: true, end: false });
  await new Promise(resolve => setTimeout(resolve, 30));
  expectError(await send(multipart([{}])), 503, "UPLOAD_BUSY");
  await Promise.all([first, second]);
  assert.equal((await send(multipart([{}]))).status, 200);
});
test("clears raw and file buffers and drops request references", () => {
  const raw = Buffer.from("synthetic body");
  const file = Buffer.from("synthetic file");
  const req = { uploadBody: raw, file: { buffer: file }, body: {} };
  discardBuffers(req);
  assert.ok(raw.every(byte => byte === 0));
  assert.ok(file.every(byte => byte === 0));
  assert.deepEqual(req, {});
});
test("handles a client abort and frees its upload slot", async () => {
  const request = http.request({ hostname: "127.0.0.1", port, method: "POST", path: "/api/reports/upload", headers: { "Content-Type": contentType } });
  request.on("error", () => {});
  request.write(`--${boundary}\r\n`);
  await new Promise(resolve => setTimeout(resolve, 20));
  request.destroy();
  await new Promise(resolve => setTimeout(resolve, 20));
  const results = await Promise.all([send(multipart([{}])), send(multipart([{}]))]);
  assert.ok(results.every(result => result.status === 200));
});
test("preserves health response and configured CORS", async () => {
  const result = await send(Buffer.alloc(0), { method: "GET", path: "/api/health", headers: { Origin: "http://localhost:5173" } });
  assert.equal(result.status, 200);
  assert.equal(result.body.message, "Backend is running successfully!");
  assert.equal(result.headers["access-control-allow-origin"], "http://localhost:5173");
});
