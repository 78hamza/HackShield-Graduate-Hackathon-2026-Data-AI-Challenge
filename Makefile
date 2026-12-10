.DEFAULT_GOAL := help

UV ?= uv
NPM ?= npm
API_PORT ?= 9000
WEB_PORT ?= 3000
API_BASE_URL ?= http://127.0.0.1:$(API_PORT)
ENV_FILE ?= .env
EXTRAS ?= ocr
SETUP_EXTRAS = $(sort $(EXTRAS) $(if $(filter vision,$(EXTRAS)),ocr))

UV_RUN = $(UV) run --no-sync $(if $(wildcard $(ENV_FILE)),--env-file "$(ENV_FILE)")

.PHONY: help setup backend frontend build test check-ocr evaluate evaluate-vision

help:
	@printf '%s\n' \
	  'make setup                           Install backend, frontend, and OCR dependencies' \
	  'make setup EXTRAS=vision             Include YOLO dependencies' \
	  'make setup EXTRAS=                   Install base dependencies only' \
	  'make backend                         Run FastAPI on port $(API_PORT)' \
	  'make frontend                        Run Next.js on port $(WEB_PORT)' \
	  'make build                           Build Next.js for production' \
	  'make test                            Run backend tests without vision tests' \
	  'make check-ocr                       Read the demo scan with the backend environment' \
	  'make evaluate                        Regenerate the evaluation scorecard' \
	  'make evaluate-vision MANIFEST=path    Benchmark part localization on the vision machine'

setup:
	$(UV) sync --inexact $(foreach extra,$(SETUP_EXTRAS),--extra $(extra))
ifneq ($(filter ocr,$(SETUP_EXTRAS)),)
	$(UV_RUN) python -m scripts.setup_ocr
endif
	$(NPM) --prefix web ci

backend:
	$(UV_RUN) uvicorn vericlaim.main:app --reload --host 127.0.0.1 --port $(API_PORT)

frontend:
	API_BASE_URL="$(API_BASE_URL)" $(NPM) --prefix web run dev -- --port $(WEB_PORT)

build:
	API_BASE_URL="$(API_BASE_URL)" $(NPM) --prefix web run build

test:
	$(UV_RUN) python -m pytest -q --ignore=tests/test_vision.py --ignore=tests/test_photo_audit.py

check-ocr:
	$(UV_RUN) python -c 'from pathlib import Path; from vericlaim.claims import read_estimate; scan = Path("web/public/demo/repair-estimate.pdf"); print(read_estimate(scan.read_bytes(), scan.name).model_dump_json(indent=2))'

evaluate:
	$(UV_RUN) python -m scripts.evaluate_scorecard

evaluate-vision:
	@test -n "$(MANIFEST)" || { printf '%s\n' 'Usage: make evaluate-vision MANIFEST=path/to/manifest.json' >&2; exit 2; }
	$(UV_RUN) python -m scripts.evaluate_vision_parts "$(MANIFEST)"
