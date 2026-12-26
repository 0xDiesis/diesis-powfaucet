# Shared build toolchain
FROM --platform=$BUILDPLATFORM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS build-env
RUN npm install --global --ignore-scripts pnpm@12.6.0
WORKDIR /build

# Build the server
FROM build-env AS build-server-env
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY ./libs libs
COPY ./tsconfig.json .
COPY ./webpack.config.js .
COPY ./src src
RUN pnpm run bundle

# Build the browser assets
FROM build-env AS build-client-env
COPY faucet-client/package.json faucet-client/pnpm-lock.yaml faucet-client/pnpm-workspace.yaml ./faucet-client/
RUN pnpm --dir faucet-client install --frozen-lockfile
COPY ./libs libs
COPY ./static static
COPY ./faucet-client faucet-client
RUN pnpm --dir faucet-client run build

# final stage
FROM nginxinc/nginx-unprivileged:1.27@sha256:f9dfa9c20b2b0b7c5cc830374f22f23dee3f750b6c5291ca7e0330b5c88e6403

USER root

# Copy Node and install its runtime libraries and CA certificates.
COPY --from=node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e /usr/local/bin/node /usr/local/bin/node
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libatomic1 \
    && rm -rf /var/lib/apt/lists/* \
    && update-ca-certificates \
    && node --version

WORKDIR /app
COPY --from=build-server-env /build/bundle ./bundle
COPY --from=build-client-env /build/static ./static
COPY ./faucet-config.example.yaml .
RUN install -o nginx -g nginx -m 0644 ./static/index.html ./static/index.seo.html

# Writable data directory for config, database, and other runtime files
RUN install -d -o nginx -g nginx -m 0755 /data

# nginx config: serves static files directly, proxies /api/ and /ws/ to node backend
COPY ./docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 ./docker/entrypoint.sh /entrypoint.sh

USER nginx
WORKDIR /data

EXPOSE 8080
STOPSIGNAL SIGTERM
ENTRYPOINT [ "/entrypoint.sh" ]
