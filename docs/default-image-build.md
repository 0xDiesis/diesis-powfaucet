# Default image build

Use the Node release in `.node-version` and the pnpm release in `package.json`.
The server and browser client each have a standalone pnpm workspace and
lockfile. Both install a hoisted dependency tree.

```sh
pnpm install --frozen-lockfile
pnpm --dir faucet-client install --frozen-lockfile
pnpm run test-build-client
pnpm test
pnpm run build
pnpm run bundle
pnpm --dir faucet-client run check-types
pnpm run build-client
docker build -t powfaucet:local .
docker run --rm --network none -e DISABLE_NGINX=1 powfaucet:local runtime-info
```

The client build checks webpack's result and verifies the required CSS, browser
bundle, and workers before copying them to `static/`. The client tests cover
compiler errors and missing output with an existing build in place.

The Docker stages use the same frozen installs with dependency lifecycle scripts
disabled. They package the checked-in worker libraries. To rebuild a worker,
use the separate toolchain and lockfile under `faucet-wasm/` for that library.

The v2 release workflows build the server bundle and browser assets from these
lockfiles, then verify the packaged Linux and Windows executables. The old v1
workflow is archived under `docs/legacy-workflows/`.
