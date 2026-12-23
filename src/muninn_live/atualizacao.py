"""Atualizacao automatica pelo GitHub Releases.

Fase 7: ao abrir, consultar a ultima release do repositorio privado
Becker-Files/muninn-live, comparar com a versao atual e, havendo versao
nova assinada, baixar e aplicar. O esqueleto so compara versoes.
"""

from __future__ import annotations

from . import __version__

REPOSITORIO = "Becker-Files/muninn-live"


def _partes(versao: str) -> tuple[int, ...]:
    limpa = versao.strip().lstrip("vV").split("-")[0]
    return tuple(int(p) if p.isdigit() else 0 for p in limpa.split("."))


def tem_versao_nova(ultima_release: str, atual: str = __version__) -> bool:
    """True se a release for mais nova que a versao instalada."""
    return _partes(ultima_release) > _partes(atual)


def checar_atualizacao() -> str | None:
    """Fase 7: consultar o GitHub Releases. Esqueleto: sem rede."""
    return None
