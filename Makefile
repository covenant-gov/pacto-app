.PHONY: help install relay-free-harness-seed check-cargo-cap ensure-cargo-cap cap-cargo dev dev-isolated dev-sandbox dev-sandbox-fresh dev-sandbox-pair dev-sandbox-seeded dev-account dev-buddy dev-world dev-world-reclaim build preview test validate check lint format rust-test rust-check rust-fmt rust-clippy new-migration e2e e2e-install e2e-tauri release-symbol-check clean clean-cargo sweep-cargo distclean tauri-info signer-key

# Default target shows available commands.
help:
	@echo "Pacto — available make targets"
	@echo ""
	@echo "  install      install Node/Rust dependencies"
	@echo "  dev          run the desktop app in development mode (auto-isolated per branch, except main)"
	@echo "  dev-isolated  run desktop app with isolated storage (always; used by pnpm tauri:dev:iso)"
	@echo "  dev-sandbox  run the desktop app against a throwaway account for MCP-driven UI verification"
	@echo "  dev-sandbox-pair    launch Host (solo) + Guest (alice) sandboxes with distinct autologin mnemonics"
	@echo "  dev-sandbox-seeded  dev-sandbox, pre-seeded and already logged in -- no env vars to remember"
	@echo "  dev-account  run the desktop app against the persistent, reusable primary test account"
	@echo "  dev-buddy    run the desktop app against the persistent, reusable secondary test account"
	@echo "  dev-world          populate this worktree's sandbox with a joined squad via the sibling pacto-dev-env orchestrator"
	@echo "  dev-world-reclaim  remove this worktree's sandbox via the sibling pacto-dev-env orchestrator"
	@echo "  (main make dev / sandbox / account / buddy / world auto-refuse when src-tauri/target exceeds CARGO_TARGET_CAP_GB; dev-isolated and non-main make dev reclaim then re-check)"
	@echo ""
	@echo "  build        build production frontend + Tauri app"
	@echo "  preview      serve the built static frontend (no Tauri shell)"
	@echo ""
	@echo "  test         run frontend and backend test suites"
	@echo "  validate     run all local quality gates (lint, typecheck, tests, rust checks)"
	@echo "  check        typecheck the SvelteKit frontend"
	@echo "  lint         lint the frontend with ESLint"
	@echo "  format       format frontend and Rust sources"
	@echo ""
	@echo "  rust-test    run cargo test in src-tauri"
	@echo "  relay-free-harness-seed  seed a populated sandbox with no docker/network"
	@echo "  rust-check   cargo check the Rust backend"
	@echo "  rust-fmt     format Rust sources with rustfmt"
	@echo "  rust-clippy  lint Rust sources with clippy"
	@echo "  new-migration  create a new UTC-timestamp-versioned refinery migration file (name=<snake_case_description>)"
	@echo ""
	@echo "  e2e          run Playwright smoke tests against the agent build"
	@echo "  e2e-install  install Playwright browsers"
	@echo "  e2e-tauri    run the real-Tauri MCP-driven end-to-end harness"
	@echo "  release-symbol-check  verify release binary has no debug-only symbols"
	@echo ""
	@echo "  clean        remove build artifacts and caches"
	@echo "  clean-cargo  remove only the Rust target dir (keeps sandboxes and node_modules)"
	@echo "  sweep-cargo  drop Rust artifacts unused for CARGO_SWEEP_DAYS days (default 7; needs cargo-sweep)"
	@echo "  check-cargo-cap  refuse if cargo target exceeds CARGO_TARGET_CAP_GB (default 25)"
	@echo "  ensure-cargo-cap  reclaim LRU artifacts when over cap, then refuse if still over (used by dev-isolated)"
	@echo "  cap-cargo    drop LRU cargo artifacts until under CARGO_TARGET_CAP_GB (needs cargo-sweep)"
	@echo "  distclean    deep clean, including node_modules and Cargo targets"
	@echo "  tauri-info   print Tauri environment diagnostics"
	@echo "  signer-key   generate a new Tauri updater signing key"

install:
	pnpm install --frozen-lockfile
	cd src-tauri && cargo fetch

# Persistent per-branch data dir, so switching branches with different DB
# migrations never trips the storage-format update gate (a newer branch's
# schema blocking an older one, or vice versa). `main` keeps the real,
# stable account at the OS-default location with today's exact ports;
# every other branch gets its own isolated, persistent test_fixtures/ dir
# and its own branch-hashed port set (scripts/dev-ports.mjs) so parallel
# worktrees never collide on ports either. Not swept by `make clean`;
# delete test_fixtures/ manually to reset.
#
# Every dev target passes `-f local-relay-tls`. Without it the relay websocket
# validates against the compiled-in Mozilla roots only and refuses a
# locally-issued `wss://` relay with `UnknownIssuer`, whatever the OS trust
# store says. Deliberately not a default feature: see src-tauri/Cargo.toml.
#
# Desktop-dev entrypoints gate on CARGO_TARGET_CAP_GB
# (see docs/build/CARGO_TARGETS.md). Isolated launches reclaim first.
CARGO_TARGET_CAP_GB ?= 25

