//! Alertas em faixa no topo (estilo jornal), sem tampar a tela —
//! pode haver mão importante acontecendo. Eventos da Kick (live).
//! Liga/desliga por evento.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Evento {
    // Kick
    Seguidor,
    Inscricao,
    Doacao,
    Raid,
    Compartilhamento,
}

impl Evento {
    pub fn texto(&self, quem: &str, detalhe: &str) -> String {
        match self {
            Evento::Seguidor => format!("{quem} começou a seguir!"),
            Evento::Inscricao => format!("{quem} se inscreveu!"),
            Evento::Doacao => format!("{quem} doou {detalhe}!"),
            Evento::Raid => format!("{quem} chegou de raid com {detalhe}!"),
            Evento::Compartilhamento => format!("{quem} compartilhou a live!"),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AlertasConfig {
    pub seguidor: bool,
    pub inscricao: bool,
    pub doacao: bool,
    pub raid: bool,
    pub som: bool,
}

impl Default for AlertasConfig {
    fn default() -> Self {
        Self {
            seguidor: true,
            inscricao: true,
            doacao: true,
            raid: true,
            som: true,
        }
    }
}

impl AlertasConfig {
    pub fn ligado(&self, evento: Evento) -> bool {
        match evento {
            Evento::Seguidor => self.seguidor,
            Evento::Inscricao => self.inscricao,
            Evento::Doacao => self.doacao,
            Evento::Raid => self.raid,
            Evento::Compartilhamento => self.seguidor,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn textos_e_liga_desliga() {
        assert!(Evento::Seguidor.texto("mari.clara", "").contains("seguir"));
        let mut c = AlertasConfig::default();
        assert!(c.ligado(Evento::Doacao));
        c.doacao = false;
        assert!(!c.ligado(Evento::Doacao));
    }
}
