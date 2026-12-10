# VeriClaim frontend

This Next.js app presents results from the FastAPI backend. It does not calculate coverage, fraud risk, deductibles, or photo detections.

## Local run

Run `make setup` from the repository root, then start `make backend` and `make frontend` in separate terminals. Open <http://127.0.0.1:3000>.

Set `API_BASE_URL` to the backend origin if it is not `http://127.0.0.1:9000`. In production, set it **when building** because Next.js compiles the `/api` rewrite into the build.

## Integration boundary

- `lib/claim-api.ts` owns API paths, request errors, and response types.
- `app/claims/new/page.tsx` owns form state and sends the form, estimate, and optional photo as multipart data.
- `app/claim-result.tsx` renders the decision and evidence returned by the backend.
- `app/photo-evidence.tsx` renders the image finding and boxes from `photo_analysis`; it does not infer damage itself.
- `next.config.ts` proxies `/api/*` to the backend. Browser code uses relative `/api` URLs.

When adding another AI stage, extend the backend response first, then update the response type and add a focused result component. Keep the decision logic in FastAPI so both frontends and tests use the same rules.

See [API.md](../API.md) for API requests and [PROJECT.md](../PROJECT.md) for the claim workflow.