check-cargo-cap:
	CARGO_TARGET_CAP_GB=$(CARGO_TARGET_CAP_GB) ./scripts/cargo-target-clean.sh check

ensure-cargo-cap:
	CARGO_TARGET_CAP_GB=$(CARGO_TARGET_CAP_GB) ./scripts/cargo-target-clean.sh ensure

cap-cargo:
	CARGO_TARGET_CAP_GB=$(CARGO_TARGET_CAP_GB) ./scripts/cargo-target-clean.sh cap

dev:
	@branch=$$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo detached); \
	if [ "$$branch" = "main" ]; then \
		$(MAKE) check-cargo-cap || exit 1; \
		pnpm tauri dev -f local-relay-tls; \
	else \
		$(MAKE) dev-isolated; \
	fi

# Always-isolated desktop dev (every branch including main). Used by pnpm tauri:dev:iso.
# Same per-branch test_fixtures root and port hashing as non-main make dev.
dev-isolated: ensure-cargo-cap
	@branch=$$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo detached); \
	slug=$$(node -e "import('./scripts/dev-ports.mjs').then(m => process.stdout.write(m.slugForBranch(process.argv[1])))" "$$branch"); \
	eval "$$(node scripts/dev-ports.mjs --export --branch "$$branch")"; \
	mkdir -p test_fixtures; \
	echo "make dev-isolated: branch '$$branch' -> port index $$PACTO_DEV_PORT_INDEX, isolated data dir test_fixtures/dev-branch-$$slug"; \
	echo "  devServer=$$PACTO_DEV_PORT hmr=$$PACTO_DEV_HMR_PORT mcpBridge=$$PACTO_MCP_BRIDGE_PORT"; \
	PACTO_TEST_SANDBOX_ROOT="$(CURDIR)/test_fixtures/dev-branch-$$slug" \
	pnpm tauri dev -f local-relay-tls --config '{"build":{"devUrl":"http://localhost:'"$$PACTO_DEV_PORT"'"}}'

# Isolated sandbox account for agent-driven MCP verification (docs/TAURI_MCP_INTEGRATION.md).
# Avoids colliding with a real dev account whose PIN nobody remembers.
#
# The root is branch-scoped and stable, never timestamped. A fresh root each
# launch orphans the MLS key store holding the keypackage private key, so a
# welcome issued against the previous run's keypackage fails with "No matching
# key package was found in the key store" -- a delivery bug that isn't one.
# Branch-scoping also keeps a newer branch's migrations from tripping the
# storage-format gate on an older one, same reasoning as `dev` above.
#
# PERSONA names a second, third, ... identity on the same branch:
#   PERSONA=alice make dev-sandbox
# Each persona gets its own account, data dir, and derived port set, so two
# can run side by side and invite each other. Personas are stable by design:
# relaunching returns to the same identity. Wipe one with `dev-sandbox-fresh`,
# all of them with `make clean`.
PERSONA ?= solo
dev-sandbox: check-cargo-cap
	@branch=$$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo detached); \
	slug=$$(node -e "import('./scripts/dev-ports.mjs').then(m => process.stdout.write(m.slugForBranch(process.argv[1])))" "$$branch"); \
	root="$(CURDIR)/test_sandbox/$$slug/$(PERSONA)"; \
	mkdir -p "$$root"; \
	eval "$$(node scripts/dev-ports.mjs --export --branch "dev-sandbox-$$slug-$(PERSONA)")"; \
	echo "make dev-sandbox: branch '$$branch' persona '$(PERSONA)' -> port index $$PACTO_DEV_PORT_INDEX"; \
	echo "  devServer=$$PACTO_DEV_PORT hmr=$$PACTO_DEV_HMR_PORT mcpBridge=$$PACTO_MCP_BRIDGE_PORT"; \
	echo "  data dir test_sandbox/$$slug/$(PERSONA)"; \
	PACTO_TEST_SANDBOX_ROOT="$$root" PACTO_ALLOW_TEST_AUTH=1 \
	pnpm tauri dev -f local-relay-tls --config '{"build":{"devUrl":"http://localhost:'"$$PACTO_DEV_PORT"'"}}'

# Same persona, wiped first -- for when the fresh-account UI is itself what
# you are testing and an already-authenticated account would skip the flow.
dev-sandbox-fresh:
	@branch=$$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo detached); \
	slug=$$(node -e "import('./scripts/dev-ports.mjs').then(m => process.stdout.write(m.slugForBranch(process.argv[1])))" "$$branch"); \
	echo "removing test_sandbox/$$slug/$(PERSONA)"; \
	rm -rf "$(CURDIR)/test_sandbox/$$slug/$(PERSONA)"
	@$(MAKE) dev-sandbox

