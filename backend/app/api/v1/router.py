from fastapi import APIRouter

from app.api.v1.endpoints import (
    activity,
    automations,
    blocklist,
    brands,
    dashboard,
    health,
    list_details,
    settings,
    system_settings,
    users,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(dashboard.router)
api_router.include_router(brands.router)
api_router.include_router(automations.router)
api_router.include_router(blocklist.router)
api_router.include_router(list_details.router)
api_router.include_router(users.router)
api_router.include_router(activity.router)
api_router.include_router(settings.router)
api_router.include_router(system_settings.router)
