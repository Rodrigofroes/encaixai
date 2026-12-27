from datetime import date, time

import pytest
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError

from src.db.base import Base
from src.db.dao import ContactDAO
from src.db.models import Holiday, Service


async def test_models_match_schema(sessions):
    async with sessions() as session:
        conn = await session.connection()
        actual = await conn.run_sync(
            lambda c: {
                t: {col["name"]: (str(col["type"]), col["nullable"]) for col in inspect(c).get_columns(t)}
                for t in inspect(c).get_table_names()
            }
        )
        dialect = conn.dialect
    expected = {
        name: {c.name: (c.type.compile(dialect), True if c.name == "tsv" else c.nullable) for c in table.columns}
        for name, table in Base.metadata.tables.items()
    }
    normalize = lambda tables: {  # noqa: E731
        t: {k: (v[0].replace(" WITH TIME ZONE", "").replace(" WITHOUT TIME ZONE", "").lower(), v[1]) for k, v in cols.items()}
        for t, cols in tables.items()
    }
    assert normalize(actual) == normalize(expected)


async def test_contact_upsert_keeps_name(sessions):
    async with sessions.begin() as session:
        first = await ContactDAO(session).upsert("551199@s.whatsapp.net", "551199", "Ana")
    async with sessions.begin() as session:
        again = await ContactDAO(session).upsert("551199@s.whatsapp.net", "551199", None)
        assert (again.id, again.name) == (first.id, "Ana")


@pytest.mark.parametrize("make", [
    lambda: [Holiday(date=date(2030, 12, 25), name="Natal"), Holiday(date=date(2030, 12, 25), name="Outro")],
    lambda: [Holiday(date=date(2030, 12, 24), name="X", closed_from=time(12), closed_until=time(9))],
    lambda: [Service(name="Barba", duration_minutes=30), Service(name="BARBA", duration_minutes=30)],
])
async def test_database_rejects_duplicates_and_bad_interval(sessions, make):
    with pytest.raises(IntegrityError):
        async with sessions.begin() as session:
            session.add_all(make())
