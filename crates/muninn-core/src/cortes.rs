//! Cortes verticais 9:16 (1080x1920) para Instagram e TikTok.
//! Câmera em cima, acontecimento embaixo (inversível), conteúdo só na
//! zona livre — fora da zona morta de botões/legenda/topo de cada app.
//! Timelapse 1x/2x/4x/8x/16x; para sozinho em 3:00. Detecção por
//! reação (áudio/chat/tela) ou marcador manual (tecla C) — NUNCA por
//! leitura de cartas nem análise de mão ao vivo.

pub const LARGURA: u32 = 1080;
pub const ALTURA: u32 = 1920;
pub const VELOCIDADES: [u8; 5] = [1, 2, 4, 8, 16];
pub const DURACAO_MAX_SEGUNDOS: u32 = 180;
pub const JANELA_CORTE_AUTOMATICO_SEGUNDOS: u32 = 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DestinoCorte {
    Instagram,
    TikTok,
}

/// Zonas mortas em fração da altura/largura do quadro 9:16
/// (topo, base, lateral direita dos botões).
#[derive(Debug, Clone, Copy)]
pub struct ZonaMorta {
    pub topo: f32,
    pub base: f32,
    pub direita: f32,
}

pub fn zona_morta(destino: DestinoCorte) -> ZonaMorta {
    match destino {
        // Reels: topo (câmera/abas), base (legenda/link), direita (like/comentário)
        DestinoCorte::Instagram => ZonaMorta { topo: 0.12, base: 0.22, direita: 0.16 },
        // TikTok: topo (abas), base (legenda/@), direita (like/comentário/share)
        DestinoCorte::TikTok => ZonaMorta { topo: 0.10, base: 0.20, direita: 0.18 },
    }
}

/// Retângulo livre (x, y, largura, altura) em pixels do quadro final.
pub fn area_livre(destino: DestinoCorte) -> (u32, u32, u32, u32) {
    let z = zona_morta(destino);
    let y = (ALTURA as f32 * z.topo) as u32;
    let altura = ALTURA - y - (ALTURA as f32 * z.base) as u32;
    let largura = LARGURA - (LARGURA as f32 * z.direita) as u32;
    (0, y, largura, altura)
}

pub fn velocidade_valida(v: u8) -> bool {
    VELOCIDADES.contains(&v)
}

/// Timelapse acelera sem áudio; 1x mantém microfone + som da tela.
pub fn tem_audio(velocidade: u8) -> bool {
    velocidade == 1
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quadro_e_velocidades() {
        assert_eq!((LARGURA, ALTURA), (1080, 1920));
        assert!(velocidade_valida(16));
        assert!(!velocidade_valida(3));
        assert!(tem_audio(1));
        assert!(!tem_audio(4));
    }

    #[test]
    fn area_livre_dentro_do_quadro() {
        for destino in [DestinoCorte::Instagram, DestinoCorte::TikTok] {
            let (x, y, w, h) = area_livre(destino);
            assert_eq!(x, 0);
            assert!(y > 0 && y + h < ALTURA);
            assert!(w < LARGURA);
        }
    }
}
