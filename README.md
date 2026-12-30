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
- `/health` i `/api/chat` endpointi.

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
