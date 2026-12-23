# -*- mode: python ; coding: utf-8 -*-
"""Spec do PyInstaller: gera um único MuninnLive.exe (onefile).

Uso (na raiz do repositório, com PyInstaller instalado):
    pyinstaller build/muninn-live.spec --noconfirm --clean

O resultado fica em dist/MuninnLive.exe e roda em qualquer Windows sem
Python e sem instalar dependências: interpretador e bibliotecas vão
embutidos no próprio executável.

Normalmente ninguém roda isto na mão: o GitHub Actions
(.github/workflows/build-windows.yml) gera o .exe numa máquina Windows
da nuvem a cada tag v* e publica na Release do GitHub.
"""

import os

# SPECPATH é a pasta deste arquivo (build/); a raiz do projeto é a pasta acima.
RAIZ = os.path.dirname(os.path.abspath(SPECPATH))
SRC = os.path.join(RAIZ, "src")
ENTRADA = os.path.join(RAIZ, "build", "muninn_live_entry.py")

a = Analysis(
    [ENTRADA],
    pathex=[SRC],
    binaries=[],
    datas=[],
    hiddenimports=[],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="MuninnLive",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    # Escolha do console:
    # - Agora (esqueleto, sem interface): console=True, para dar dois
    #   cliques e ver o estado impresso confirmando que o .exe funciona.
    # - Fase 2 (janela pywebview): trocar para console=False, para abrir
    #   só a janela do estúdio, sem janela preta de console atrás.
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    # icon=os.path.join(RAIZ, "build", "muninn.ico"),  # quando houver ícone
)
