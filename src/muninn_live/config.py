"""Configuracoes locais e segredos.

Nenhuma credencial ou chave de transmissao fica no codigo nem no
repositorio. Na fase da transmissao, a chave da Kick e tokens vao para o
cofre de credenciais do Windows (biblioteca `keyring`), e aqui so ficam
preferencias nao sensiveis (cena inicial, meta, horario das lives...).
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from pathlib import Path


@dataclass
class Config:
    """Preferencias do estudio (sem segredos)."""

    canal_kick: str = ""  # nome do canal; preencher na configuracao
    instagram: str = "becker.files"
    cena_inicial: str = "inicio"
    mesas_maximas: int = 8  # o usuario nao joga mais que 8 mesas
    meta_tipo: str = "instagram"  # meta principal: seguidores no Instagram
    meta_atual: int = 0
    meta_objetivo: int = 50
    meta_ligada: bool = False  # nasce desligada, como no Space
    horario_lives: str = ""  # usado pelo comando !horario
    extras: dict = field(default_factory=dict)

    def validar(self) -> list[str]:
        """Retorna lista de problemas; vazia = configuracao ok."""
        problemas: list[str] = []
        if not 1 <= self.mesas_maximas <= 8:
            problemas.append("mesas_maximas deve ficar entre 1 e 8")
        if self.meta_objetivo <= 0:
            problemas.append("meta_objetivo deve ser positivo")
        return problemas

    def salvar(self, caminho: Path) -> None:
        caminho.parent.mkdir(parents=True, exist_ok=True)
        caminho.write_text(
            json.dumps(asdict(self), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    @classmethod
    def carregar(cls, caminho: Path) -> "Config":
        if not caminho.exists():
            return cls()
        dados = json.loads(caminho.read_text(encoding="utf-8"))
        conhecidos = {f for f in cls.__dataclass_fields__}  # type: ignore[attr-defined]
        return cls(**{k: v for k, v in dados.items() if k in conhecidos})


def caminho_config_padrao() -> Path:
    """Onde a configuracao local mora (fora do repositorio)."""
    return Path.home() / ".muninn-live" / "config.json"


def obter_segredo(nome: str) -> str | None:
    """Le um segredo do cofre do sistema (ex.: chave de transmissao).

    Esqueleto: retorna None. Na fase 3, usar `keyring` (cofre do Windows).
    Nunca ler segredo de arquivo dentro do repositorio.
    """
    _ = nome
    return None
