from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from typing import Optional
import json, os

app = FastAPI(title="Food Processing Intelligence API", version="2.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

DATA_DIR = os.path.join(os.path.dirname(__file__), '..', 'data')
def load(fname):
    with open(os.path.join(DATA_DIR, fname)) as f: return json.load(f)

@app.get("/crops")
def get_crops(State_Name: Optional[str]=None, District_Name: Optional[str]=None,
              Crop: Optional[str]=None, Season: Optional[str]=None, Crop_Year: Optional[int]=None):
    data = load('crop_production.json')
    if State_Name:    data = [d for d in data if State_Name.lower() in d['State_Name'].lower()]
    if District_Name: data = [d for d in data if District_Name.lower() in d['District_Name'].lower()]
    if Crop:          data = [d for d in data if Crop.lower() in d['Crop'].lower()]
    if Season:        data = [d for d in data if Season.lower() in d['Season'].lower()]
    if Crop_Year:     data = [d for d in data if d['Crop_Year'] == Crop_Year]
    return {"count": len(data), "total_area_hectares": sum(d['Area'] for d in data),
            "total_production_tonnes": sum(d['Production'] for d in data), "data": data}

@app.get("/cold-storage")
def get_cold_storage(Name_of_State_UT: Optional[str]=None, min_Total_Capacity_MT: Optional[int]=None, fund_source: Optional[str]=None):
    data = load('cold_storage.json')
    if Name_of_State_UT: data = [d for d in data if Name_of_State_UT.lower() in d['Name_of_State_UT'].lower()]
    if min_Total_Capacity_MT: data = [d for d in data if d['Total_Capacity_MT'] >= min_Total_Capacity_MT]
    return {"count": len(data), "total_storage_units": sum(d['Total_Number'] for d in data),
            "total_capacity_MT": sum(d['Total_Capacity_MT'] for d in data), "data": data}

@app.get("/schemes")
def get_schemes(category: Optional[str]=None, eligibility: Optional[str]=None):
    data = load('schemes.json')
    if category:    data = [d for d in data if category.lower() in d['category'].lower()]
    if eligibility: data = [d for d in data if any(eligibility.lower() in e.lower() for e in d['eligibility'])]
    return {"count": len(data), "data": data}

@app.get("/opportunities")
def get_opportunities(Crop: Optional[str]=None):
    data = load('opportunities.json')
    if Crop: data = [d for d in data if Crop.lower() in d['crop'].lower()]
    return {"count": len(data), "data": data}

@app.get("/recommend")
def recommend(District_Name: Optional[str]=None, State_Name: Optional[str]=None,
              Crop: Optional[str]=None, user_type: Optional[str]="Farmer"):
    crops_data   = load('crop_production.json')
    storage_data = load('cold_storage.json')
    schemes_data = load('schemes.json')
    opps_data    = load('opportunities.json')
    matched_crops = crops_data
    if District_Name: matched_crops = [c for c in matched_crops if District_Name.lower() in c['District_Name'].lower()]
    if State_Name:    matched_crops = [c for c in matched_crops if State_Name.lower() in c['State_Name'].lower()]
    if Crop:          matched_crops = [c for c in matched_crops if Crop.lower() in c['Crop'].lower()]
    matched_states  = list(set([c['State_Name'] for c in matched_crops]))
    matched_storage = [s for s in storage_data if s['Name_of_State_UT'] in matched_states]
    crop_names      = list(set([c['Crop'] for c in matched_crops]))
    matched_opps    = [o for o in opps_data if o['crop'] in crop_names]
    matched_schemes = [s for s in schemes_data if any(user_type.lower() in e.lower() for e in s['eligibility']) or any('all' in e.lower() for e in s['eligibility'])]
    return {
        "query": {"District_Name": District_Name, "State_Name": State_Name, "Crop": Crop, "user_type": user_type},
        "summary": {
            "matched_crop_records": len(matched_crops),
            "total_production_tonnes": sum(c['Production'] for c in matched_crops),
            "cold_storage_units_in_state": sum(s['Total_Number'] for s in matched_storage),
            "cold_storage_capacity_MT": sum(s['Total_Capacity_MT'] for s in matched_storage),
            "applicable_schemes": len(matched_schemes),
            "processing_opportunities": len(matched_opps)
        },
        "crops": matched_crops[:5],
        "cold_storage": matched_storage,
        "processing_opportunities": matched_opps[:5],
        "recommended_schemes": matched_schemes[:4]
    }

@app.get("/stats")
def stats():
    crops = load('crop_production.json'); storage = load('cold_storage.json'); schemes = load('schemes.json')
    return {
        "unique_states": len(set(c['State_Name'] for c in crops)),
        "unique_districts": len(set(c['District_Name'] for c in crops)),
        "unique_crops": len(set(c['Crop'] for c in crops)),
        "seasons": list(set(c['Season'] for c in crops)),
        "total_production_tonnes": sum(c['Production'] for c in crops),
        "total_cold_storage_units": sum(s['Total_Number'] for s in storage),
        "total_cold_storage_capacity_MT": sum(s['Total_Capacity_MT'] for s in storage),
        "NHB_units": sum(s['NHB_Number'] for s in storage),
        "NHM_units": sum(s['NHM_Number'] for s in storage),
        "MoFPI_units": sum(s['MoFPI_Number'] for s in storage),
        "total_schemes": len(schemes)
    }

@app.get("/")
def root():
    return {"status": "ok", "version": "2.0", "message": "Food Processing Intelligence API 🌾",
            "column_map": {
                "crop_production": ["State_Name","District_Name","Crop_Year","Season","Crop","Area","Production"],
                "cold_storage": ["Name_of_State_UT","NHB_Number","NHB_Capacity_MT","NHM_Number","NHM_Capacity_MT","MoFPI_Number","MoFPI_Capacity_MT","Total_Number","Total_Capacity_MT"]
            }}
