//! Configurações do estúdio (as mesmas da versão web aprovada).
//! Segredos (chave de transmissão da Kick, credenciais Pix) NÃO ficam
//! aqui: vão para o cofre do Windows na fase nativa.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    /// Canal da Kick (único destino de live).
    pub canal_kick: String,
    /// @ do Instagram exibido pequenininho embaixo da webcam.
    pub instagram: String,
    /// Usuário não joga mais que 8 mesas.
    pub mesas_maximas: u8,
    pub mesas_grade: u8, // 2, 4, 6 ou 8
    /// Meta principal: seguidores no Instagram. Nasce desligada.
    pub meta_ligada: bool,
    pub meta_atual: u32,
    pub meta_objetivo: u32,
    pub horario_lives: String,
    pub comandos_ligados: bool,
    pub frase_inicio: String,
    pub frase_fim: String,
    /// Chave Pix pública (não é segredo; é o endereço de recebimento).
    pub chave_pix: String,
    pub qr_pix_no_palco: bool,
    pub meta_doacoes: f64,
    pub guias_zona_morta: bool,
    pub inverter_corte: bool,
    pub sensibilidade_corte: u8, // 1..=10
}

impl Default for Config {
    fn default() -> Self {
        Self {
            canal_kick: String::new(),
            instagram: "becker.files".into(),
            mesas_maximas: 8,
            mesas_grade: 4,
            meta_ligada: false,
            meta_atual: 0,
            meta_objetivo: 50,
            horario_lives: String::new(),
            comandos_ligados: true,
            frase_inicio: "A live já vai começar".into(),
            frase_fim: "Valeu por assistir!".into(),
            chave_pix: String::new(),
            qr_pix_no_palco: false,
            meta_doacoes: 0.0,
            guias_zona_morta: true,
            inverter_corte: false,
            sensibilidade_corte: 5,
        }
    }
}

impl Config {
    pub fn validar(&self) -> Vec<&'static str> {
        let mut p = vec![];
        if !(1..=8).contains(&self.mesas_maximas) {
            p.push("mesas_maximas deve ficar entre 1 e 8");
        }
        if ![2, 4, 6, 8].contains(&self.mesas_grade) {
            p.push("mesas_grade deve ser 2, 4, 6 ou 8");
        }
        if self.meta_objetivo == 0 {
            p.push("meta_objetivo deve ser positivo");
        }
        if !(1..=10).contains(&self.sensibilidade_corte) {
            p.push("sensibilidade_corte deve ficar entre 1 e 10");
        }
        p
    }

    pub fn meta_percentual(&self) -> u32 {
        if self.meta_objetivo == 0 {
            return 0;
        }
        ((self.meta_atual as u64 * 100) / self.meta_objetivo as u64).min(100) as u32
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn padrao_meta_desligada_e_oito_mesas() {
        let c = Config::default();
        assert!(!c.meta_ligada);
        assert_eq!(c.mesas_maximas, 8);
        assert_eq!(c.instagram, "becker.files");
        assert!(c.validar().is_empty());
    }

    #[test]
    fn valida_grade_e_meta() {
        let mut c = Config::default();
        c.mesas_grade = 9;
        c.meta_objetivo = 0;
        assert_eq!(c.validar().len(), 2);
    }

    #[test]
    fn percentual_da_meta() {
        let mut c = Config::default();
        c.meta_atual = 37;
        c.meta_objetivo = 50;
        assert_eq!(c.meta_percentual(), 74);
    }
}
