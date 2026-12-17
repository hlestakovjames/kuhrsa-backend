# KUHRSA self-contained attachment scanner

This container runs the authenticated HTTP adapter and the ClamAV daemon together. It does not require a second container or expose the ClamAV TCP port outside the container. No paid scanning API is used.

## Run locally

1. Install Docker Engine and the Compose plugin.
2. Generate a random secret of at least 32 characters and put it in a local .env file (never commit it):

    ATTACHMENT_SCANNER_TOKEN=replace-with-a-long-random-secret

3. Start the container:

    docker compose up -d --build
    docker compose logs -f attachment-scanner

The first start downloads the ClamAV signature database before the HTTP endpoint becomes healthy. Later starts refresh signatures in the background. The container fails to start if the initial signature download or ClamAV readiness check fails.

## Render deployment constraints

The Dockerfile is self-contained and can be built as a Render Docker web service. However, do not deploy this ClamAV workload on Render Free as a production scanner. Render Free web services have 512 MB RAM, while ClamAV signature loading and scanning need materially more memory and may cause the service to be killed. Free web services also sleep after inactivity, which is unsuitable for dependable malware scanning.

Use a continuously running host with adequate memory (plan for at least 3 GiB RAM (4 GiB preferred) and validate under concurrent scan load) or a paid Render instance only after explicit budget approval. The existing kuhrsa-api Render service is unrelated and must remain untouched.

## Connect the KUHRSA backend

Expose the scanner only through HTTPS. Configure these backend environment variables in the backend hosting environment:

- ATTACHMENT_SCANNER_URL=https://your-private-scanner-host/scan
- ATTACHMENT_SCANNER_TOKEN = the same secret configured on the scanner host.

The API sends raw file bytes as application/octet-stream with a bearer token. The service returns exactly {"status":"clean"} or {"status":"infected"}; scanner failures return HTTP 503 and the backend keeps the attachment quarantined.

## Security and operations

- ClamAV listens only on container loopback at port 3310; it is not published.
- The HTTP endpoint requires a bearer token of at least 32 characters.
- Use HTTPS at the public edge, rotate the token in both places together, and never log secrets or presigned URLs.
- Keep ClamAV signatures updated and monitor container logs.
- Do not mark files available manually. The backend only accepts an explicit clean scanner result.
- The scanner handles files up to 10 MiB, matching the backend per-file upload limit.
