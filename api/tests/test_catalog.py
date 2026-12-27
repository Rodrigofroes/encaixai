"""Rotas de serviços, horários e feriados contra o Postgres real."""

from datetime import UTC, date, datetime, timedelta

import httpx
import pytest

from src.api.main import create_app
from src.db.dao import ContactDAO
from src.db.models import Appointment
from tests.fakes import sign_in

BARBA = {"name": "Barba", "duration_minutes": 30, "price_cents": 3500}


@pytest.fixture
async def api(settings, rabbit, sessions):
    app = create_app(settings, rabbit)
    transport = httpx.ASGITransport(app)
    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=transport, base_url="https://t/api/v1"
    ) as client:
        await sign_in(client)
        yield client


def fields(response):
    assert response.status_code == 422, response.text
    return {d["field"] for d in response.json()["error"]["details"]}


async def test_services_crud(api):
    created = await api.post("/services", json=BARBA | {"description": "Toalha\n quente"})
    service = created.json()["data"]
    assert created.status_code == 201 and created.headers["location"] == f"/api/v1/services/{service['id']}"
    assert service["description"] == "Toalha quente" and service["active"] is True

    url = f"/services/{service['id']}"
    changed = (await api.patch(url, json={"price_cents": None})).json()["data"]
    assert changed["price_cents"] is None and changed["name"] == "Barba" and changed["duration_minutes"] == 30
    assert (await api.post("/services", json=BARBA | {"name": " bARBA "})).status_code == 409
    other = (await api.post("/services", json=BARBA | {"name": "Corte"})).json()["data"]
    assert (await api.patch(f"/services/{other['id']}", json={"name": "BARBA"})).json()["error"]["code"] == "conflict"

    assert (await api.delete(url)).status_code == 204
    names = lambda r: [s["name"] for s in r.json()["data"]]  # noqa: E731
    assert names(await api.get("/services?active=true")) == ["Corte"]
    assert names(await api.get("/services?active=false")) == ["Barba"]
    assert names(await api.get("/services")) == ["Barba", "Corte"]
    assert (await api.patch(url, json={"active": True})).json()["data"]["active"] is True
    assert (await api.get(url)).json()["data"]["name"] == "Barba"


async def test_services_reject_invalid(api):
    assert fields(await api.post("/services", json={})) == {"name", "duration_minutes"}
    bad = {"name": " ", "duration_minutes": True, "price_cents": -1, "active": "sim", "preco": 1, "description": 5}
    assert fields(await api.post("/services", json=bad)) == set(bad)
    assert fields(await api.post("/services", json=BARBA | {"name": None})) == {"name"}
    assert fields(await api.get("/services?active=talvez")) == {"active"}
    assert (await api.post("/services", json=[1])).status_code == 422
    service = (await api.post("/services", json=BARBA)).json()["data"]
    assert fields(await api.patch(f"/services/{service['id']}", json={})) == {"body"}
    assert fields(await api.patch(f"/services/{service['id']}", json={"name": None, "duration_minutes": None})) == {"name", "duration_minutes"}
    for missing in ("nada", "3f0c2a7e-6a1b-4d7e-9c52-0e1f2a3b4c5d"):
        assert (await api.get(f"/services/{missing}")).status_code == 404
        assert (await api.patch(f"/services/{missing}", json={"active": True})).status_code == 404
        assert (await api.delete(f"/services/{missing}")).status_code == 404


async def test_business_hours(api):
    week = (await api.get("/business-hours")).json()["data"]
    assert [d["weekday"] for d in week] == list(range(7)) and week[0]["name"] == "domingo"
    split = [{"opens_at": "14:00", "closes_at": "18:00"}, {"opens_at": "09:00", "closes_at": "12:00"}]
    assert (await api.put("/business-hours/1", json={"intervals": split})).json()["data"]["intervals"] == split[::-1]
    await api.put("/business-hours/2", json={"intervals": split})
    await api.put("/business-hours/1", json={"intervals": split[:1]})
    week = (await api.get("/business-hours")).json()["data"]
    assert week[1]["intervals"] == split[:1] and week[2]["intervals"] == split[::-1]
    assert (await api.put("/business-hours/1", json={"intervals": []})).status_code == 200
    assert (await api.get("/business-hours")).json()["data"][1]["intervals"] == []


