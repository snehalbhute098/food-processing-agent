# 🌾 AgroIntel — Food Processing Intelligence Agent

AI-powered platform for farmers, entrepreneurs & startups to discover government schemes, infrastructure, and processing opportunities.

## 📁 Project Structure
```
food-processing-agent/
├── api/
│   └── main.py          ← FastAPI backend (REST API)
├── data/
│   ├── crop_production.json     ← 30 district-crop records
│   ├── infrastructure.json      ← 15 infra facilities
│   ├── schemes.json             ← 8 government schemes
│   └── opportunities.json       ← 15 crop-processing mappings
├── frontend/
│   └── AgentApp.jsx     ← React AI Agent frontend
└── README.md
```

## 🚀 Setup & Run

### 1. Backend (FastAPI)
```bash
pip install fastapi uvicorn
cd api
uvicorn main:app --reload --port 8000
```
API runs at: http://localhost:8000
Docs at: http://localhost:8000/docs

### 2. Frontend (React)
```bash
npm create vite@latest frontend -- --template react
cd frontend
npm install
# Replace src/App.jsx with frontend/AgentApp.jsx
npm run dev
```

### 3. Set Anthropic API Key
In AgentApp.jsx the Claude API is called from the frontend.
Add your API key from: https://console.anthropic.com

## 🔌 API Endpoints

| Endpoint | Description |
|---|---|
| GET /crops | District-wise crop production |
| GET /infrastructure | Cold storage, food parks, warehouses |
| GET /schemes | Government schemes & subsidies |
| GET /opportunities | Crop → processing mappings |
| GET /recommend?district=Pune | Smart recommendations |
| GET /stats | Dashboard stats |

## 📊 Datasets Used
- Crop data: data.gov.in (District-wise Season-wise Crop Production)
- Infrastructure: MoFPI cold chain registry
- Schemes: PMFME, PMKSY, PLISFPI, PM-KISAN, KCC, AIF, NHM, Startup India
