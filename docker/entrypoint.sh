#!/bin/bash
set -e

if [ -z "$DISABLE_NGINX" ]; then
  # Enable nginx access log to stdout if requested
  if [ "$FAUCET_NGINX_LOG" = "1" ]; then
    sed -i 's/access_log off/access_log \/dev\/stdout/' /etc/nginx/conf.d/default.conf
  fi

  # Override server port and proxy offset for internal nginx proxy
  export FAUCET_SERVER_PORT=8082
  export FAUCET_HTTP_PROXY_OFFSET=1

  # Start nginx in background
  nginx -g 'daemon off;' &
  NGINX_PID=$!
fi

# Forward signals to child processes for graceful shutdown
trap 'kill "$NODE_PID" ${NGINX_PID:+"$NGINX_PID"} 2>/dev/null || true; wait; exit' SIGTERM SIGINT

# Start the Node.js backend in foreground
node --no-deprecation /app/bundle/powfaucet.cjs "$@" &
NODE_PID=$!
EXIT_CODE=0
wait "$NODE_PID" || EXIT_CODE=$?

# Kill nginx when node exits (if running)
if [ -n "${NGINX_PID:-}" ]; then
  kill "$NGINX_PID" 2>/dev/null || true
  wait "$NGINX_PID" 2>/dev/null || true
fi
exit "$EXIT_CODE"