@pytest.mark.parametrize("body, expected", [
    ({}, "intervals"), ({"intervals": "x"}, "intervals"), ({"intervals": [1]}, "intervals[0]"),
    ({"intervals": [{"opens_at": "9:00", "closes_at": "12:00"}]}, "intervals[0].opens_at"),
    ({"intervals": [{"opens_at": "09:00"}]}, "intervals[0].closes_at"),
    ({"intervals": [{"opens_at": "12:00", "closes_at": "12:00"}]}, "intervals[0].closes_at"),
    ({"intervals": [{"opens_at": "09:00", "closes_at": "12:00"}, {"opens_at": "11:00", "closes_at": "13:00"}]}, "intervals"),
])
async def test_business_hours_reject_invalid(api, body, expected):
    assert fields(await api.put("/business-hours/1", json=body)) == {expected}
    for day in ("7", "-1", "seg"):
        assert fields(await api.put(f"/business-hours/{day}", json={"intervals": []})) == {"weekday"}


async def test_holidays(api, sessions):
    service = (await api.post("/services", json=BARBA)).json()["data"]
    day = date.today() + timedelta(days=40)
    async with sessions.begin() as session:
        contact = await ContactDAO(session).upsert("55@s.whatsapp.net", "55", "Ana")
        for hour in (12, 18):  # 09:00 e 15:00 em Brasília
            start = datetime(day.year, day.month, day.day, hour, tzinfo=UTC)
            session.add(Appointment(contact_id=contact.id, service_id=service["id"], starts_at=start, ends_at=start + timedelta(minutes=30)))

    half = {"date": day.isoformat(), "name": "Véspera", "closed_from": "12:00"}
    created = await api.post("/holidays", json=half)
    assert created.status_code == 201 and created.json()["meta"] == {"affected_appointments": 1}
    assert created.json()["data"]["closed_from"] == "12:00" and created.json()["data"]["closed_until"] is None
    assert (await api.post("/holidays", json=half)).status_code == 409
    assert (await api.delete(f"/holidays/{created.json()['data']['id']}")).status_code == 204
    assert (await api.delete(f"/holidays/{created.json()['data']['id']}")).status_code == 404

    # Cadastrado com a data de um ano passado, mas repetindo: alcança os agendamentos futuros
    yearly = {"date": f"2024-{day:%m-%d}", "name": "Anual", "repeats_yearly": True}
    assert (await api.post("/holidays", json=yearly)).json()["meta"] == {"affected_appointments": 2}
    assert (await api.get("/holidays")).json()["meta"] == {"total": 1}


@pytest.mark.parametrize("change, expected", [
    ({"date": "2020-01-01"}, "date"), ({"date": "2030-02-30"}, "date"), ({"date": None}, "date"), ({"date": "25/12/2030"}, "date"),
    ({"name": ""}, "name"), ({"repeats_yearly": 1}, "repeats_yearly"), ({"closed_from": "25:00"}, "closed_from"),
    ({"closed_from": "12:00", "closed_until": "09:00"}, "closed_until"), ({"closed_until": "00:00"}, "closed_until"),
])
async def test_holidays_reject_invalid(api, change, expected):
    assert fields(await api.post("/holidays", json={"date": "2030-12-25", "name": "Natal"} | change)) == {expected}


async def test_routes_need_login_and_are_documented(api):
    api.cookies.clear()
    for path in ("/services", "/business-hours", "/holidays"):
        assert (await api.get(path)).status_code == 401
    assert (await api.post("/holidays", json={})).status_code == 401
    schema = (await api.get("https://t/openapi.json")).json()["paths"]
    for path, method, field in (("services", "post", "duration_minutes"), ("business-hours/{weekday}", "put", "intervals"), ("holidays", "post", "closed_from")):
        content = schema[f"/api/v1/{path}"][method]["requestBody"]["content"]["application/json"]
        assert field in content["schema"]["properties"] and content["examples"]
