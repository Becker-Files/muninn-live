//! Leitura real do chat da Kick (sem login): o chat público da Kick
//! é distribuído por websocket (Pusher). Aqui ficam só as regras
//! puras e testáveis: normalizar o slug do canal, interpretar os
//! quadros que chegam, evitar mensagem duplicada na reconexão e o
//! ritmo de reconexão. A conexão em si mora no programa desktop.
//! Enviar mensagem exige OAuth oficial da Kick — não é feito aqui.

use std::collections::VecDeque;

use serde::Serialize;
use serde_json::Value;

/// Aceita "canal", "@canal", "kick.com/canal" ou o link inteiro
/// (inclusive popout de chat) e devolve só o slug, em minúsculas.
pub fn normalizar_slug(entrada: &str) -> Option<String> {
    let mut s = entrada.trim().to_lowercase();
    if s.is_empty() {
        return None;
    }
    for prefixo in [
        "https://www.kick.com/",
        "http://www.kick.com/",
        "https://kick.com/",
        "http://kick.com/",
        "www.kick.com/",
        "kick.com/",
    ] {
        if let Some(resto) = s.strip_prefix(prefixo) {
            s = resto.to_string();
            break;
        }
    }
    if let Some(resto) = s.strip_prefix("popout/") {
        s = resto.to_string();
    }
    let slug = s
        .trim_start_matches('@')
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("")
        .trim()
        .to_string();
    if slug.is_empty()
        || slug.len() > 40
        || !slug
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return None;
    }
    Some(slug)
}

/// Ids do canal vindos de `GET kick.com/api/v2/channels/{slug}`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CanalKick {
    pub canal_id: u64,
    pub chatroom_id: u64,
    pub nome: String,
}

pub fn interpretar_canal(json: &str) -> Option<CanalKick> {
    let v: Value = serde_json::from_str(json).ok()?;
    let canal_id = v.get("id")?.as_u64()?;
    let chatroom_id = v.get("chatroom")?.get("id")?.as_u64()?;
    let nome = v
        .get("user")
        .and_then(|u| u.get("username"))
        .and_then(|n| n.as_str())
        .or_else(|| v.get("slug").and_then(|n| n.as_str()))
        .unwrap_or("")
        .to_string();
    Some(CanalKick {
        canal_id,
        chatroom_id,
        nome,
    })
}

/// Espectadores agora: `livestream.viewer_count` do canal.
/// Sem live (livestream nulo) ou sem campo -> None (mostra —).
pub fn interpretar_espectadores(json: &str) -> Option<u64> {
    let v: Value = serde_json::from_str(json).ok()?;
    v.get("livestream")?.get("viewer_count")?.as_u64()
}

/// Credenciais públicas do websocket, pedidas à Kick por canal
/// (`POST web.kick.com/api/v1/realtime/channels/{id}/chat/connection`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CredenciaisChat {
    pub app_key: String,
    pub cluster: String,
}

/// Reserva conhecida (conferida em 2026-12): se a Kick não responder
/// o pedido de credenciais, tenta esta; se ela recusar, pede de novo.
pub fn credenciais_reserva() -> CredenciaisChat {
    CredenciaisChat {
        app_key: "34bf7a0ff419a2a775b9".into(),
        cluster: "us2".into(),
    }
}

pub fn interpretar_credenciais(json: &str) -> Option<CredenciaisChat> {
    let v: Value = serde_json::from_str(json).ok()?;
    let conexoes = v.get("data")?.get("connections")?.as_array()?;
    for c in conexoes {
        if c.get("provider").and_then(|p| p.as_str()) != Some("pusher") {
            continue;
        }
        let cred = c.get("credentials")?;
        let app_key = cred.get("app_key")?.as_str()?.trim().to_string();
        let cluster = cred
            .get("cluster")
            .and_then(|x| x.as_str())
            .unwrap_or("us2")
            .trim()
            .to_string();
        if !app_key.is_empty() && !cluster.is_empty() {
            return Some(CredenciaisChat { app_key, cluster });
        }
    }
    None
}

pub fn url_websocket(cred: &CredenciaisChat) -> String {
    format!(
        "wss://ws-{}.pusher.com/app/{}?protocol=7&client=js&version=8.4.0&flash=false",
        cred.cluster, cred.app_key
    )
}

