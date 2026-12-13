# Common tasks. Run `make help` for the list.
BACKEND  := backend
FRONTEND := frontend
PY       := $(BACKEND)/.venv/bin/python

.PHONY: help setup serve poll sample dev-frontend build test lint clean

help:            ## Show this help
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-14s %s\n", $$1, $$2}'

setup:           ## Create the Python venv, install backend + frontend deps, build the dashboard
	python3 -m venv $(BACKEND)/.venv
	$(PY) -m pip install -q -e "$(BACKEND)[dev]"
	cd $(FRONTEND) && npm install
	cd $(FRONTEND) && npm run build
	@test -f $(BACKEND)/.env || (cp $(BACKEND)/.env.example $(BACKEND)/.env && echo "Created backend/.env: fill in your SmartESS login")

serve:           ## API + dashboard + poller on http://127.0.0.1:8000
	cd $(BACKEND) && .venv/bin/solar-monitor serve

poll:            ## Run one poll (with history backfill) and exit
	cd $(BACKEND) && .venv/bin/solar-monitor poll --once

sample:          ## Save redacted raw cloud responses to backend/samples/
	cd $(BACKEND) && .venv/bin/solar-monitor sample --all

dev-frontend:    ## Frontend with hot reload on http://127.0.0.1:5173 (needs `make serve` running)
	cd $(FRONTEND) && npm run dev

build:           ## Build the dashboard into frontend/dist (served by the backend)
	cd $(FRONTEND) && npm run build

test:            ## Backend tests + frontend type-check/build
	cd $(BACKEND) && .venv/bin/python -m pytest -q
	cd $(FRONTEND) && npm run build

lint:            ## Frontend lint
	cd $(FRONTEND) && npm run lint

clean:           ## Remove build output (keeps data, .env and token cache)
	rm -rf $(FRONTEND)/dist $(BACKEND)/build $(BACKEND)/src/*.egg-info
	find $(BACKEND) -name __pycache__ -type d -prune -exec rm -rf {} +
