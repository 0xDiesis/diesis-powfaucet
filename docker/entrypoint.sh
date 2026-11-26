#!/bin/bash
set -e

if [[ -n ${DISABLE_NGINX:-} ]]; then
  exec node --no-deprecation /app/bundle/powfaucet.cjs "$@"
fi

if [[ ${FAUCET_NGINX_LOG:-} == 1 ]]; then
  sed -i 's/access_log off/access_log \/dev\/stdout/' /etc/nginx/conf.d/default.conf
fi

export FAUCET_SERVER_PORT=8082
export FAUCET_HTTP_PROXY_OFFSET=1

stop_services() {
  trap '' TERM INT QUIT
  trap - CHLD
  if [[ -n $nginx_pid ]]; then
    kill -QUIT "$nginx_pid" 2>/dev/null || true
  fi
  if [[ -n $node_pid ]]; then
    kill -TERM "$node_pid" 2>/dev/null || true
  fi
  wait
}

check_services() {
  local status=0
  if ! kill -0 "$nginx_pid" 2>/dev/null; then
    wait "$nginx_pid" || status=$?
    nginx_pid=
  elif ! kill -0 "$node_pid" 2>/dev/null; then
    wait "$node_pid" || status=$?
    node_pid=
  else
    return 0
  fi

  stop_services
  # Either service exiting on its own makes the container unhealthy.
  exit "$((status == 0 ? 1 : status))"
}

# Defer signals during startup until both child PIDs have been recorded.
stopping=false
trap 'stopping=true' TERM INT QUIT

nginx -g 'daemon off;' &
nginx_pid=$!
node --no-deprecation /app/bundle/powfaucet.cjs "$@" &
node_pid=$!

trap 'stop_services; exit 0' TERM INT QUIT
if [[ $stopping == true ]]; then
  stop_services
  exit 0
fi

trap check_services CHLD
# Catch a child that finished before the SIGCHLD trap was installed.
check_services
wait
