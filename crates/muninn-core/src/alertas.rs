//! Alertas em faixa no topo (estilo jornal), sem tampar a tela —
//! pode haver mão importante acontecendo. Eventos da Kick (live) e
//! do TikTok (cena vertical: rosa/presente). Liga/desliga por evento.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Evento {
    // Kick
    Seguidor,
    Inscricao,
    Doacao,
    Raid,
    // TikTok
    Rosa,
    Presente,
    NovoSeguidorTikTok,
    AssinanteTikTok,
    Compartilhamento,
}

impl Evento {
    pub fn texto(&self, quem: &str, detalhe: &str) -> String {
        match self {
            Evento::Seguidor => format!("{quem} começou a seguir!"),
            Evento::Inscricao => format!("{quem} se inscreveu!"),
            Evento::Doacao => format!("{quem} doou {detalhe}!"),
            Evento::Raid => format!("{quem} chegou de raid com {detalhe}!"),
            Evento::Rosa => format!("{quem} mandou uma rosa no TikTok!"),
            Evento::Presente => format!("{quem} mandou {detalhe} no TikTok!"),
            Evento::NovoSeguidorTikTok => format!("{quem} seguiu no TikTok!"),
            Evento::AssinanteTikTok => format!("{quem} assinou no TikTok!"),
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
    pub rosa: bool,
    pub presente: bool,
    pub som: bool,
}

impl Default for AlertasConfig {
    fn default() -> Self {
        Self {
            seguidor: true,
            inscricao: true,
            doacao: true,
            raid: true,
            rosa: true,
            presente: true,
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
            Evento::Rosa => self.rosa,
            Evento::Presente => self.presente,
            Evento::NovoSeguidorTikTok | Evento::AssinanteTikTok | Evento::Compartilhamento => {
                self.presente
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn textos_e_liga_desliga() {
        assert!(Evento::Rosa.texto("mari.clara", "").contains("rosa"));
        let mut c = AlertasConfig::default();
        assert!(c.ligado(Evento::Doacao));
        c.doacao = false;
        assert!(!c.ligado(Evento::Doacao));
    }
}
