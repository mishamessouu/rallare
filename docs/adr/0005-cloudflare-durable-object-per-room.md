---
status: proposed
---

# One Cloudflare Durable Object per Room

Each Room runs as one Cloudflare Durable Object that holds its Game state in memory and in its own storage, and the client is static on Cloudflare Pages. It is free at our scale, nothing runs on anyone's home machine, and a Room survives a restart. The alternatives were a Node server on a home box behind a tunnel (one person's machine becomes everyone's outage) and a paid server (cost and upkeep for a game among friends). It is proposed until the first server pull request proves it with `wrangler dev`.