# Two side-by-side sandboxes for the multi-instance demo. Distinct BIP-39
# mnemonics (not the Anvil/relay-free-harness fixture) so Host and Guest
# never collapse onto one identity. Waits until both sandbox-handle.json
# files carry an npub, then stays in the foreground.
dev-sandbox-pair: check-cargo-cap
	@./scripts/dev-sandbox-pair.sh

# Seed a populated per-account sandbox with zero network / no docker, through
# the real ingest path. Treat as an ingest+MLS+migrations canary: rumor /
# MlsService / db / MDK changes can break this without touching the harness
# files. Requires a root under test_sandbox/ or test_fixtures/. Opening the
# seeded DB in the live app still needs PACTO_TRUSTED_RELAYS (local) and
# PACTO_DEV_IDENTITY_SANDBOX_ONLY=1 (or the on-disk stamp). SEED_MARKER_VERSION
# lives in src-tauri/src/harness.rs -- bump it when seed semantics change.
relay-free-harness-seed:
	@branch=$$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo detached); \
	slug=$$(node -e "import('./scripts/dev-ports.mjs').then(m => process.stdout.write(m.slugForBranch(process.argv[1])))" "$$branch"); \
	root="$(CURDIR)/test_sandbox/$$slug/relay-free-harness"; \
	mkdir -p "$$root"; \
	echo "relay-free-harness-seed: $$root"; \
	cd src-tauri && cargo run --no-default-features --features relay-free-harness --bin relay-free-harness -- --sandbox-root "$$root"

# One-command populated + authenticated sandbox: seeds (idempotent, ~instant
# on a rerun) then launches dev-sandbox pinned to the relay-free-harness
# persona with its public fixture mnemonic and a local-only relay set
# already wired in -- the exact combination `dev_login` requires to
# authenticate a sandbox-only identity (KD9/R25 refusal). Deliberately a
# separate target from `dev-sandbox`: that one stays blank-slate by default
# so it still serves onboarding-UI testing and multi-persona MLS checks,
# where different personas must NOT collapse onto the same identity.
dev-sandbox-seeded: relay-free-harness-seed
	@PERSONA=relay-free-harness \
	PACTO_TRUSTED_RELAYS=wss://localhost:7001 \
	PACTO_DEV_LOGIN_MNEMONIC="test test test test test test test test test test test junk" \
	$(MAKE) dev-sandbox

# Persistent reusable test identities (docs/TAURI_MCP_INTEGRATION.md). Unlike
# dev-sandbox, these keep the same PIN-protected account, DM history, and
# squad membership across relaunches. Not swept by `make clean`; delete
# test_fixtures/ manually to reset.
dev-account: check-cargo-cap
	@mkdir -p test_fixtures
	@eval "$$(node scripts/dev-ports.mjs --export --branch dev-account)"; \
	echo "make dev-account: port index $$PACTO_DEV_PORT_INDEX -> devServer=$$PACTO_DEV_PORT hmr=$$PACTO_DEV_HMR_PORT mcpBridge=$$PACTO_MCP_BRIDGE_PORT"; \
	PACTO_TEST_SANDBOX_ROOT="$(CURDIR)/test_fixtures/dev-account" \
	pnpm tauri dev -f local-relay-tls --config '{"build":{"devUrl":"http://localhost:'"$$PACTO_DEV_PORT"'"}}'

# Second app window for two-account verification (squad invites, sticker packs,
# DM round-trips). Reuses the debug binary and the Vite server that `dev-account`
# or `dev-sandbox` already started, because a second `pnpm tauri dev` would fight
# over port 1420. Start one of those first, then run this in another terminal.
# Side-by-side instances work because a PACTO_TEST_SANDBOX_ROOT run skips the
# single-instance plugin.
dev-buddy: check-cargo-cap
	@mkdir -p test_fixtures
	@eval "$$(node scripts/dev-ports.mjs --export --branch dev-buddy)"; \
	echo "make dev-buddy: port index $$PACTO_DEV_PORT_INDEX -> devServer=$$PACTO_DEV_PORT hmr=$$PACTO_DEV_HMR_PORT mcpBridge=$$PACTO_MCP_BRIDGE_PORT"; \
	PACTO_TEST_SANDBOX_ROOT="$(CURDIR)/test_fixtures/dev-buddy" \
	pnpm tauri dev -f local-relay-tls --config '{"build":{"devUrl":"http://localhost:'"$$PACTO_DEV_PORT"'"}}'

