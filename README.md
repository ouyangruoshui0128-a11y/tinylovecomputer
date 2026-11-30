# tinylovecomputer

love.exe / merry.exe personalised gift websites, sold on Etsy (TinyLoveComputer).

Hosted on Cloudflare Pages. Pushing to `main` deploys automatically.

- `/make` buyer maker (needs the access code)
- `/g/<code>/` published gifts
- `/admin` order list (needs the admin password)
- `_worker.js` server: needs KV binding `GIFTS` and secrets `ADMIN_KEY`, `ACCESS_CODE`

No build step. Build output directory: `/` (repo root).
