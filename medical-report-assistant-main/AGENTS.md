
# AI Medical Report Assistant

## Technology Stack
- Frontend: React + Vite
- Backend: Node.js + Express
- Language: JavaScript

## Project Structure
- frontend/: React user interface
- backend/: Express API

## Development Guidelines
1. Read the existing code before modifying it.
2. Implement one feature at a time.
3. Keep the code beginner-friendly.
4. Explain important code changes.
5. Preserve existing working functionality.
6. Never expose API keys or environment secrets.
7. Use synthetic medical reports for development.
8. This is a clinical decision-support prototype: it may present a short list of unconfirmed possible causes for a qualified clinician to review, but must never present a definitive diagnosis or give treatment, medicine, or dosage advice. Ask follow-up questions when the report alone is insufficient, and clearly state uncertainty.
9. Doctor and hospital search results must come from current, linked sources, not model memory. Label them as search results rather than endorsements, and link to SLMC, Ministry of Health, and PHSRC sources for verification.
10. Run relevant tests after making changes.
11. Ask before installing major dependencies.

## Development Commands

Frontend:
cd frontend
npm run dev

Backend:
cd backend
npm run dev
