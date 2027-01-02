COVERAGE = 80
BUDGET = 6500

.PHONY: release-ready
release-ready:
	bash .github/release-ready.sh

lint build: release-ready
