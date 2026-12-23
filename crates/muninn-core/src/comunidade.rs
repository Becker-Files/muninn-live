//! Comunidade: rankings (quem mais fica, quem mais doou, quem mais
//! falou), novos de hoje, sumidos, MVP, aniversário de casa, quem
//! mais gerou corte, banidos e histórico de lives. Sem a Kick
//! conectada, mede participantes do chat do estúdio — quem assiste
//! calado sem aparecer no chat não é visível (limite conhecido).

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Pessoa {
    pub nome: String,
    pub lives_assistidas: u32,
    pub minutos_presente: u64,
    pub mensagens: u64,
    pub doado: f64,
    pub cortes_gerados: u32,
    pub primeira_vez_dia: i64, // dias desde a época (para aniversário)
    pub ultima_vez_dia: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Banido {
    pub nome: String,
    pub banido_por: String,
    pub motivo: String,
    pub dia: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ResumoLive {
    pub duracao_segundos: u64,
    pub entradas: u32,
    pub saidas: u32,
    pub pico: u32,
    pub mensagens: u64,
    pub perguntas: u64,
    pub alertas: u32,
}

impl ResumoLive {
    /// Retenção simples: quem ficou até o fim / quem entrou.
    pub fn retencao_percentual(&self) -> u32 {
        if self.entradas == 0 {
            return 0;
        }
        let ficaram = self.entradas.saturating_sub(self.saidas);
        ficaram * 100 / self.entradas
    }
}

#[derive(Debug, Default)]
pub struct Comunidade {
    pub pessoas: HashMap<String, Pessoa>,
    pub banidos: Vec<Banido>,
    pub historico: Vec<ResumoLive>,
}

impl Comunidade {
    pub fn registrar_presenca(&mut self, nome: &str, dia: i64) -> bool {
        let novo = !self.pessoas.contains_key(nome);
        let p = self.pessoas.entry(nome.to_string()).or_insert_with(|| Pessoa {
            nome: nome.to_string(),
            primeira_vez_dia: dia,
            ultima_vez_dia: dia,
            ..Default::default()
        });
        p.lives_assistidas += 1;
        p.ultima_vez_dia = dia;
        novo
    }

    fn ranking<F: Fn(&Pessoa) -> f64>(&self, chave: F, limite: usize) -> Vec<Pessoa> {
        let mut lista: Vec<Pessoa> = self.pessoas.values().cloned().collect();
        lista.sort_by(|a, b| chave(b).partial_cmp(&chave(a)).unwrap_or(std::cmp::Ordering::Equal));
        lista.truncate(limite);
        lista
    }

    pub fn quem_mais_fica(&self, limite: usize) -> Vec<Pessoa> {
        self.ranking(|p| p.minutos_presente as f64 + p.lives_assistidas as f64 * 60.0, limite)
    }

    pub fn quem_mais_doou(&self, limite: usize) -> Vec<Pessoa> {
        self.ranking(|p| p.doado, limite)
    }

    pub fn quem_mais_falou(&self, limite: usize) -> Vec<Pessoa> {
        self.ranking(|p| p.mensagens as f64, limite)
    }

    pub fn quem_mais_gerou_corte(&self, limite: usize) -> Vec<Pessoa> {
        self.ranking(|p| p.cortes_gerados as f64, limite)
    }

    /// Sumidos: vinham sempre e não aparecem há `dias` dias.
    pub fn sumidos(&self, hoje: i64, dias: i64) -> Vec<Pessoa> {
        self.pessoas
            .values()
            .filter(|p| p.lives_assistidas >= 3 && hoje - p.ultima_vez_dia >= dias)
            .cloned()
            .collect()
    }

    pub fn aniversariantes(&self, hoje: i64) -> Vec<Pessoa> {
        self.pessoas
            .values()
            .filter(|p| hoje > p.primeira_vez_dia && (hoje - p.primeira_vez_dia) % 365 == 0)
            .cloned()
            .collect()
    }

    pub fn banir(&mut self, nome: &str, por: &str, motivo: &str, dia: i64) {
        self.banidos.push(Banido {
            nome: nome.into(),
            banido_por: por.into(),
            motivo: motivo.into(),
            dia,
        });
    }

    pub fn desbanir(&mut self, nome: &str) -> bool {
        let antes = self.banidos.len();
        self.banidos.retain(|b| b.nome != nome);
        self.banidos.len() != antes
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rankings_e_banidos() {
        let mut c = Comunidade::default();
        assert!(c.registrar_presenca("ana", 100));
        assert!(!c.registrar_presenca("ana", 101));
        c.registrar_presenca("bia", 101);
        c.pessoas.get_mut("ana").unwrap().doado = 50.0;
        c.pessoas.get_mut("bia").unwrap().mensagens = 99;
        assert_eq!(c.quem_mais_doou(1)[0].nome, "ana");
        assert_eq!(c.quem_mais_falou(1)[0].nome, "bia");
        c.banir("spam", "Muninn", "spam", 101);
        assert_eq!(c.banidos.len(), 1);
        assert!(c.desbanir("spam"));
    }

    #[test]
    fn retencao() {
        let r = ResumoLive { entradas: 100, saidas: 25, ..Default::default() };
        assert_eq!(r.retencao_percentual(), 75);
    }
}
