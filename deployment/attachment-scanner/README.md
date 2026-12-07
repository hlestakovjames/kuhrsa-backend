# KUHRSA self-hosted attachment scanner

This small HTTP adapter forwards uploaded bytes to ClamAV's INSTREAM protocol. It uses no paid scanning API and keeps the ClamAV TCP port inside the Docker network.

## Start

1. Install Docker Engine and the Compose plugin on a host you control.
2. Generate a random secret of at least 32 characters and put it in a local `.env` file (never commit it):

```dotenv
ATTACHMENT_SCANNER_TOKEN=replace-with-a-long-random-secret
```

3. Start the services:

```sh
docker compose up -d --build
docker compose logs -f clamav
```

ClamAV downloads its signature database on first startup. The scanner waits for ClamAV health before starting. Initial signature download can take several minutes.

## Connect the KUHRSA backend

Expose the scanner through a trusted HTTPS reverse proxy. Do not expose plain HTTP port 8080 to the public internet. Then configure these backend environment variables in the backend hosting environment:

- `ATTACHMENT_SCANNER_URL=https://your-private-scanner-host/scan`
- `ATTACHMENT_SCANNER_TOKEN` = the same secret from the scanner host's local `.env` file.

The API sends raw file bytes as `application/octet-stream` with a bearer token. This service returns exactly `{"status":"clean"}` or `{"status":"infected"}`; scanner failures return HTTP 503 and the backend keeps the attachment quarantined.

## Security and operations

- Keep port 3310 private to the Docker network.
- Port 8080 is bound to loopback only; terminate TLS and apply access restrictions at the reverse proxy.
- Use a strong unique token and rotate it in both places together.
- Keep ClamAV signatures updated and monitor the container logs.
- Do not mark files available manually. The backend only accepts a clean scanner result.
- This scanner handles files up to 10 MiB, matching the backend's per-file upload limit.
