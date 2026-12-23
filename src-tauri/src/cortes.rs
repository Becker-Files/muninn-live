//! Cortes automáticos 9:16 (1080x1920) p/ Instagram + legenda.
//! Respeita a zona morta do Instagram; timelapse 1x/2x/4x/8x/16x.
//! Detecção por reação do chat/áudio — NUNCA analisar mão ao vivo.
pub const LARGURA: u32 = 1080;
pub const ALTURA: u32 = 1920;
pub const VELOCIDADES: [u8; 5] = [1, 2, 4, 8, 16];
pub fn estado() -> &'static str { "cortes: esqueleto" }
