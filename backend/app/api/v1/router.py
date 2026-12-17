from fastapi import APIRouter

from app.api.v1.endpoints import (
    activity,
    ai_assistant,
    ai_providers,
    auth,
    automations,
    blocklist,
    brands,
    dashboard,
    health,
    install,
    list_details,
    public_tracking,
    settings,
    system_settings,
    transactional,
    users,
    webhooks,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(install.router)
api_router.include_router(auth.router)
api_router.include_router(dashboard.router)
api_router.include_router(brands.router)
api_router.include_router(automations.router)
api_router.include_router(automations.events_router)
api_router.include_router(blocklist.router)
api_router.include_router(list_details.router)
api_router.include_router(public_tracking.public_router)
api_router.include_router(transactional.router)
api_router.include_router(ai_providers.router)
api_router.include_router(ai_assistant.router)
api_router.include_router(users.router)
api_router.include_router(activity.router)
api_router.include_router(settings.router)
api_router.include_router(system_settings.router)
api_router.include_router(webhooks.router)
