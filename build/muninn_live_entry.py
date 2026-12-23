"""Ponto de entrada do executável MuninnLive.exe.

O PyInstaller precisa de um script simples para empacotar; este arquivo só
chama o ``main()`` do pacote. Assim o .exe roda sem Python instalado e sem
o usuário instalar dependência nenhuma: tudo vai dentro do executável.
"""

from muninn_live.app import main

if __name__ == "__main__":
    raise SystemExit(main())
