"""Login, sessões, usuários e proteção das rotas contra o Postgres real."""

import asyncio
import io
import logging
import re
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import httpx
import jwt
import pytest
from fastapi.routing import APIRoute
from sqlalchemy import select, text, update
from sqlalchemy.exc import IntegrityError

from src.api.main import create_app
from src.db.models import AuthSession, User
from src.errors import TooManyRequests, Unauthorized
from src.services.auth import AuthService, LoginLimiter
from src.services.users import UserService
from tests.fakes import PASSWORD, sign_in

NEW = {"name": "Ana", "email": "Ana@T.com ", "password": "outra senha 456"}
PUBLIC = {
    ("GET", "/health/live"), ("GET", "/health/ready"),
    ("POST", "/api/v1/auth/login"), ("POST", "/api/v1/auth/logout"),
}


@pytest.fixture
async def app(settings, rabbit, sessions):
    app = create_app(settings, rabbit)
    async with app.router.lifespan_context(app):
        yield app


def browser(app):
    return httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="https://t/api/v1")


@pytest.fixture
async def client(app):
    async with browser(app) as client:
        yield client


def cookies(client) -> dict:
    return {"token": client.cookies.get("token"), "refresh_token": client.cookies.get("refresh_token")}


async def me(client, token) -> int:
    client.cookies.clear()
    return (await client.get("/auth/me", headers={"Cookie": f"token={token}"})).status_code


async def renew(client, token):
    client.cookies.clear()
    return await client.post("/auth/refresh", headers={"Cookie": f"refresh_token={token}"})


async def test_login_cookies_me_and_logout(client):
    user_id = await sign_in(client)
    response = await client.post("/auth/login", json={"email": " USER@t.com", "password": PASSWORD})
    assert response.json() == {"data": {"id": user_id, "name": "user", "email": "user@t.com", "role": "user"}}
    access, refresh = response.headers.get_list("set-cookie")
    for header, name, path, age in ((access, "token", "/api/v1", 900), (refresh, "refresh_token", "/api/v1/auth", 604800)):
        assert header.startswith(f"{name}=ey")
        parts = {part.strip().lower() for part in header.split(";")[1:]}
        assert {"httponly", "secure", "samesite=strict", f"path={path}", f"max-age={age}"} <= parts
    assert (await client.get("/auth/me")).json()["data"]["id"] == user_id

    old = cookies(client)
    left = await client.post("/auth/logout")
    assert left.status_code == 204 and len(left.headers.get_list("set-cookie")) == 2
    assert not client.cookies
    assert await me(client, old["token"]) == 401
    assert (await renew(client, old["refresh_token"])).status_code == 401
    client.cookies.clear()
    assert (await client.post("/auth/logout")).status_code == 204


async def test_login_rejects_and_blocks(client, app):
    await sign_in(client)
    wrong = {"email": "user@t.com", "password": "errada"}
    first = await client.post("/auth/login", json=wrong)
    unknown = await client.post("/auth/login", json=wrong | {"email": "ninguem@t.com"})
    assert first.status_code == unknown.status_code == 401 and first.json() == unknown.json()
    for body in ({}, {"email": 1, "password": None}, wrong | {"password": "x" * 129}, wrong | {"extra": 1}):
        assert (await client.post("/auth/login", json=body)).status_code == 422
    bad = await client.post("/auth/login", content=b'{"email":"user@t.com","password":"\\ud800"}', headers={"Content-Type": "application/json"})
    assert bad.status_code == 422

    results = await asyncio.gather(*(client.post("/auth/login", json=wrong) for _ in range(6)))
    assert sorted(r.status_code for r in results) == [401] * 4 + [429] * 2  # uma já tinha sido usada
    blocked = await client.post("/auth/login", json={"email": "user@t.com", "password": PASSWORD})
    assert blocked.status_code == 429 and 0 < int(blocked.headers["retry-after"]) <= 901
    assert blocked.json()["error"]["code"] == "rate_limited"