pub fn quadro_assinar(chatroom_id: u64) -> String {
    serde_json::json!({
        "event": "pusher:subscribe",
        "data": { "auth": "", "channel": format!("chatrooms.{chatroom_id}.v2") }
    })
    .to_string()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MensagemChat {
    pub id: String,
    pub autor: String,
    pub texto: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AlertaChat {
    /// "inscricao" ou "raid" (eventos que o programa já sabe mostrar).
    pub evento: String,
    pub quem: String,
    pub detalhe: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EventoChat {
    Conectado,
    Assinado,
    Mensagem(MensagemChat),
    Alerta(AlertaChat),
    /// A Kick recusou a credencial: pedir credencial nova e reconectar.
    CredencialRecusada,
    Outro,
}

/// `[emote:123:nome]` vira só `nome`, pra leitura ficar limpa.
pub fn limpar_emotes(texto: &str) -> String {
    let mut saida = String::with_capacity(texto.len());
    let mut resto = texto;
    while let Some(inicio) = resto.find("[emote:") {
        saida.push_str(&resto[..inicio]);
        let depois = &resto[inicio + 7..];
        match depois.find(']') {
            Some(fim) => {
                let dentro = &depois[..fim];
                let nome = dentro.rsplit(':').next().unwrap_or(dentro);
                saida.push_str(nome);
                resto = &depois[fim + 1..];
            }
            None => {
                saida.push_str(&resto[inicio..]);
                resto = "";
            }
        }
    }
    saida.push_str(resto);
    saida.trim().to_string()
}

fn texto_de(v: &Value, campo: &str) -> String {
    v.get(campo)
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .trim()
        .to_string()
}

/// Interpreta um quadro do websocket. O campo `data` pode vir como
/// objeto ou como texto JSON (o Pusher usa os dois jeitos).
pub fn interpretar_quadro(quadro: &str) -> EventoChat {
    let Ok(v) = serde_json::from_str::<Value>(quadro) else {
        return EventoChat::Outro;
    };
    let evento = v.get("event").and_then(|e| e.as_str()).unwrap_or("");
    let dados: Value = match v.get("data") {
        Some(Value::String(s)) => serde_json::from_str(s).unwrap_or(Value::Null),
        Some(d) => d.clone(),
        None => Value::Null,
    };
    match evento {
        "pusher:connection_established" => EventoChat::Conectado,
        "pusher_internal:subscription_succeeded" => EventoChat::Assinado,
        "pusher:error" => {
            let codigo = dados.get("code").and_then(|c| c.as_u64()).unwrap_or(0);
            if (4000..4100).contains(&codigo) {
                EventoChat::CredencialRecusada
            } else {
                EventoChat::Outro
            }
        }
        "App\\Events\\ChatMessageEvent" => {
            let autor = dados
                .get("sender")
                .map(|s| texto_de(s, "username"))
                .filter(|a| !a.is_empty())
                .unwrap_or_else(|| "alguém".into());
            let texto = limpar_emotes(&texto_de(&dados, "content"));
            if texto.is_empty() {
                return EventoChat::Outro;
            }
            let id = texto_de(&dados, "id");
            EventoChat::Mensagem(MensagemChat { id, autor, texto })
        }
        "App\\Events\\SubscriptionEvent" => {
            let quem = texto_de(&dados, "username");
            if quem.is_empty() {
                return EventoChat::Outro;
            }
            let meses = dados.get("months").and_then(|m| m.as_u64()).unwrap_or(0);
            EventoChat::Alerta(AlertaChat {
                evento: "inscricao".into(),
                quem,
                detalhe: if meses > 1 {
                    format!("{meses} meses")
                } else {
                    String::new()
                },
            })
        }
        "App\\Events\\GiftedSubscriptionsEvent" => {
            let quem = dados
                .get("gifter_username")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            if quem.is_empty() {
                return EventoChat::Outro;
            }
            let qtd = dados
                .get("gifted_usernames")
                .and_then(|g| g.as_array())
                .map(|g| g.len())
                .unwrap_or(0);
            EventoChat::Alerta(AlertaChat {
                evento: "inscricao".into(),
                quem,
                detalhe: if qtd > 0 {
                    format!("presenteou {qtd}")
                } else {
                    String::new()
                },
            })
        }
        "App\\Events\\StreamHostEvent" => {
            let quem = dados
                .get("host_username")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            if quem.is_empty() {
                return EventoChat::Outro;
            }
            let pessoas = dados
                .get("number_viewers")
                .and_then(|n| n.as_u64())
                .unwrap_or(0);
            EventoChat::Alerta(AlertaChat {
                evento: "raid".into(),
                quem,
                detalhe: if pessoas > 0 {
                    format!("{pessoas} pessoas")
                } else {
                    String::new()
                },
            })
        }
        _ => EventoChat::Outro,
    }
}

/// Lembra os últimos ids vistos (teto fixo) pra reconexão não
/// repetir mensagem que já apareceu.
#[derive(Debug)]
pub struct AntiDuplicada {
    ids: VecDeque<String>,
    teto: usize,
}

impl AntiDuplicada {
    pub fn new(teto: usize) -> Self {
        Self {
            ids: VecDeque::new(),
            teto: teto.max(1),
        }
    }

    /// `true` se é nova (e já fica lembrada); id vazio sempre passa.
    pub fn eh_nova(&mut self, id: &str) -> bool {
        if id.is_empty() {
            return true;
        }
        if self.ids.iter().any(|x| x == id) {
            return false;
        }
        self.ids.push_back(id.to_string());
        while self.ids.len() > self.teto {
            self.ids.pop_front();
        }
        true
    }
}

/// Espera antes de reconectar: cresce e para em 30s (notebook fraco,
/// nada de martelar a rede).
pub fn espera_reconexao(tentativa: u32) -> u64 {
    match tentativa {
        0 => 2,
        1 => 5,
        2 => 10,
        3 => 20,
        _ => 30,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn espectadores_da_live_ou_nada() {
        assert_eq!(interpretar_espectadores(r#"{"livestream":{"viewer_count":7}}"#), Some(7));
        assert_eq!(interpretar_espectadores(r#"{"livestream":null}"#), None);
        assert_eq!(interpretar_espectadores(r#"{}"#), None);
    }

    #[test]
    fn slug_aceita_nome_link_e_popout() {
        assert_eq!(normalizar_slug("BeckerFiles").as_deref(), Some("beckerfiles"));
        assert_eq!(normalizar_slug("@becker-files").as_deref(), Some("becker-files"));
        assert_eq!(
            normalizar_slug("https://kick.com/beckerfiles").as_deref(),
            Some("beckerfiles")
        );
        assert_eq!(
            normalizar_slug("kick.com/popout/beckerfiles/chat").as_deref(),
            Some("beckerfiles")
        );
        assert_eq!(normalizar_slug("  "), None);
        assert_eq!(normalizar_slug("nome com espaço"), None);
        assert_eq!(normalizar_slug("https://kick.com/"), None);
    }

    #[test]
    fn canal_e_credenciais_do_json_da_kick() {
        let canal = interpretar_canal(
            r#"{"id":123,"slug":"beckerfiles","user":{"username":"BeckerFiles"},"chatroom":{"id":456}}"#,
        )
        .unwrap();
        assert_eq!(canal.canal_id, 123);
        assert_eq!(canal.chatroom_id, 456);
        assert_eq!(canal.nome, "BeckerFiles");

        let cred = interpretar_credenciais(
            r#"{"data":{"connections":[{"provider":"centrifugo","credentials":{}},{"provider":"pusher","credentials":{"app_key":"abc","cluster":"us2"}}]}}"#,
        )
        .unwrap();
        assert_eq!(cred.app_key, "abc");
        assert!(url_websocket(&cred).contains("ws-us2.pusher.com/app/abc"));
        assert!(quadro_assinar(456).contains("chatrooms.456.v2"));
    }

    #[test]
    fn quadro_de_mensagem_com_emote() {
        let quadro = r#"{"event":"App\\Events\\ChatMessageEvent","channel":"chatrooms.456.v2","data":"{\"id\":\"m1\",\"content\":\"boa noite [emote:99:KEKW] !\",\"sender\":{\"username\":\"ana.clara\"}}"}"#;
        match interpretar_quadro(quadro) {
            EventoChat::Mensagem(m) => {
                assert_eq!(m.id, "m1");
                assert_eq!(m.autor, "ana.clara");
                assert_eq!(m.texto, "boa noite KEKW !");
            }
            outro => panic!("esperava mensagem, veio {outro:?}"),
        }
        assert_eq!(
            interpretar_quadro(r#"{"event":"pusher:connection_established","data":"{}"}"#),
            EventoChat::Conectado
        );
        assert_eq!(
            interpretar_quadro(
                r#"{"event":"pusher:error","data":{"code":4001,"message":"app key"}}"#
            ),
            EventoChat::CredencialRecusada
        );
    }

    #[test]
    fn alertas_de_inscricao_e_raid() {
        let sub = interpretar_quadro(
            r#"{"event":"App\\Events\\SubscriptionEvent","data":{"username":"pedro","months":3}}"#,
        );
        assert!(matches!(sub, EventoChat::Alerta(a) if a.evento == "inscricao" && a.quem == "pedro"));
        let raid = interpretar_quadro(
            r#"{"event":"App\\Events\\StreamHostEvent","data":{"host_username":"luiza","number_viewers":42}}"#,
        );
        assert!(matches!(raid, EventoChat::Alerta(a) if a.evento == "raid" && a.detalhe == "42 pessoas"));
    }

    #[test]
    fn anti_duplicada_com_teto_e_backoff() {
        let mut anti = AntiDuplicada::new(3);
        assert!(anti.eh_nova("a"));
        assert!(!anti.eh_nova("a"));
        assert!(anti.eh_nova(""));
        assert!(anti.eh_nova("b") && anti.eh_nova("c") && anti.eh_nova("d"));
        assert!(anti.eh_nova("a")); // caiu do teto, pode voltar
        assert_eq!(espera_reconexao(0), 2);
        assert_eq!(espera_reconexao(2), 10);
        assert_eq!(espera_reconexao(99), 30);
    }
}
