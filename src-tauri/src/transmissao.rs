//! Composição das cenas -> FFmpeg -> RTMP só para a Kick.
//! Chave de transmissão só no cofre do Windows, nunca no código,
//! nunca pedida no chat. Fase nativa.
pub const DESTINO: &str = "Kick";
pub fn estado() -> &'static str { "transmissao: RTMP Kick pendente (chave no cofre)" }
