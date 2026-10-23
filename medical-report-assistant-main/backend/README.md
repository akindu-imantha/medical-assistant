# Demo report upload API

This endpoint is for **synthetic or demonstration files only**. It is not a
production medical-data service. It cannot determine whether a document contains
real patient information. No file is retained, interpreted, or forwarded.

## Run and check

From `backend`, run `npm run dev` (or `npm start`). Configuration still comes from
`backend/.env`, regardless of the directory you launch the server from. Existing
environment variables take precedence over the file. Development mode restarts
when `.env` changes; with `npm start`, restart the server manually after editing it.

The startup commands include `--use-system-ca` so Node can validate HTTPS using
the operating system's trusted certificates (tested with Node 24). Certificate
verification remains enabled. Set `AI_PROVIDER=groq` or `AI_PROVIDER=gemini` to
choose a provider explicitly; `auto` prefers Gemini when its key is present.

- `npm test`: Node's built-in runner exercises the HTTP endpoint with generated,
  in-memory PDF/JPEG/PNG fixtures. Limit tests pad generated buffers; they create
  no fixture files. No extra test dependencies are required.
- `npm run check`: syntax-checks the backend application and upload modules.

## POST /api/reports/upload

Send `multipart/form-data` with exactly one **File** part named `report`.
No text fields or additional file parts are accepted. Supported extensions and
declared MIME types must match:

| Extensions | MIME type |
| --- | --- |
| `.pdf` | `application/pdf` |
| `.jpg`, `.jpeg` | `image/jpeg` |
| `.png` | `image/png` |

Limits:

- File: **10,000,000 bytes**, inclusive.
- Whole multipart body: **10,065,536 bytes**, including boundaries, part headers,
  preamble, and trailing data. Enforced on actual received bytes, including
  chunked requests, as well as on declared Content-Length.
- Two active uploads per application instance; additional uploads receive 503.
- 15 seconds to finish receiving a body; incomplete uploads receive 408.
- Compressed request bodies are not accepted.

The receiver stages data in a single bounded memory buffer before Multer parses
it using memory storage. This deliberately trades a bounded extra copy for a
simple, strict total-body cap. Multer adds its own file/part/field limits.
Original and parsed buffers are cleared and references dropped after validation;
aborted collection clears its partial buffer too. There are no upload logs or
disk writes. JavaScript garbage collection controls eventual memory reclamation;
this is not a guarantee of erasing every runtime/network copy.

File headers are checked for `%PDF-1.0` through `%PDF-1.7` or `%PDF-2.0`, JPEG's
`FF D8 FF`, or PNG's eight-byte signature. These are **signature checks only**,
not full document decoding, malware scanning, or proof that a file is harmless.
Signature-spoofed, malformed-after-header, or polyglot content is outside this
prototype's validation scope. No extraction or execution is performed.

Success (HTTP 200):

```json
{
  "status": "success",
  "message": "Demo-only file validated and discarded. No report processing or analysis was performed.",
  "file": {
    "filename": "demo-report.pdf",
    "size": 1024,
    "detectedType": "application/pdf"
  }
}
```

The filename is reduced to a basename, restricted to ASCII letters, digits,
underscores and hyphens, capped at 80 stem characters, and given a validated
lowercase extension. Responses contain no raw filename, buffer, or extracted text.

Errors have a fixed envelope and never include parser details or stack traces:

```json
{
  "status": "error",
  "error": {
    "code": "MISSING_FILE",
    "message": "Attach exactly one file in the report field."
  }
}
```

| HTTP status | Examples |
| --- | --- |
| 400 | Missing/empty file, extra fields/files, malformed multipart |
| 408 | Incomplete body timed out |
| 413 | File or whole request exceeds its limit |
| 415 | Non-multipart, encoded body, invalid extension/MIME/signature |
| 503 | Both demo upload slots are occupied |

Incomplete rejected connections are closed instead of draining unbounded input.
A client that disconnects cannot receive a JSON response. Invalid HTTP framing
can also be rejected by Node before Express receives the request.

## Manual Postman checks

1. Start the backend and create a POST to
   `http://localhost:5000/api/reports/upload` (adjust for `PORT`).
2. Under **Body → form-data**, add key `report`, change its type to **File**, and
   select a synthetic/demo PDF, JPEG, or PNG. Let Postman set Content-Type and its
   boundary automatically. Do not add other fields.
3. Send and check HTTP 200, the sanitized filename/size/detected type, the demo-only
   message, and `Cache-Control: no-store`. There is no saved file to retrieve.
4. Repeat with no file, an empty demo file, an unsupported extension, an incorrect
   part MIME type, two `report` files, and a file field named `other`. Expect the
   corresponding 400/415 response. Renaming a text file to `.pdf` should fail the
   signature check even if its declared type is `application/pdf`.
5. Try a synthetic file larger than 10,000,000 bytes (413), a raw JSON body (415),
   and a manually set multipart Content-Type with no boundary (400).
6. Confirm `GET /api/health` still returns the original success response. The
   frontend remains disconnected from the upload endpoint.

No authentication, durable storage, real booking, AI, or processing is included.
The existing CORS configuration is preserved; CORS is not authentication.

Middleware reference: [Multer documentation](https://github.com/expressjs/multer).
