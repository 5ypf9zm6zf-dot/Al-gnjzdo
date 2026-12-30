# AI Gnijezdo – EtoMe

Nova, samostalna aplikacija za Ćaća AI.

## Razdvajanje
- Ovaj repozitorij nije povezan s EtoMe24 WWW stranicom.
- Ne koristi postojeći EtoMe24 DNS, domenu ni produkciju.
- Početna aplikacija ne poziva vanjske AI/API servise i ne traži API ključeve.

## Trenutačne mogućnosti
- Responzivno sučelje za razgovor na hrvatskom.
- Offline probni odgovori; aplikacija jasno označava da nema spojen jezični AI model.
- Povijest razgovora sprema se samo u localStorage preglednika na uređaju korisnika.
- Izvoz razgovora u JSON i brisanje lokalne povijesti.
- `/health` i `/api/chat` endpointi. Polje `budgetDirectoryPresent` potvrđuje samo postojanje direktorija `/data`; ne dokazuje da se ledger može čitati/pisati niti da preživljava restart. Prije svake plaćene generacije zaštita zasebno čita i zapisuje ledger te blokira AI ako to ne uspije.

## Privatnost i ograničenja
- Poruke se ne šalju vanjskom AI pružatelju.
- Povijest nije sinkronizirana između uređaja i nije pohranjena na serveru.
- Offline odgovori su ograničeni i nisu zamjena za pravi jezični model.
- Ne unositi osjetljive podatke u probnu verziju.

## Lokalno pokretanje
```bash
npm start
```
Aplikacija sluša port iz `PORT` varijable (zadano 3000).

## Sljedeći koraci
1. Odobriti AI pružatelja i eventualni budžet prije uključivanja pravog modela.
2. Dodati bazu podataka i korisničku autentifikaciju prije server-side memorije.
3. Dodati testove i provjeriti izolaciju prije produkcijskog deploya.

Promjene se prvo pregledavaju kroz zasebnu granu i PR. Produkcijski deploy nije dio ovog PR-a.

## AI provider (prepared, disabled by default)
- Provider selected: Google Gemini Developer API, model fixed to `gemini-3.5-flash-lite` while the budget guard is active.
- Integration is server-side; the API key is never sent to the browser.
- It activates only when both `AI_ENABLED=true` and `GEMINI_API_KEY` are configured in Railway.
- Safeguards: 4,000-character user message, at most 8,000 UTF-8 bytes of prompt, 400 maximum output tokens, 20-second timeout, 5 requests/minute/IP, 30 requests/day and 800 requests/month.
- Before each paid generation, the server calls the unbilled Gemini `countTokens` endpoint, then reserves a conservative cost estimate using a 25% input-token margin and the full 400-token output allowance at published Standard rates ($0.30 input and $2.50 output per million tokens).
- Monthly reservations are stored in `/data/ai-usage.json` on a persistent Railway volume. A filesystem lock directory (`/data/ai-usage.json.lock`) serializes read-check-write reservations across Node processes sharing that same filesystem. The app fails closed if the volume is unavailable, the ledger cannot be read or written, or the lock cannot be acquired/released. Keep the service at one replica: this filesystem lock is not a distributed lock and does not coordinate separate containers or volumes. If a process is killed while holding the lock, the stale lock must be inspected and safely removed by an operator before reservations resume.
- Hard upper ceilings in code: `$3.50/month` reservation cap; 800 requests/month; 30/day; 5/minute/IP; 8,000 UTF-8 input bytes; 400 maximum output tokens. Environment variables may lower these ceilings but cannot raise them. The budget file path is fixed at `/data/ai-usage.json`.
- Before activation, configure a Google Cloud Spend Cap budget scoped to this one project and the Gemini API service; recommended target: `$2.50/month`, if the Google account/project is eligible. Google states that this cap pauses new Gemini API usage when triggered, but reporting latency can still create overages. The app-side guard does not protect a key used outside this app.
- No Google Search grounding, Maps grounding, or other separately billed tools are enabled.
- Do not use the free API tier for a public EEA application without checking Google's current regional and data-use terms. Free-tier content may be used to improve Google products and may be human-reviewed; do not send confidential or sensitive information.
- No key is included and the integration remains OFF. Do not enable it or connect a billed project until the owner has reviewed and accepted the provider's billing and data terms.