def test_limiter_window_and_size():
    limiter, now = LoginLimiter(max_keys=2), datetime.now(UTC)
    for _ in range(5):
        limiter.register(("a", "ip"), now)
    with pytest.raises(TooManyRequests):
        limiter.register(("a", "ip"), now + timedelta(minutes=14))
    limiter.register(("a", "outro ip"), now)
    limiter.register(("a", "ip"), now + timedelta(minutes=15))
    limiter.register(("b", "ip"), now)
    assert len(limiter._attempts) == 2


async def test_invalid_tokens(client, app, settings, sessions):
    await sign_in(client)
    good = cookies(client)
    claims = jwt.decode(good["token"], options={"verify_signature": False})
    sign = lambda change, key=settings.jwt_secret, alg="HS256": jwt.encode(claims | change, key, algorithm=alg)  # noqa: E731
    assert await me(client, sign({})) == 200
    bad = [
        "", "abc", good["token"][:-3] + "abc", good["refresh_token"], sign({}, "x" * 40), sign({}, "", "none"),
        sign({}, alg="HS512"), sign({"exp": 1}), sign({"sid": str(uuid4())}), sign({"sid": "x"}), sign({"sid": 5}),
        sign({"sub": str(uuid4())}), sign({"typ": None}),
    ]
    assert [await me(client, token) for token in bad] == [401] * len(bad)
    assert (await renew(client, good["token"])).status_code == 401

    async with sessions.begin() as session:
        await session.execute(update(AuthSession).values(expires_at=datetime.now(UTC)))
    assert await me(client, good["token"]) == 401
    assert (await renew(client, good["refresh_token"])).status_code == 401


async def test_access_expires_and_refresh_still_works(settings, sessions, app):
    clock = [datetime.now(UTC) - timedelta(minutes=16)]
    await app.state.users.create({"name": "Ana", "email": "a@t.com", "password": PASSWORD})
    auth = AuthService(sessions, settings, app.state.auth._passwords, clock=lambda: clock[0])
    _, tokens = await auth.login({"email": "a@t.com", "password": PASSWORD}, "ip")
    with pytest.raises(Unauthorized):
        await auth.authenticate(tokens.access)
    clock[0] = datetime.now(UTC)
    renewed = await auth.refresh(tokens.refresh)
    assert (await auth.authenticate(renewed.access)).email == "a@t.com"


async def test_refresh_rotation_grace_and_reuse(client, sessions):
    await sign_in(client)
    first = cookies(client)
    rotated = await client.post("/auth/refresh")
    second = cookies(client)
    assert rotated.status_code == 204 and not rotated.content and second["refresh_token"] != first["refresh_token"]

    grace = await renew(client, first["refresh_token"])  # outra aba, logo depois
    assert grace.status_code == 204
    assert [c.split("=")[0] for c in grace.headers.get_list("set-cookie")] == ["token"]
    assert await me(client, second["token"]) == 200

    async with sessions.begin() as session:
        await session.execute(update(AuthSession).values(rotated_at=datetime.now(UTC) - timedelta(seconds=11)))
    assert (await renew(client, first["refresh_token"])).status_code == 401
    assert (await renew(client, second["refresh_token"])).status_code == 401  # a sessão toda foi encerrada
    assert await me(client, second["token"]) == 401


async def test_simultaneous_refresh_keeps_session(client, app, sessions):
    await sign_in(client)
    token = cookies(client)["refresh_token"]
    results = await asyncio.gather(*(app.state.auth.refresh(token) for _ in range(6)))
    rotated = [r.refresh for r in results if r.refresh]
    assert len(rotated) == 1
    assert (await renew(client, rotated[0])).status_code == 204


