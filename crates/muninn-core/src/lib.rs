//! Muninn Live — núcleo (regras e lógica, sem janela).
//!
//! Foco de transmissão e chat: **só Kick**. Instagram entra como cena
//! de corte vertical (9:16), não como destino de live.
//!
//! REGRA DURA (política do CoinPoker): nunca analisar mão ao vivo nem
//! sugerir jogada com o cliente de pôquer aberto. Análise de mão só
//! depois da sessão, com o cliente fechado. Cortes são pós-mão.
//! Nenhum segredo/token é pedido no chat: chaves vão para o cofre do
//! Windows (fase nativa), nunca para o código nem para o repositório.

pub mod alertas;
pub mod atualizacao;
pub mod captura_react;
pub mod chat_kick;
pub mod chat_real;
pub mod comunidade;
pub mod config;
pub mod cortes;
pub mod doacoes;
pub mod mesas;
pub mod transmissao;
pub mod mixer;
pub mod saude;
pub mod verificacao;
pub mod voz;

pub const VERSAO: &str = env!("CARGO_PKG_VERSION");
