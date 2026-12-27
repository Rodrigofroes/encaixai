"""Divide Markdown por títulos em trechos que cabem no limite de 512 tokens do e5."""

import re
from dataclasses import dataclass

MAX_CHARS = 1200  # ~400 tokens em português
_HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*#*$")
_FENCE = re.compile(r"^\s*(```|~~~)")


@dataclass(frozen=True)
class Section:
    heading: str | None
    content: str

    @property
    def text(self) -> str:
        return f"{self.heading}\n{self.content}" if self.heading else self.content


def _sections(markdown: str):
    path: list[tuple[int, str]] = []
    lines: list[str] = []
    fence = None

    def current() -> Section | None:
        body = "\n".join(lines).strip()
        return Section(" > ".join(title for _, title in path) or None, body) if body else None

    for line in markdown.splitlines():
        marker = _FENCE.match(line)
        if marker:
            fence = None if fence == marker[1] else (fence or marker[1])
        heading = None if fence or marker else _HEADING.match(line)
        if heading is None:
            lines.append(line)
            continue
        if section := current():
            yield section
        lines.clear()
        level = len(heading[1])
        path = [(lv, title) for lv, title in path if lv < level] + [(level, heading[2])]
    if section := current():
        yield section


def _pieces(text: str, limit: int, separators=("\n\n", "\n", " ")):
    """Quebra no maior separador possível: parágrafo, linha, palavra e, por fim, corte seco."""
    if len(text) <= limit:
        yield text
        return
    if not separators:
        yield from (text[i : i + limit] for i in range(0, len(text), limit))
        return
    separator, rest = separators[0], separators[1:]
    buffer = ""
    for part in text.split(separator):
        candidate = f"{buffer}{separator}{part}" if buffer else part
        if len(candidate) <= limit:
            buffer = candidate
            continue
        if buffer:
            yield buffer
        buffer = ""
        if len(part) <= limit:
            buffer = part
        else:
            yield from _pieces(part, limit, rest)
    if buffer:
        yield buffer


def split_markdown(markdown: str, max_chars: int = MAX_CHARS) -> list[Section]:
    result = []
    for section in _sections(markdown.lstrip("\ufeff")):
        heading = section.heading[:200] if section.heading else None
        limit = max_chars - len(heading or "")
        result += [Section(heading, piece.strip()) for piece in _pieces(section.content, limit) if piece.strip()]
    return result