async def test_users_crud(client, sessions):
    admin_id = await sign_in(client, "admin")
    created = await client.post("/users", json=NEW)
    user = created.json()["data"]
    assert created.status_code == 201 and created.headers["location"] == f"/api/v1/users/{user['id']}"
    assert set(user) == {"id", "name", "email", "role", "active", "created_at", "updated_at"}
    assert (user["email"], user["role"], user["active"]) == ("ana@t.com", "user", True)
    assert (await client.post("/users", json=NEW | {"email": "ANA@t.com"})).status_code == 409
    assert (await client.patch(f"/users/{user['id']}", json={"email": "admin@t.com"})).status_code == 409
    listed = (await client.get("/users")).json()
    assert listed["meta"] == {"total": 2} and {u["id"] for u in listed["data"]} == {admin_id, user["id"]}
    changed = (await client.patch(f"/users/{user['id']}", json={"name": "Ana B", "role": "admin"})).json()["data"]
    assert changed["name"] == "Ana B" and changed["role"] == "admin" and changed["email"] == "ana@t.com"
    assert (await client.get(f"/users/{user['id']}")).json()["data"] == changed
    for path in (uuid4(), "x"):
        assert (await client.get(f"/users/{path}")).status_code == 404
        assert (await client.delete(f"/users/{path}")).status_code == 404
    async with sessions() as session:
        stored = await session.get(User, UUID(user["id"]))
        assert stored.password_hash.startswith("$argon2id$")


@pytest.mark.parametrize("change, field", [
    ({"name": ""}, "name"), ({"name": "\ud800"}, "name"), ({"email": "ana"}, "email"), ({"email": None}, "email"),
    ({"password": "12345"}, "password"), ({"password": "x" * 129}, "password"), ({"password": None}, "password"),
    ({"role": "root"}, "role"), ({"role": []}, "role"), ({"active": 1}, "active"), ({"password_hash": "x"}, "password_hash"),
])
async def test_users_reject_invalid(client, change, field):
    import json

    user_id = await sign_in(client, "admin")
    send = lambda method, url, body: client.request(method, url, content=json.dumps(body), headers={"Content-Type": "application/json"})  # noqa: E731
    for method, url, body in (("POST", "/users", NEW | change), ("PATCH", f"/users/{user_id}", change)):
        response = await send(method, url, body)
        assert response.status_code == 422 and [d["field"] for d in response.json()["error"]["details"]] == [field]
    assert (await client.patch(f"/users/{user_id}", json={})).status_code == 422


async def test_password_change_and_deactivation_end_sessions(client, app):
    await sign_in(client, "admin")
    async with browser(app) as other:
        user_id = await sign_in(other)
        assert (await other.get("/services")).status_code == 200
        assert (await client.patch(f"/users/{user_id}", json={"password": "nova senha 789"})).status_code == 200
        assert (await other.get("/services")).status_code == 401
        assert (await other.post("/auth/refresh")).status_code == 401
        assert (await other.post("/auth/login", json={"email": "user@t.com", "password": PASSWORD})).status_code == 401
        login = {"email": "user@t.com", "password": "nova senha 789"}
        assert (await other.post("/auth/login", json=login)).status_code == 200
        assert (await client.delete(f"/users/{user_id}")).status_code == 204
        assert (await other.get("/services")).status_code == 401
        assert (await other.post("/auth/login", json=login)).status_code == 401
        assert (await client.patch(f"/users/{user_id}", json={"active": True})).status_code == 200
        assert (await other.get("/services")).status_code == 401  # reativar não ressuscita sessões


async def test_roles_and_last_admin(client, app):
    admin_id = await sign_in(client, "admin")
    for request in (client.delete(f"/users/{admin_id}"), client.patch(f"/users/{admin_id}", json={"role": "user"}), client.patch(f"/users/{admin_id}", json={"active": False})):
        assert (await request).status_code == 409
    async with browser(app) as other:
        other_id = await sign_in(other)
        denied = await other.get("/users")
        assert denied.status_code == 403 and denied.json()["error"]["code"] == "forbidden"
        assert (await other.patch(f"/users/{other_id}", json={"role": "admin"})).status_code == 403
        await client.patch(f"/users/{other_id}", json={"role": "admin"})
        assert (await other.get("/users")).status_code == 200  # vale na hora, sem novo login
        both = await asyncio.gather(client.delete(f"/users/{other_id}"), other.delete(f"/users/{admin_id}"))
        assert sorted(r.status_code for r in both) in ([204, 409], [204, 401])
    active = [u for u in await app.state.users.list_all() if u.role == "admin" and u.active]
    assert len(active) == 1


