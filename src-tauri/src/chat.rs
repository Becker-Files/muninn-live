//! Chat por plataforma (Kick, Twitch, YouTube, ...): adaptador por plataforma: leitura, comandos, moderação, curadoria.
//! Comandos automáticos com cooldown de 10s por comando.
use std::collections::HashMap;
use std::time::{Duration, Instant};
pub const COOLDOWN: Duration = Duration::from_secs(10);
pub fn resposta_comando(cmd: &str, instagram: &str) -> Option<String> {
    match cmd {
        "!instagram" => Some(format!("Segue lá: @{instagram}")),
        "!comandos" => Some("!instagram !pix !horario !uptime !comandos".into()),
        _ => None,
    }
}
pub struct Cooldowns { ultimo: HashMap<String, Instant> }
impl Cooldowns { pub fn new() -> Self { Self { ultimo: HashMap::new() } }
    pub fn pode(&mut self, cmd: &str) -> bool { let agora=Instant::now();
        match self.ultimo.get(cmd) { Some(t) if agora.duration_since(*t) < COOLDOWN => false,
            _ => { self.ultimo.insert(cmd.into(), agora); true } } } }
/// Extrai pedido da Vibe Code: "pedido: ..." entra na fila.
pub fn extrair_pedido(msg: &str) -> Option<&str> {
    msg.trim().strip_prefix("pedido:").map(str::trim).filter(|s| !s.is_empty()) }
#[cfg(test)] mod tests { use super::*;
    #[test] fn pedido() { assert_eq!(extrair_pedido("pedido: um timer"), Some("um timer")); } }

/// Chat unificado: comentários de TODAS as plataformas chegam num chat
/// só, o do Muninn Live, cada um com a logo da plataforma de origem
/// na frente (campo `plataforma`).
use crate::plataformas::Plataforma;
#[derive(Debug, Clone)]
pub struct MensagemChat {
    pub plataforma: Plataforma, // origem -> logo exibida na frente
    pub autor: String,
    pub texto: String,
    pub doacao: bool,
}
