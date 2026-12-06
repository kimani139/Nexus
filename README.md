# NEXUS

**NEXUS** is an evolving financial-market intelligence project focused on bringing market information, trading tools, and community features into one platform.

The repository contains the NEXUS frontend and a collection of separate trading research projects.

> **Development status:** NEXUS is under active development. Features and integrations should be considered experimental until they have been implemented and tested.

## Project structure

```text
NEXUS/
├── app.js
├── index.html
├── styles.css
├── README.md
├── research/
│   ├── FOREX-TRADING-BOT/
│   ├── pyeventbt/
│   └── TradeEngine/
└── _legacy_frontend_backup/
```

## Main application

The root directory contains the NEXUS frontend:

- `index.html` — application entry point.
- `app.js` — frontend application logic.
- `styles.css` — application styling.

The frontend uses JavaScript, HTML and CSS. Chart.js is loaded through a CDN in the application page.

## Research projects

The `research/` directory contains three separate projects being studied as potential sources of ideas and components.

### 1. FOREX-TRADING-BOT

A Python-based Forex machine-learning research project. Its documented technologies include:

- NumPy and Pandas
- Scikit-learn
- LightGBM and CatBoost
- Optuna and SHAP
- MetaTrader 5 integration

### 2. PyEventBT

An event-driven Python backtesting and trading framework designed for MetaTrader 5.

Its documented capabilities include event-driven backtesting, modular strategy components, position sizing and risk-management overlays.

### 3. TradeEngine

A Python Forex trading-engine research project. Its documentation describes:

- Flask dashboard
- MetaTrader 5 integration
- Strategy and backtesting components
- Risk-management functionality
- WebSocket updates

**Important:** These are separate research projects. Their documented features must not be assumed to be integrated into the main NEXUS application.

## Running the frontend locally

From the repository root, run:

```powershell
py -m http.server 8000
```

Then open:

http://localhost:8000

This starts a local static HTTP server. It does not automatically start any separate Python research engine or backend service.

## Development principles

NEXUS development follows these principles:

- Preserve working functionality.
- Review and test changes before integration.
- Keep experimental research separate from production features.
- Protect API keys, credentials and other secrets.
- Use paper trading and simulated environments during development.
- Do not enable real-money automated execution without a separate security, risk and authorization review.

## Contributing

Contributions are welcome.

1. Fork the repository or create a feature branch.
2. Make a focused, clearly documented change.
3. Test the change.
4. Submit a pull request explaining what changed and why.

Avoid committing credentials, personal account information, generated datasets or unnecessary model artifacts.

## Project direction

The long-term vision is to develop NEXUS into a unified financial-market intelligence platform with research, analytical tools and trader-community capabilities.

The roadmap will evolve as individual components are implemented, tested and reviewed.
## Contributing

1. Fork the repository.
2. Create a feature branch.
3. Make a focused, documented change.
4. Test your changes.
5. Submit a pull request explaining the improvement.

Do not commit credentials, personal account information, generated datasets or unnecessary model artifacts.