# Delegates world orchestration to the sibling pacto-dev-env checkout so this
# worktree's branch drives its own populated squad. No gate logic lives here
# -- see pacto-dev-env's dev-world / dev-world-reclaim targets for that; the
# moment this target grows a gate, it belongs upstream instead.
PACTO_DEV_ENV_DIR ?= $(CURDIR)/../pacto-dev-env

dev-world: check-cargo-cap
	@if [ ! -d "$(PACTO_DEV_ENV_DIR)" ] || [ ! -f "$(PACTO_DEV_ENV_DIR)/Makefile" ]; then \
		echo "dev-world: sibling pacto-dev-env checkout not found at $(PACTO_DEV_ENV_DIR)" >&2; \
		echo "  Set PACTO_DEV_ENV_DIR to its location, or clone pacto-dev-env alongside this repo." >&2; \
		exit 1; \
	fi
	@$(MAKE) -C "$(PACTO_DEV_ENV_DIR)" dev-world PACTO_APP_DIR="$(CURDIR)"

dev-world-reclaim:
	@if [ ! -d "$(PACTO_DEV_ENV_DIR)" ] || [ ! -f "$(PACTO_DEV_ENV_DIR)/Makefile" ]; then \
		echo "dev-world-reclaim: sibling pacto-dev-env checkout not found at $(PACTO_DEV_ENV_DIR)" >&2; \
		echo "  Set PACTO_DEV_ENV_DIR to its location, or clone pacto-dev-env alongside this repo." >&2; \
		exit 1; \
	fi
	@$(MAKE) -C "$(PACTO_DEV_ENV_DIR)" dev-world-reclaim PACTO_APP_DIR="$(CURDIR)"

build:
	# Tauri CLI 2.9.x misinterprets CI=1 as --ci=1 (boolean flags only accept
	# true/false), so unset CI and pass --ci explicitly to skip prompts.
	env -u CI pnpm tauri build --ci

preview:
	pnpm preview

test:
	pnpm test
	cd src-tauri && cargo test --no-default-features

validate: lint check test rust-clippy rust-check

check:
	pnpm check

lint:
	pnpm lint

format: rust-fmt
	@echo "Frontend formatting is handled by ESLint; run 'make lint' to verify."
	cd src-tauri && cargo fmt

rust-test:
	cd src-tauri && cargo test --no-default-features

rust-check:
	cd src-tauri && cargo check

rust-fmt:
	cd src-tauri && cargo fmt

rust-clippy:
	cd src-tauri && cargo clippy --all-targets --all-features -- -D warnings

# Creates a new refinery migration file with the UTC-timestamp version
# convention (AGENTS.md), so nobody hand-types a filename and drifts back
# to the sequential numbering that collides across parallel branches.
# Touches mod.rs afterward because refinery's embed_migrations! macro reads
# the directory at compile time with no cargo:rerun-if-changed tracking --
# without it, `cargo test`/`cargo build` can silently reuse a cached build
# that never saw the new file.
# Usage: make new-migration name=dm_deletion_cutoffs
new-migration:
	@if [ -z "$(name)" ]; then \
		echo "Usage: make new-migration name=<snake_case_description>"; \
		exit 1; \
	fi
	@slug=$$(printf '%s' "$(name)" | tr '[:upper:] ' '[:lower:]_' | tr -c 'a-z0-9_' '_' | tr -s '_' | sed 's/^_//; s/_$$//'); \
	if [ -z "$$slug" ]; then \
		echo "name must contain at least one alphanumeric character"; \
		exit 1; \
	fi; \
	version=$$(date -u +%Y%m%d%H%M%S); \
	file="src-tauri/src/migrations/V$${version}__$${slug}.sql"; \
	if [ -e "$$file" ]; then \
		echo "$$file already exists (two migrations in the same second) -- rerun make new-migration"; \
		exit 1; \
	fi; \
	: > "$$file"; \
	touch src-tauri/src/migrations/mod.rs; \
	echo "created $$file"

e2e:
	pnpm build:agent
	pnpm test:e2e

e2e-install:
	pnpm test:e2e:install

e2e-tauri:
	pnpm test:e2e:tauri

release-symbol-check:
	./scripts/check-release-symbols.sh

clean:
	rm -rf build build-agent test-results test_sandbox
	cd src-tauri && cargo clean

# Debug builds leave every superseded fingerprint behind, so the target dir
# grows without bound. See docs/build/CARGO_TARGETS.md.
clean-cargo:
	./scripts/cargo-target-clean.sh clean

CARGO_SWEEP_DAYS ?= 7
sweep-cargo:
	./scripts/cargo-target-clean.sh sweep $(CARGO_SWEEP_DAYS)

distclean: clean
	rm -rf node_modules
	rm -rf src-tauri/target
	rm -rf .svelte-kit
	rm -rf coverage

tauri-info:
	pnpm tauri info

signer-key:
	pnpm tauri signer generate
