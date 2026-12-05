FROM python:3.12-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends clamav clamav-daemon \
    && rm -rf /var/lib/apt/lists/* \
    && sed -i 's/^Example/#Example/' /etc/clamav/clamd.conf \
    && sed -i 's/^#TCPSocket 3310/TCPSocket 3310/' /etc/clamav/clamd.conf \
    && sed -i 's/^#TCPAddr 127.0.0.1/TCPAddr 127.0.0.1/' /etc/clamav/clamd.conf \
    && sed -i 's/^#Foreground yes/Foreground yes/' /etc/clamav/clamd.conf \
    && sed -i 's|^#NotifyClamd .*|NotifyClamd /etc/clamav/clamd.conf|' /etc/clamav/freshclam.conf

WORKDIR /app
COPY scanner.py /app/scanner.py
COPY entrypoint.sh /app/entrypoint.sh
RUN python -m py_compile /app/scanner.py && chmod +x /app/entrypoint.sh

ENV PORT=8080 CLAMD_HOST=127.0.0.1 CLAMD_PORT=3310
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=180s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=4)"
CMD ["/app/entrypoint.sh"]
