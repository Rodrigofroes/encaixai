from fastapi import APIRouter, Body, Depends, Request, Response

from src.api.deps import body_schema, require_user
from src.services.whatsapp import Connection


async def no_store(response: Response) -> None:
    """O QR Code e o código dão acesso ao número: não podem ficar em cache."""
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/api/v1/whatsapp", tags=["whatsapp"], dependencies=[Depends(require_user), Depends(no_store)])
CONNECT = Body(
    default_factory=dict,
    json_schema_extra=body_schema([], {"phone": {"type": "string", "description": "Número com DDI e DDD. Sem ele, vem só o QR Code"}}),
    openapi_examples={
        "ambos": {"summary": "QR Code e código", "value": {"phone": "5511900000001"}},
        "qr": {"summary": "Só o QR Code", "value": {}},
    },
)


def _view(connection: Connection) -> dict:
    expires_at = connection.expires_at
    return {
        "status": connection.status, "name": connection.name, "qr_code": connection.qr_code,
        "pairing_code": connection.pairing_code, "expires_at": expires_at.isoformat() if expires_at else None,
    }


@router.get("", summary="Situação da conexão, com o QR Code e o código atuais")
async def get_connection(request: Request):
    return {"data": _view(await request.app.state.whatsapp.current())}


@router.post("/connection", summary="Gerar QR Code e código de conexão")
async def connect(request: Request, body: dict = CONNECT):
    return {"data": _view(await request.app.state.whatsapp.connect(body))}


@router.delete("/connection", status_code=204, summary="Desconectar ou cancelar a espera")
async def disconnect(request: Request):
    await request.app.state.whatsapp.disconnect()
