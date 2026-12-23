//! Mixer de áudio: microfone, react/vídeo, jogo, pôquer e saída da
//! live. A Muninn ajusta sozinha ouvindo a mistura (fase nativa);
//! o painel fica visível para o usuário conferir.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Canal {
    Microfone,
    React,
    Jogo,
    Poker,
    SaidaLive,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct NivelCanal {
    pub volume: u8, // 0..=100
    pub mudo: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Mixer {
    pub microfone: NivelCanal,
    pub react: NivelCanal,
    pub jogo: NivelCanal,
    pub poker: NivelCanal,
    pub saida_live: NivelCanal,
}

impl Default for Mixer {
    fn default() -> Self {
        let n = |volume| NivelCanal { volume, mudo: false };
        Self {
            microfone: n(100),
            react: n(70),
            jogo: n(60),
            poker: n(27), // volume que já valia para as mesas
            saida_live: n(100),
        }
    }
}

impl Mixer {
    pub fn nivel(&self, canal: Canal) -> NivelCanal {
        match canal {
            Canal::Microfone => self.microfone,
            Canal::React => self.react,
            Canal::Jogo => self.jogo,
            Canal::Poker => self.poker,
            Canal::SaidaLive => self.saida_live,
        }
    }

    /// Ganho final de um canal (0.0..=1.0), já com mudo e saída geral.
    pub fn ganho(&self, canal: Canal) -> f32 {
        let n = self.nivel(canal);
        if n.mudo || self.saida_live.mudo {
            return 0.0;
        }
        (n.volume.min(100) as f32 / 100.0)
            * (self.saida_live.volume.min(100) as f32 / 100.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ganho_respeita_mudo_e_saida() {
        let mut m = Mixer::default();
        assert!((m.ganho(Canal::Microfone) - 1.0).abs() < f32::EPSILON);
        assert!((m.ganho(Canal::Poker) - 0.27).abs() < 0.001);
        m.jogo.mudo = true;
        assert_eq!(m.ganho(Canal::Jogo), 0.0);
        m.saida_live.volume = 50;
        assert!((m.ganho(Canal::Microfone) - 0.5).abs() < f32::EPSILON);
    }
}
