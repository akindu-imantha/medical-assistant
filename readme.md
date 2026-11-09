# AI Medical Report Assistant

An educational demonstration that explains text from medical reports in English
or Sinhala. It supports synthetic sample reports and user-selected report types
for blood tests, X-rays, CT, MRI, ultrasound, urine tests, and ECGs.

## Run locally

Use two terminals from the project root.

Backend:

```powershell
cd backend
Copy-Item .env.example .env
npm install
npm run dev
```

Add a Gemini or Groq key to `backend/.env` and restart the backend to use cloud
analysis. Never commit or share `.env`. Keep API keys on the backend; do not put
them in frontend code.

Frontend:

```powershell
cd frontend
npm install
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`). The
frontend proxies `/api` requests to `http://localhost:5000`.

## Demo workflow

1. Open **Reports** and choose a report type, or load one of the clearly marked
   synthetic samples. Seven sample texts are provided for blood, X-ray, CT, MRI,
   ultrasound, urine, and ECG reports.
2. Alternatively, choose one PDF, JPG, JPEG, or PNG report page. The browser
   extracts PDF text or prepares page images before analysis. DICOM imaging
   files and raw ECG waveform data are not supported.
3. Select English or Sinhala, review the cloud-processing consent, and run the
   explanation. The selected report type guides the AI but is not independently
   verified.
4. Review the report summary, possible unconfirmed causes, questions, and
   specialty options. Doctor search uses current web results with links; verify
   credentials through the linked official sources.
5. Add optional symptom or injury details and answer follow-up questions to
   update the explanation.

Cloud keys and an active provider connection are required for live AI analysis
and doctor search. The synthetic samples are local demonstration inputs; tests
do not make external AI calls.

## Safety and scope

This project is a prototype for education and software demonstration, not a
clinical decision system. AI output can be wrong or incomplete. Possible causes
are not confirmed diagnoses, and every result requires review by a qualified
medical professional. Do not use the system to decide on treatment or
medication. Do not upload real patient reports or personal medical information.

The separate `/api/reports/upload` endpoint only validates and discards a demo
file. The analysis workflow uses the AI JSON endpoints described in
[backend/README.md](./backend/README.md).

## Checks

```powershell
cd backend
npm test
npm run check
cd ../frontend
npm run lint
npm run build
```
