//! Saúde do PC: política de degraus com histerese (espelho de
//! `ui/regras.js`). Notebook fraco: pressão sustentada alivia
//! prévia/medidores, desenho da live e qualidade — sem oscilar e
//! sem travar. Temperatura não entra: leitura não é confiável.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
pub struct LeituraPc {
    pub cpu_programa: f32, // % (pode passar de 100 em vários núcleos)
    pub memoria_programa_mb: f32,
    pub cpu_sistema: f32, // %
    pub memoria_sistema_percentual: f32,
}

/// 0 = folga, 1 = atenção, 2 = pressão, 3 = crítico.
pub fn pressao(l: &LeituraPc) -> u8 {
    if l.cpu_programa > 70.0
        || l.cpu_sistema > 92.0
        || l.memoria_programa_mb > 900.0
        || l.memoria_sistema_percentual > 93.0
    {
        3
    } else if l.cpu_programa > 45.0
        || l.cpu_sistema > 82.0
        || l.memoria_programa_mb > 600.0
        || l.memoria_sistema_percentual > 87.0
    {
        2
    } else if l.cpu_programa > 30.0
        || l.cpu_sistema > 70.0
        || l.memoria_programa_mb > 400.0
        || l.memoria_sistema_percentual > 80.0
    {
        1
    } else {
        0
    }
}

#[derive(Debug, Clone, Copy, Default)]
pub struct Degraus {
    pub nivel: u8,
    acima: u8,
    abaixo: u8,
}

impl Degraus {
    /// Sobe um degrau após 3 leituras seguidas acima do nível atual;
    /// desce um após 10 seguidas com folga. Retorna se mudou.
    pub fn passo(&mut self, leitura: &LeituraPc, automatica: bool) -> bool {
        if !automatica {
            self.acima = 0;
            self.abaixo = 0;
            return false;
        }
        let p = pressao(leitura);
        if p > self.nivel {
            self.acima += 1;
            self.abaixo = 0;
            if self.acima >= 3 {
                self.nivel += 1;
                self.acima = 0;
                return true;
            }
        } else if p < self.nivel {
            self.abaixo += 1;
            self.acima = 0;
            if self.abaixo >= 10 {
                self.nivel -= 1;
                self.abaixo = 0;
                return true;
            }
        } else {
            self.acima = 0;
            self.abaixo = 0;
        }
        false
    }
}

pub const ORDEM_QUALIDADE: [&str; 4] = ["1080p60", "1080p30", "720p30", "540p30"];

/// Qualidade efetiva conforme o degrau (a escolha salva não muda).
pub fn qualidade_efetiva(escolhida: &str, nivel: u8) -> &'static str {
    let i = ORDEM_QUALIDADE
        .iter()
        .position(|q| *q == escolhida)
        .unwrap_or(2);
    let descer = match nivel {
        0 | 1 => 0,
        2 => 1,
        _ => 2,
    };
    ORDEM_QUALIDADE[(i + descer).min(ORDEM_QUALIDADE.len() - 1)]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn leitura(cpu_programa: f32) -> LeituraPc {
        LeituraPc {
            cpu_programa,
            ..Default::default()
        }
    }

    #[test]
    fn pressao_por_limiares() {
        assert_eq!(pressao(&leitura(10.0)), 0);
        assert_eq!(pressao(&leitura(35.0)), 1);
        assert_eq!(pressao(&leitura(50.0)), 2);
        assert_eq!(pressao(&leitura(100.0)), 3);
        assert_eq!(
            pressao(&LeituraPc {
                memoria_programa_mb: 1500.0,
                ..Default::default()
            }),
            3
        );
    }

    #[test]
    fn degraus_com_histerese_sem_oscilar() {
        let mut d = Degraus::default();
        // 2 leituras altas não sobem; a 3ª sobe um degrau só
        assert!(!d.passo(&leitura(100.0), true));
        assert!(!d.passo(&leitura(100.0), true));
        assert!(d.passo(&leitura(100.0), true));
        assert_eq!(d.nivel, 1);
        // folga curta não desce; 10 seguidas descem um
        for _ in 0..9 {
            assert!(!d.passo(&leitura(5.0), true));
        }
        assert_eq!(d.nivel, 1);
        assert!(d.passo(&leitura(5.0), true));
        assert_eq!(d.nivel, 0);
        // automática desligada nunca mexe
        for _ in 0..5 {
            assert!(!d.passo(&leitura(100.0), false));
        }
        assert_eq!(d.nivel, 0);
    }

    #[test]
    fn qualidade_desce_por_degrau() {
        assert_eq!(qualidade_efetiva("1080p60", 0), "1080p60");
        assert_eq!(qualidade_efetiva("1080p60", 2), "1080p30");
        assert_eq!(qualidade_efetiva("1080p60", 3), "720p30");
        assert_eq!(qualidade_efetiva("720p30", 3), "540p30");
        assert_eq!(qualidade_efetiva("qualquer", 0), "720p30");
    }
}
