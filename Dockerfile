FROM node:24-bookworm-slim AS ui
WORKDIR /ui
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt ./
RUN python -m pip install --no-cache-dir -r requirements.txt && \
    useradd --system --uid 10001 manager && mkdir /saves && chown manager /saves
COPY src/ src/
COPY data/ data/
COPY --from=ui /ui/dist/ web/dist/
ENV COTLETICO_DB=/saves/saves.sqlite PYTHONDONTWRITEBYTECODE=1
USER manager
EXPOSE 8822
CMD ["python", "-m", "uvicorn", "src.api:app", "--host", "0.0.0.0", "--port", "8822"]
