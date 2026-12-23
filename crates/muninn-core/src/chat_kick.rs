//! Chat da Kick (única plataforma de live): comandos automáticos com
//! cooldown de 10s por comando e curadoria para a Muninn real.
//! A leitura real do chat entra na fase nativa; as regras já valem aqui.

use std::collections::HashMap;
use std::time::{Duration, Instant};

pub const COOLDOWN: Duration = Duration::from_secs(10);
pub const COMANDOS: [&str; 5] = ["!instagram", "!pix", "!horario", "!uptime", "!comandos"];

#[derive(Debug, Clone)]
pub struct ContextoChat {
    pub instagram: String,
    pub chave_pix: String,
    pub horario_lives: String,
    /// Segundos desde o início da live (None = fora do ar).
    pub uptime_segundos: Option<u64>,
}

pub fn formatar_uptime(segundos: u64) -> String {
    let (h, m, s) = (segundos / 3600, (segundos % 3600) / 60, segundos % 60);
    if h > 0 {
        format!("{h}h{m:02}min")
    } else if m > 0 {
        format!("{m}min{s:02}s")
    } else {
        format!("{s}s")
    }
}

/// Resposta automática de um comando, se existir.
pub fn resposta_comando(texto: &str, ctx: &ContextoChat) -> Option<String> {
    let cmd = texto.trim().split_whitespace().next()?.to_lowercase();
    match cmd.as_str() {
        "!instagram" => Some(format!("Segue lá no Instagram: @{}", ctx.instagram)),
        "!pix" => {
            if ctx.chave_pix.trim().is_empty() {
                Some("A chave Pix ainda não foi configurada.".into())
            } else {
                Some(format!("Pix para apoiar a live: {}", ctx.chave_pix.trim()))
            }
        }
        "!horario" => {
            if ctx.horario_lives.trim().is_empty() {
                Some("O horário das lives ainda não foi definido.".into())
            } else {
                Some(format!("Horário das lives: {}", ctx.horario_lives.trim()))
            }
        }
        "!uptime" => Some(match ctx.uptime_segundos {
            Some(s) => format!("A live está no ar há {}.", formatar_uptime(s)),
            None => "A live ainda não começou.".into(),
        }),
        "!comandos" => Some(format!("Comandos: {}", COMANDOS.join(" "))),
        _ => None,
    }
}

/// Cooldown de 10s por comando (evita flood de respostas).
#[derive(Default)]
pub struct Cooldowns {
    ultimo: HashMap<String, Instant>,
}

impl Cooldowns {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn pode(&mut self, cmd: &str) -> bool {
        self.pode_em(cmd, Instant::now())
    }

    pub fn pode_em(&mut self, cmd: &str, agora: Instant) -> bool {
        match self.ultimo.get(cmd) {
            Some(t) if agora.duration_since(*t) < COOLDOWN => false,
            _ => {
                self.ultimo.insert(cmd.to_string(), agora);
                true
            }
        }
    }
}

/// Curadoria: o que a Muninn pode trazer para o usuário durante a live.
/// Xingamento, spam e link não chegam nele; pergunta e menção sobem.
/// Nunca comenta mão ao vivo (regra CoinPoker) — isso é papel dela,
/// aqui só filtramos o ruído óbvio.
pub fn vale_trazer(texto: &str) -> bool {
    let t = texto.trim().to_lowercase();
    if t.is_empty() || t.len() < 3 {
        return false;
    }
    if t.contains("http://") || t.contains("https://") || t.contains("www.") {
        return false;
    }
    // repetição de caractere = spam ("kkkkkkkkkk", "!!!!!!!!")
    let mut ultimo = '\0';
    let mut repeticoes = 0;
    for c in t.chars() {
        if c == ultimo {
            repeticoes += 1;
            if repeticoes >= 8 {
                return false;
            }
        } else {
            ultimo = c;
            repeticoes = 0;
        }
    }
    true
}

pub fn prioridade(texto: &str) -> u8 {
    let t = texto.to_lowercase();
    if t.contains('?') {
        2
    } else if t.contains("muninn") {
        1
    } else {
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ctx() -> ContextoChat {
        ContextoChat {
            instagram: "becker.files".into(),
            chave_pix: "chave@exemplo.com".into(),
            horario_lives: "seg a sex, 20h".into(),
            uptime_segundos: Some(3725),
        }
    }

    #[test]
    fn comandos_respondem() {
        assert!(resposta_comando("!instagram", &ctx()).unwrap().contains("@becker.files"));
        assert!(resposta_comando("!pix", &ctx()).unwrap().contains("chave@exemplo.com"));
        assert!(resposta_comando("!horario", &ctx()).unwrap().contains("20h"));
        assert!(resposta_comando("!uptime", &ctx()).unwrap().contains("1h02min"));
        assert!(resposta_comando("!comandos", &ctx()).unwrap().contains("!instagram"));
        assert!(resposta_comando("oi pessoal", &ctx()).is_none());
    }

    #[test]
    fn cooldown_de_dez_segundos() {
        let mut cd = Cooldowns::new();
        let t0 = Instant::now();
        assert!(cd.pode_em("!pix", t0));
        assert!(!cd.pode_em("!pix", t0 + Duration::from_secs(5)));
        assert!(cd.pode_em("!pix", t0 + Duration::from_secs(11)));
        assert!(cd.pode_em("!instagram", t0 + Duration::from_secs(5)));
    }

    #[test]
    fn curadoria_filtra_spam_e_link() {
        assert!(!vale_trazer("https://spam.example"));
        assert!(!vale_trazer("kkkkkkkkkkkk"));
        assert!(vale_trazer("qual seu horário de live?"));
        assert_eq!(prioridade("que horas começa?"), 2);
    }
}
