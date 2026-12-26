FROM golang:1.26-alpine AS builder
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/recovery-agent ./cmd/recovery-agent

FROM alpine:3.21
RUN apk --no-cache add ca-certificates docker-cli docker-cli-compose \
    && addgroup -g 10001 -S aegis \
    && adduser -u 10001 -S -D -H -G aegis aegis \
    && mkdir -p /var/lib/aegis-recovery-agent \
    && chown -R aegis:aegis /var/lib/aegis-recovery-agent
COPY --from=builder /out/recovery-agent /usr/local/bin/recovery-agent
USER 10001:10001
ENTRYPOINT ["/usr/local/bin/recovery-agent"]
