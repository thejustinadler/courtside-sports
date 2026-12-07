# Security and privacy

Courtside is intended for localhost or a trusted private network. Do not expose it on a public IP, forward its port, or assume a controller admin code provides transport encryption. The TV display needs read access without a code, so anyone allowed to reach it on the same trusted network can read displayed sports settings and enabled Fantasy matchups. Host browsers and displays only where that is acceptable. For stronger separation, use an isolated network and firewall rules for trusted clients.

Keep the admin code and data volume private. Optional Yahoo credentials are saved server-side with owner-only file permissions; protect the volume and its backups. Local storage is not encrypted by the app. Fantasy connection management requires the admin code and rejects forwarded requests. No account credentials should appear in reports or public logs.

Report suspected exposure privately to the repository maintainer without credentials, league identifiers, home addresses or raw logs. If a credential was ever published, revoke or rotate it; deleting a file or commit does not invalidate a credential.
