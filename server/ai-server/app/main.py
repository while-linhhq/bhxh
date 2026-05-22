import asyncio
import logging

from fastapi_offline import FastAPIOffline

from app.api.v1.endpoints import cameras as cameras_endpoint
from app.api.v1.router import api_router
from app.core.config import settings
from app.managers.trace_recorder import close_stale_visits
from app.pipeline.inference import load_all_models
from app.pipeline.orchestrator import Orchestrator
from app.storage.minio_client import init_buckets
from app.storage.postgres import close_pool, create_pool
from app.storage.vector_db import init_collection, init_stranger_collection

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

_orchestrator = Orchestrator()


def create_app() -> FastAPIOffline:
    application = FastAPIOffline(
        title='BHXH AI Camera Service',
        description='Camera AI pipeline: attendance tracking and face recognition',
        version='1.0.0',
    )
    application.include_router(api_router)

    @application.on_event('startup')
    async def startup() -> None:
        logger.info('Starting AI service…')
        await create_pool()
        await close_stale_visits()
        init_buckets()
        init_collection()
        init_stranger_collection()
        load_all_models()
        cameras_endpoint.set_orchestrator(_orchestrator)
        loop = asyncio.get_event_loop()
        _orchestrator.start(loop)
        logger.info(
            'AI service ready — camera stats every %.1fs',
            settings.camera_stats_interval_sec,
        )

    @application.on_event('shutdown')
    async def shutdown() -> None:
        _orchestrator.stop()
        await close_pool()
        logger.info('AI service stopped')

    return application


app = create_app()
