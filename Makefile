PLUGIN_ID := close-thread
PLUGIN_VERSION ?= $(shell cd webapp && node scripts/sync-manifest.mjs --print)
BUNDLE_NAME := $(PLUGIN_ID)-$(PLUGIN_VERSION).tar.gz

GO ?= $(shell command -v go 2> /dev/null)

# The OpenSpec CLI the specifications are validated with, pinned: a new
# release of the CLI must not change what CI accepts overnight. CI reaches
# it through `make spec-validate`; bump it here, on purpose.
OPENSPEC := @fission-ai/openspec@2.4.2

# Server binaries to ship, one per platform listed in plugin.json
# (server.executables). Override for a quick local build:
#   make dist PLATFORMS=linux-amd64
PLATFORMS ?= linux-amd64 linux-arm64 darwin-amd64 darwin-arm64

MM_SERVICESETTINGS_SITEURL ?= http://localhost:8065

# The Go tool `make check-style` runs, built with the toolchain go.mod names:
# a tool built with a newer Go cannot read the standard library it analyzes.
GOLANGCI_LINT_VERSION := v2.9.0
GO_TOOLS_TOOLCHAIN := $(shell $(GO) list -m -f '{{.GoVersion}}' 2>/dev/null)
GOLANGCI_LINT := bin/golangci-lint

SERVER_DIST := server/dist
SERVER_COVERAGE := server/coverage.out
SERVER_SOURCES := $(wildcard server/*.go) go.mod go.sum
SERVER_BINARIES := $(addprefix $(SERVER_DIST)/plugin-,$(PLATFORMS))

.PHONY: all apply webapp server bundle dist clean check check-style fix install-go-tools test check-go-mod spec-validate check-spec coverage coverage-badge watch deploy

all: dist

apply:
	cd webapp && node scripts/sync-manifest.mjs

webapp/node_modules: webapp/package.json webapp/package-lock.json
	cd webapp && npm ci

webapp: apply webapp/node_modules
	cd webapp && npm run build

$(SERVER_DIST)/plugin-%: $(SERVER_SOURCES)
	mkdir -p $(SERVER_DIST)
	GOOS=$(firstword $(subst -, ,$*)) GOARCH=$(lastword $(subst -, ,$*)) CGO_ENABLED=0 \
	$(GO) build -trimpath -o $@ ./server

server: $(SERVER_BINARIES)

bundle: webapp server
	rm -rf dist/$(PLUGIN_ID)
	mkdir -p dist/$(PLUGIN_ID)/webapp dist/$(PLUGIN_ID)/server/dist
	cp plugin.json dist/$(PLUGIN_ID)/
	cp -r assets dist/$(PLUGIN_ID)/
	cp -r webapp/dist dist/$(PLUGIN_ID)/webapp/
	# only the platforms just built, in the directory plugin.json names
	cp $(SERVER_BINARIES) dist/$(PLUGIN_ID)/server/dist/
	# ustar format: Mattermost's extractor rejects the pax archives macOS bsdtar writes by default
	cd dist && COPYFILE_DISABLE=1 tar --format=ustar -czf $(BUNDLE_NAME) $(PLUGIN_ID)
	@echo "Plugin bundle: dist/$(BUNDLE_NAME)"

dist: bundle

# Everything a pull request has to pass, in one go.
check: check-style test check-go-mod check-spec

# The Go tool check-style runs, in bin/ (gitignored). Go's build cache makes a
# second call quick.
install-go-tools:
	GOTOOLCHAIN=go$(GO_TOOLS_TOOLCHAIN) GOBIN=$(CURDIR)/bin $(GO) install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@$(GOLANGCI_LINT_VERSION)

# go.mod and go.sum as `go mod tidy` leaves them. On a difference they are left
# as tidy made them, to be looked at.
check-go-mod:
	GOTOOLCHAIN=go$(GO_TOOLS_TOOLCHAIN) $(GO) mod tidy
	git diff --exit-code -- go.mod go.sum

# gofmt from the toolchain that vets: a gofmt missing from the PATH used to
# make the format check pass on an empty list.
check-style: apply webapp/node_modules install-go-tools
	cd webapp && npm run lint && npm run check-types
	cd server && $(GO) vet ./... && test -z "$$("$(shell $(GO) env GOROOT)/bin/gofmt" -l .)"
	GOTOOLCHAIN=go$(GO_TOOLS_TOOLCHAIN) $(GOLANGCI_LINT) run ./server/...

# What a machine can fix: ESLint, gofmt, and what golangci-lint has a fix for.
fix: apply webapp/node_modules install-go-tools
	cd webapp && npm run fix
	"$(shell $(GO) env GOROOT)/bin/gofmt" -w server
	GOTOOLCHAIN=go$(GO_TOOLS_TOOLCHAIN) $(GOLANGCI_LINT) run --fix ./server/...

# The glob is Node's own: a directory given to --test is understood from
# Node 26 only, and CI runs the version webapp/.nvmrc names.
test: apply webapp/node_modules
	$(GO) test ./server/...
	cd webapp && npm run test
	node --test "scripts/*.test.mjs"

spec-validate:
	npx -y $(OPENSPEC) validate --all --strict

# The gate of a pull request, as CI runs it: the specifications validate, and
# a change to what the plugin does comes with an OpenSpec change. BASE_REF is
# the branch the pull request is opened against; origin/main unless said.
check-spec: spec-validate
	BASE_REF=$${BASE_REF:-origin/main} node scripts/check-openspec.mjs

# Coverage of both parts: the statements of the server part — Go writes
# $(SERVER_COVERAGE) — and the lines of the web app (vitest, v8).
coverage: apply webapp/node_modules
	$(GO) test -coverprofile=$(SERVER_COVERAGE) ./server/...
	$(GO) tool cover -func=$(SERVER_COVERAGE) | tail -1
	cd webapp && npm run coverage

# What `make coverage` measured, as the two coverage badges of the README are
# made of (scripts/coverage-badge.mjs). CI publishes them (AGENTS.md).
coverage-badge: coverage
	node scripts/coverage-badge.mjs

watch: apply webapp/node_modules
	cd webapp && npm run build:watch

# -S: a failed upload or enable says why, not only "Error 22".
deploy: dist
	curl -sSf -H "Authorization: Bearer $(MM_ADMIN_TOKEN)" \
	-F plugin=@dist/$(BUNDLE_NAME) -F force=true \
	$(MM_SERVICESETTINGS_SITEURL)/api/v4/plugins
	curl -sSf -X POST -H "Authorization: Bearer $(MM_ADMIN_TOKEN)" \
	$(MM_SERVICESETTINGS_SITEURL)/api/v4/plugins/$(PLUGIN_ID)/enable
	@echo "Deployed and enabled $(PLUGIN_ID) on $(MM_SERVICESETTINGS_SITEURL)"

clean:
	rm -rf dist $(SERVER_DIST) webapp/dist webapp/node_modules bin
	rm -f $(SERVER_COVERAGE)
