import asyncio

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from src.logs import get_logger

log = get_logger("health")
router = APIRouter(prefix="/health", tags=["health"])
CHECK_TIMEOUT = 8


@router.get("/live")
async def live():
    return {"status": "ok"}


async def _run(name: str, check) -> str:
    try:
        async with asyncio.timeout(CHECK_TIMEOUT):
            await check()
        return "ok"
    except Exception as error:
        log.warning("dependência indisponível", dependency=name, error=type(error).__name__)
        return "erro"


@router.get("/ready")
async def ready(request: Request):
    checks = request.app.state.health_checks
    results = await asyncio.gather(*(_run(name, check) for name, check in checks.items()))
    healthy = all(result == "ok" for result in results)
    return JSONResponse(
        {"status": "ok" if healthy else "erro", "dependencies": dict(zip(checks, results, strict=True))},
        status_code=200 if healthy else 503,
    )
