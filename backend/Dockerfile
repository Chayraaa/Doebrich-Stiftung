FROM python:3.13-slim AS base
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 5000

FROM base AS development
RUN pip install --no-cache-dir -r requirements-dev.txt
CMD ["flask", "--app", "wsgi", "run", "--debug", "--host=0.0.0.0"]

FROM base AS production
USER 10001
CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "2", "wsgi:app"]
