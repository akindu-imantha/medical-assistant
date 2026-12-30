# AI Medical Report Assistant

An educational demonstration that explains text from medical reports in English,
Sinhala, or Singlish. It supports synthetic sample reports and user-selected report types
for blood tests, X-rays, CT, MRI, ultrasound, urine tests, and ECGs.

## Run locally

Install the frontend and backend dependencies together from the project root:

```powershell
npm ci
```

Create `backend/.env` from `backend/.env.example`, then add a Gemini or Groq API
key there. Start both frontend and backend with one command:

```powershell
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`).
For a production-style local run, use `npm start`; it builds the frontend and
serves both the UI and API from `http://localhost:5000`.

Never commit or share `.env`. Keep AI keys in backend environment variables;
never put them in frontend code or variables prefixed with `VITE_`.

## Demo workflow

1. Open **Reports** and choose a report type, or load one of the clearly marked
   synthetic samples. Seven sample texts are provided for blood, X-ray, CT, MRI,
   ultrasound, urine, and ECG reports.
2. Alternatively, choose one PDF, JPG, JPEG, or PNG report page. The browser
   extracts PDF text or prepares page images before analysis. DICOM imaging
   files and raw ECG waveform data are not supported.
3. Select English, Sinhala, or Singlish, review the cloud-processing consent, and run the
   explanation. The selected report type guides the AI but is not independently
   verified.
4. Review the report summary, possible unconfirmed causes, questions, and
   specialty options. Doctor search uses current web results with links; verify
   credentials through the linked official sources.
5. Answer follow-up questions in your preferred language. Updating the report
   displays the answers in the chosen explanation language. Expand an original
   answer to check the translation. Language changes use the original replies.
6. In **Appointment Preparation**, choose **Start with AI translation** to
   translate replies into the chat language, or **Continue without AI** to
   keep the visit conversation on the device. The checklist stays on the device.

## Tab sessions and appearance

Refreshing the same tab restores the page, scroll position, report, results,
answers, and appointment preparation. A refresh does not repeat cloud requests.
If a request was interrupted, submit it again when ready.

The app uses session storage for this workspace and the tab's current history
entry for the selected file. The browser must support both for full restoration.
Closing the tab normally ends the session. Browser session recovery can retain
tab data, so use **Clear & start new report** before leaving a shared device.
Clearing the tab cannot recall data already sent to an AI provider.

The header's sun or moon button switches themes. Only the theme and language
preferences use local storage. Printed reports use the light palette.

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

Run all checks from the project root: `npm run check`, `npm test`,
`npm run lint`, and `npm run build`.

## Deploy to Vercel with GitHub Actions

The workflow in `.github/workflows/deploy.yml` runs checks for pull requests
and pushes to `main`. A successful push to `main` deploys the app to Vercel.
The Vercel config builds the Vite frontend as static assets and routes `/api`
requests to the existing Express backend.

1. Import this repository into Vercel and set the project Root Directory to the
   repository root. The checked-in `vercel.json` provides the build settings.
2. In GitHub, add these repository Actions secrets: `VERCEL_TOKEN`,
   `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID`. Find the organization and project
   IDs in the Vercel project settings or its `.vercel/project.json`.
3. In Vercel project **Settings → Environment Variables**, add the AI provider
   keys (`GEMINI_API_KEY_1` and/or `GROQ_API_KEY`) and any optional settings
   such as `AI_PROVIDER`, `GEMINI_MODEL`, and `GROQ_MODEL`. Select Production
   (and Preview if needed), then redeploy after changing variables.
4. Push to `main`, or run the workflow manually on `main`. The deploy job only
   runs after the tests and build pass.

AI keys belong in Vercel's backend runtime environment, not in GitHub Actions
secrets, the repository, or frontend `VITE_` variables. GitHub Actions secrets
are only for authenticating the deployment.
