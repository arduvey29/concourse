# Stage 1: Build React client
FROM node:18-alpine AS builder
WORKDIR /build
COPY client/package*.json ./
RUN npm ci --silent
COPY client/ ./
RUN npm run build

# Stage 2: Production server
FROM node:18-alpine AS runner
WORKDIR /app

RUN addgroup -S concourse && adduser -S concourse -G concourse

COPY server/package*.json ./
RUN npm ci --omit=dev --silent
COPY server/ ./
COPY --from=builder /build/dist ./public

RUN chown -R concourse:concourse /app
USER concourse

ENV PORT=8080
ENV NODE_ENV=production
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:8080/health || exit 1

CMD ["node", "index.js"]
