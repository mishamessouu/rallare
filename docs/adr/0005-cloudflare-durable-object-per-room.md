---
status: accepted
---

# One Cloudflare Durable Object per Room

Each Room runs as one Cloudflare Durable Object that holds its Game state in memory and in its own storage, and the client is static files on the same Worker. It is free at our scale, nothing runs on anyone's home machine, and a Room survives a restart. The alternatives were a Node server on a home box behind a tunnel (one person's machine becomes everyone's outage) and a paid server (cost and upkeep for a game among friends). The first server pull request proved it with `wrangler dev` and local workerd tests in `apps/server`.