async def test_two_admins_removed_at_once(app):
    users: UserService = app.state.users
    ids = [(await users.create(NEW | {"email": f"a{n}@t.com", "role": "admin"})).id for n in range(2)]
    results = await asyncio.gather(*(users.deactivate(i) for i in ids), return_exceptions=True)
    assert sorted(type(r).__name__ for r in results) == ["Conflict", "NoneType"]


async def test_create_admin_command(app, client, monkeypatch, capsys, settings):
    from src.db import create_admin

    monkeypatch.setattr(create_admin, "get_settings", lambda: settings)

    def run(password, repeated=None):
        answers = iter(["Chefe", "chefe@t.com"])
        secrets = iter([password, repeated or password])
        monkeypatch.setattr("builtins.input", lambda _: next(answers))
        monkeypatch.setattr(create_admin.getpass, "getpass", lambda _: next(secrets))
        create_admin.main()

    for invalid in (("12345",), ("senha longa 1", "senha longa 2")):
        with pytest.raises(SystemExit):
            await asyncio.to_thread(run, *invalid)
    await asyncio.to_thread(run, "senha longa 1")
    await asyncio.to_thread(run, "senha longa 2")
    assert "criado" in (output := capsys.readouterr().out) and "redefinida" in output and "senha longa" not in output
    login = lambda p: client.post("/auth/login", json={"email": "chefe@t.com", "password": p})  # noqa: E731
    assert (await login("senha longa 1")).status_code == 401
    assert (await login("senha longa 2")).json()["data"]["role"] == "admin"


def routes(app):
    """Todas as rotas da aplicação, inclusive as futuras."""
    schema = app.openapi()["paths"]
    found = {(method.upper(), path) for path, operations in schema.items() for method in operations}
    hidden = {r.path for r in app.routes if isinstance(r, APIRoute) and not r.include_in_schema}
    assert len(found) > 20 and not hidden
    return sorted(found)


async def test_every_route_needs_login_and_own_origin(app, client):
    for method, path in routes(app):
        url = "https://t" + re.sub(r"\{\w+\}", "1", path)
        if (method, path) not in PUBLIC:
            for headers in ({}, {"X-API-Key": "chave"}, {"Authorization": "Bearer x"}):
                response = await client.request(method, url, headers=headers)
                assert response.status_code == 401, (method, path, response.text)
                assert response.json()["error"]["code"] == "unauthorized"
        if method != "GET":
            for origin in ("https://mal.com", "http://t", "null", "https://painel.t.mal.com"):
                response = await client.request(method, url, headers={"Origin": origin})
                assert response.status_code == 403, (method, path)
            for origin in ("https://t", "https://painel.t"):
                assert (await client.request(method, url, headers={"Origin": origin})).status_code != 403


async def test_cors_only_for_known_origin(client):
    ask = lambda origin: client.options("/services", headers={"Origin": origin, "Access-Control-Request-Method": "POST"})  # noqa: E731
    allowed = await ask("https://painel.t")
    assert allowed.headers["access-control-allow-origin"] == "https://painel.t"
    assert allowed.headers["access-control-allow-credentials"] == "true"
    assert "access-control-allow-origin" not in (await ask("https://mal.com")).headers


async def test_nothing_sensitive_in_logs(client):
    stream = io.StringIO()
    logging.getLogger().handlers[0].setStream(stream)
    await sign_in(client)
    tokens = cookies(client)
    await client.post("/auth/login", json={"email": "user@t.com", "password": "senha errada"})
    await client.post("/auth/refresh")
    output = stream.getvalue()
    assert "login recusado" in output and "u***@t.com" in output
    for secret in (PASSWORD, "senha errada", "user@t.com", *tokens.values(), "argon2"):
        assert secret not in output


async def test_database_rules(sessions):
    async with sessions.begin() as session:
        session.add(User(name="A", email="a@t.com", password_hash="x"))
    for email, role in (("A@T.com", "user"), ("b@t.com", "root")):
        with pytest.raises(IntegrityError):
            async with sessions.begin() as session:
                session.add(User(name="B", email=email, password_hash="x", role=role))
    async with sessions() as session:
        assert len((await session.scalars(select(User))).all()) == 1
        assert await session.scalar(text("SELECT count(*) FROM auth_sessions")) == 0
