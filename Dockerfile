FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DATABASE_PATH=/data/eshop.db

WORKDIR /app
COPY deploy/requirements.txt ./deploy/
RUN pip install --no-cache-dir -r deploy/requirements.txt \
    && command -v setpriv \
    && mkdir -p /data

COPY app.py ./
COPY backend/ ./backend/
COPY public/ ./public/
COPY deploy/wsgi.py ./deploy/

# Railway mounts the volume as root. Drop privileges before running Gunicorn.
CMD ["sh", "-c", "chown 10001:10001 /data && exec setpriv --reuid=10001 --regid=10001 --clear-groups --no-new-privs gunicorn --workers 1 --bind 0.0.0.0:${PORT:-3000} 'deploy.wsgi:create_application()'"]
