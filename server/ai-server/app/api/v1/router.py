from fastapi import APIRouter

from app.api.v1.endpoints import cameras, enrollment, health, strangers

api_router = APIRouter()
api_router.include_router(health.router, tags=['health'])
api_router.include_router(enrollment.router, prefix='/internal', tags=['enrollment'])
api_router.include_router(cameras.router, prefix='/internal', tags=['cameras'])
api_router.include_router(strangers.router, prefix='/internal', tags=['strangers'])
