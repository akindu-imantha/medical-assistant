# Backend demo API

The backend includes AI explanation endpoints and a separate demo upload
validation endpoint. This is a prototype, not a production medical-data service.
Use synthetic or demonstration reports only. It cannot determine whether a
document contains real patient information.

## Run and check

From `backend`, run `npm run dev` (or `npm start`). Configuration still comes from
`.env`, using the existing `PORT` and `FRONTEND_URL` settings.

- `npm test`: Node's built-in runner exercises the HTTP endpoint with generated,
  in-memory PDF/JPEG/PNG fixtures. Limit tests pad generated buffers; they create
  no fixture files. No extra test dependencies are required.
- `npm run check`: syntax-checks the backend application and upload modules.

## AI report demo

The frontend reads selectable PDF text or prepares page images in the browser,
then sends report content to the backend for AI explanation. The selected
modality is passed as context for blood, X-ray, CT, MRI, ultrasound, urine, or
ECG reports. It does not independently verify the selected type. The prototype
does not support DICOM image files or raw ECG waveform analysis.

AI analysis requires a configured cloud provider key in `.env` and network
access. With `AI_PROVIDER=auto` and both providers configured, report and
translation requests give Gemini up to 12 seconds before switching to Groq
on a timeout. The providers and retries share 55 seconds, leaving time for
transfer before the browser's 70-second timeout. Doctor search uses Gemini Google Search
grounding to return current links. Search results are not endorsements; verify
practitioner registration and facility information through linked official
sources.

The API routes used by the demo are:

- `POST /api/ai/analyze-report`: report text or page images, language, consent,
  and optional report type; returns summary sections, possible unconfirmed
  causes, follow-up questions, and specialty options.
- `POST /api/ai/translate-report-analysis` translates the existing explanation
  and the original Q&A into the selected language.
- `POST /api/ai/report-follow-up` uses optional symptom details and answers in
  any input language. It returns the original `answer_history` and a separate
  `translated_history` for display. The server checks that each translated pair
  has the correct index. It checks script, numbers, and some common Singlish
  phrases, including an explicit denial of fever. Ambiguous translations can
  still be incorrect. Review the original before relying on a translation.
- `POST /api/ai/translate-visit-answers` accepts explicit `consent: true`, a
  target `language` (`en`, `si`, or `singlish`), and up to four `items` with
  `question` and `answer` strings. It returns translated answers in input order.
  A small vocabulary handles standalone day and time phrases such as
  `iye ude` without a cloud request. Only remaining answers and their context
  go to the model. If validation fails, the server requests one correction within
  the same time limit. If that also fails the user can edit the original draft.
- `POST /api/ai/providers`: searches current web listings for a requested
  specialty and Sri Lankan district.
- `GET /api/ai/status`: checks configured provider/model availability.

These features provide educational suggestions only. AI results may be
incorrect or incomplete, are not confirmed diagnoses, and must be reviewed by a
qualified medical professional. Do not use this prototype to choose treatment or
medication, and do not send real patient data.

## Gemini API key rotation

Set `AI_PROVIDER=gemini` (or `auto`) and add keys to `GEMINI_API_KEY_1`,
`GEMINI_API_KEY_2`, and additional numbered slots in `backend/.env`. The backend
reads these values when it starts, so restart it after changing `.env`.

Gemini requests reserve the next configured slot in round-robin order. If a
request is rejected for a retryable key, quota, or temporary provider error, the
backend tries the other configured keys before returning an error. This only
helps when the keys have usable access; multiple keys from one Google project
still share that project's quota. Responses identify the provider, model, and
Gemini key slot used, but never return the API key itself.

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
   frontend's AI analysis workflow is separate from this standalone upload
   validation endpoint.

The upload endpoint has no authentication or durable storage. It validates and
discards files only; it does not extract or process report contents. The
existing CORS configuration is preserved; CORS is not authentication.

Middleware reference: [Multer documentation](https://github.com/expressjs/multer).
