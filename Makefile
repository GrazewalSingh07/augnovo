.PHONY: install install-backend install-dashboard install-internal install-widget-host install-ai \
        dev dev-backend dev-dashboard dev-ai dev-internal dev-widget-host \
        setup setup-ai env \
        clean clean-node clean-py \
        help

# -- Config --------------------------------------------------------------------
BACKEND_DIR          := apps/backend
DASHBOARD_DIR        := apps/dashboard
INTERNAL_BACKEND_DIR := apps/internal/backend
INTERNAL_DASH_DIR    := apps/internal/dashboard
WIDGET_HOST_DIR      := apps/widget-host
AI_DIR               := apps/ai-service
VENV                 := $(AI_DIR)/.venv
PYTHON               := $(VENV)/bin/python3
PIP                  := $(VENV)/bin/pip

# -- Help ----------------------------------------------------------------------
help:
	@echo ""
	@echo "  Augnovo — available commands"
	@echo ""
	@echo "  Setup"
	@echo "    make setup                Full first-time setup"
	@echo "    make install              Install all Node.js dependencies"
	@echo "    make install-ai           Create Python venv and install requirements"
	@echo ""
	@echo "  Dev — client"
	@echo "    make dev-backend          Client API (port 4000)"
	@echo "    make dev-dashboard        Client dashboard (port 3000)"
	@echo "    make dev-ai               AI service (port 8000)"
	@echo "    make dev-widget-host      Widget host (port 3002)"
	@echo ""
	@echo "  Dev — internal"
	@echo "    make dev-internal         Internal backend + dashboard"
	@echo ""
	@echo "  Clean"
	@echo "    make clean                Remove all build artifacts and deps"
	@echo ""

# -- First-time setup ----------------------------------------------------------
setup: env install install-ai
	@echo ""
	@echo "  Setup complete. Fill in your .env files, then run:"
	@echo "    make dev-backend   (terminal 1)"
	@echo "    make dev-ai        (terminal 2)"
	@echo "    make dev-dashboard (terminal 3)"
	@echo ""

env:
	@[ -f $(BACKEND_DIR)/.env ]   || (cp $(BACKEND_DIR)/.env.example $(BACKEND_DIR)/.env   && echo "Created $(BACKEND_DIR)/.env")
	@[ -f $(AI_DIR)/.env ]        || (cp $(AI_DIR)/.env.example $(AI_DIR)/.env             && echo "Created $(AI_DIR)/.env")
	@echo "  .env files ready. Add your OPENROUTER_API_KEY and JWT_SECRET."

# -- Node installs -------------------------------------------------------------
install: install-backend install-dashboard install-internal install-widget-host
	@echo "Node deps installed."

install-backend:
	@echo "Installing backend deps..."
	cd $(BACKEND_DIR) && npm install

install-dashboard:
	@echo "Installing dashboard deps..."
	cd $(DASHBOARD_DIR) && npm install

install-internal:
	@echo "Installing internal deps..."
	cd $(INTERNAL_BACKEND_DIR) && npm install
	cd $(INTERNAL_DASH_DIR) && npm install

install-widget-host:
	@echo "Installing widget-host deps..."
	cd $(WIDGET_HOST_DIR) && npm install

# -- Python venv + install -----------------------------------------------------
install-ai: $(VENV)/bin/activate
	@echo "Python deps installed."

$(VENV)/bin/activate:
	@echo "Creating Python venv..."
	python3 -m venv $(VENV)
	$(PIP) install --upgrade pip -q
	$(PIP) install -r $(AI_DIR)/requirements.txt
	@touch $(VENV)/bin/activate

# -- Dev servers ---------------------------------------------------------------
dev-backend:
	cd $(BACKEND_DIR) && npm run dev

dev-dashboard:
	cd $(DASHBOARD_DIR) && npm run dev

dev-ai: $(VENV)/bin/activate
	cd $(AI_DIR) && .venv/bin/uvicorn main:app --reload --port 8000

dev-internal:
	npx concurrently "cd $(INTERNAL_BACKEND_DIR) && npm run dev" "cd $(INTERNAL_DASH_DIR) && npm run dev"

dev-widget-host:
	cd $(WIDGET_HOST_DIR) && npm run dev

# -- Clean ---------------------------------------------------------------------
clean: clean-node clean-py
	@echo "Clean complete."

clean-node:
	rm -rf $(BACKEND_DIR)/node_modules
	rm -rf $(DASHBOARD_DIR)/node_modules
	rm -rf $(INTERNAL_BACKEND_DIR)/node_modules
	rm -rf $(INTERNAL_DASH_DIR)/node_modules
	rm -rf $(WIDGET_HOST_DIR)/node_modules
	rm -rf node_modules
	rm -rf $(DASHBOARD_DIR)/dist
	rm -rf $(INTERNAL_DASH_DIR)/dist
	rm -rf $(WIDGET_HOST_DIR)/dist

clean-py:
	rm -rf $(VENV)
	find $(AI_DIR) -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
	find $(AI_DIR) -name "*.pyc" -delete 2>/dev/null || true
