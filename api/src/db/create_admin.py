"""Cria o primeiro administrador ou redefine o acesso de um que esqueceu a senha.

Uso: uv run --env-file .env python -m src.db.create_admin
"""

import asyncio
import getpass
import sys

from src.config import get_settings
from src.db.session import create_engine, create_session_factory
from src.errors import AppError
from src.services.auth import Passwords
from src.services.users import UserService


async def save(name: str, email: str, password: str) -> bool:
    settings = get_settings()
    settings.require("database_url")
    engine = create_engine(settings.database_url)
    try:
        return await UserService(create_session_factory(engine), Passwords()).save_admin(name, email, password)
    finally:
        await engine.dispose()


def main() -> None:
    name, email = input("Nome: "), input("Email: ")
    password = getpass.getpass("Senha (6 a 128 caracteres, não aparece na tela): ")
    if password != getpass.getpass("Repita a senha: "):
        sys.exit("As senhas não são iguais.")
    try:
        created = asyncio.run(save(name, email, password))
    except AppError as error:
        details = "; ".join(f"{d['field']}: {d['message']}" for d in error.details or [])
        sys.exit(f"{error.message}. {details}".strip())
    print("Administrador criado." if created else "Usuário já existia: senha redefinida, acesso de admin e ativo.")


if __name__ == "__main__":
    main()
