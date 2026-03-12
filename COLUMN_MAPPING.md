# 📋 Column Mapping — Your Exact Dataset Structure

## Dataset 1: Crop Production (data.gov.in)
| Your Column | API Parameter | Example |
|---|---|---|
| State_Name | ?State_Name= | Maharashtra |
| District_Name | ?District_Name= | Pune |
| Crop_Year | ?Crop_Year= | 2023 |
| Season | ?Season= | Rabi / Kharif / Zaid / Annual |
| Crop | ?Crop= | Onion |
| Area | (returned in response) | 45000 (hectares) |
| Production | (returned in response) | 900000 (tonnes) |

## Dataset 2: Cold Storage (NHB/NHM/MoFPI)
| Your Column | Meaning | API Parameter |
|---|---|---|
| Name of the State/UT | State name | ?Name_of_State_UT= |
| NHB - Number | Units funded by National Horticulture Board | — |
| NHB - Capacity (MT) | Storage capacity from NHB | — |
| NHM - Number | Units funded by National Horticulture Mission | — |
| NHM - Capacity (MT) | Storage capacity from NHM | — |
| MoFPI - Number | Units funded by Ministry of Food Processing | ?fund_source=MoFPI |
| MoFPI - Capacity (MT) | Storage capacity from MoFPI | — |
| Total - Number | All units combined | — |
| Total - Capacity (MT) | All capacity combined | ?min_Total_Capacity_MT= |

## API Endpoints
- GET /crops?State_Name=Maharashtra&Crop=Onion
- GET /cold-storage?Name_of_State_UT=Punjab
- GET /recommend?District_Name=Pune&Crop=Onion&user_type=Farmer
- GET /schemes?eligibility=Startup
- GET /stats

## 📌 Pending Datasets (you mentioned adding later)
- Fund-wise breakdown (which district got which fund)
- Will map to: District_Name + Fund_Source + Amount columns
