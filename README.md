# tinylovecomputer

love.exe / merry.exe personalised gift websites, sold on Etsy (TinyLoveComputer).

Hosted on Cloudflare Pages. Pushing to `main` deploys automatically.

- `/make` buyer maker (needs the access code)
- `/g/<code>/` published gifts
- `/admin` order list (needs the admin password)
- `_worker.js` server: needs KV binding `GIFTS` and secrets `ADMIN_KEY`, `ACCESS_CODE`

No build step. Build output directory: `/` (repo root).

## Deploying
Push to `main`. Cloudflare Pages (connected to this repo) rebuilds automatically in about a minute.
Changing a secret or binding in the Cloudflare dashboard only takes effect on the next deployment, so push a commit afterwards.
