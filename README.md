# Muninn Live

Estúdio de live do Muninn: pôquer, jogo, react e vibe code,
transmitindo para a **Kick**, com cortes verticais automáticos para
**Instagram** (@becker.files) e **TikTok**.

Programa desktop em **Rust + Tauri** (notebook fraco: Rust ocupa bem
menos memória). A interface é a aprovada cena por cena na versão web,
agora dentro do programa — não é mais esqueleto vazio.

> **Regra dura (política do CoinPoker):** nunca analisar mão ao vivo
> nem sugerir jogada com o cliente de pôquer aberto. Análise de mão
> só depois da sessão, com o cliente fechado. Cortes são pós-mão.

## O que já está dentro

- **Cenas:** Início (verificação → vai sozinho para a Câmera),
  Câmera, Jogo, Pôquer (2/4/6/8 mesas, foco ação > mouse), React
  (link YouTube/Vimeo ou captura de aba), Vibe Code, TikTok e
  Instagram (vertical 9:16 respeitando a zona morta), Pausa, Fim
  (60s e resumo pós-live).
- **Dock laranja** estilo Apple; painéis em tela cheia (Mixer,
  Comunidade, Chat, Doações, Ajustes), nada abrindo embaixo da live.
- **Chat da Kick** à direita (maior), comandos automáticos
  `!instagram !pix !horario !uptime !comandos` com cooldown de 10s,
  curadoria para a Muninn real e modo Sem mic/Pausa ("Muninn assumiu").
- **Mixer:** microfone, react/vídeo, jogo, pôquer e saída da live.
- **Comunidade:** quem mais fica/doou/falou, novos, sumidos, MVP,
  sorteio gratuito, banidos, histórico de lives, meta de seguidores
  do Instagram (nasce desligada) e alertas em faixa no topo
  (seguidor, inscrição, doação, raid; rosa/presente no TikTok).
- **Cortes:** gravação vertical 1080×1920 no quadro, marcador na
  tecla **C**, cortes prontos na aba, guias de zona morta.
- **Doações Pix:** chave, copia e cola gerado, registro manual,
  total, meta, ranking e alerta. Sem solução de terceiros.

## O que ainda NÃO funciona de verdade (fase nativa)

- Transmissão RTMP para a Kick (chave vai para o cofre do Windows,
  nunca pedida no chat) e chat real da Kick conectado.
- Captura nativa das janelas do cliente de pôquer (mesas reais,
  mouse sobre a mesa, mesa pedindo ação) — hoje câmera/tela vêm do
  WebView2 e as mesas são exemplo até capturar a tela.
- Mixagem por fonte/processo com ajuste automático, cortes 100%
  automáticos com legenda, detecção automática de doação via API
  Pix própria e atualização automática.

## Baixar e usar

Aba **Actions** → workflow **Build Windows (.exe)** → **Run
workflow** → baixe o artefato **MuninnLive** (instalador). Tags `v*`
publicam na aba **Releases**. SmartScreen pode avisar (sem
assinatura digital ainda): **Mais informações → Executar assim mesmo**.

## Arquitetura

```
Janela desktop (Tauri, WebView2)
└── ui/                    interface completa (HTML/CSS/JS)
        │  ponte JS <-> Rust (commands)
src-tauri/src/             janela + captura/áudio/transmissão/atualização
crates/muninn-core/        regras testáveis sem janela:
├── config.rs              preferências (meta desligada, máx. 8 mesas)
├── chat_kick.rs           comandos (cooldown 10s) + curadoria
├── mesas.rs               foco: ação > mouse > primeira
├── cortes.rs              9:16, zona morta Instagram/TikTok, timelapse
├── mixer.rs               canais e ganhos
├── alertas.rs             eventos Kick/TikTok, liga/desliga
├── comunidade.rs          rankings, banidos, histórico, retenção
├── doacoes.rs             Pix copia e cola (EMV/CRC16), ranking
└── verificacao.rs         checagem do Início
```

Princípio: **automação máxima, tela mínima** — se a Muninn faz
sozinha, o controle não precisa aparecer.

## Verificação / testes

```
cargo test --manifest-path crates/muninn-core/Cargo.toml
```

O núcleo compila e testa em qualquer sistema. O programa completo
(Tauri) compila e testa no workflow do Windows, que gera o instalador.

## Rodar local (desenvolvimento)

Requer Rust stable + Node: `npm install && npm run tauri dev`.
Nenhuma credencial fica no código nem no repositório.
