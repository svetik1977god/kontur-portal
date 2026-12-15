FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8775 \
    DATA_DIR=/data

WORKDIR /app

COPY server.py docker-entrypoint.py check_access.py smoke_check.py ./
COPY web ./web

RUN useradd --create-home --uid 10001 portal \
    && mkdir -p /data \
    && chown -R portal:portal /data /app

USER portal
VOLUME ["/data"]
EXPOSE 8775

ENTRYPOINT ["python", "docker-entrypoint.py"]
