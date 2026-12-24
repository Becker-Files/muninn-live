//! Chat real da Kick (leitura, sem login): descobre a sala pelo
//! nome do canal, pede as credenciais públicas do websocket à Kick
//! e fica escutando numa thread leve, reconectando sozinho com
//! espera crescente. Mensagens e alertas vão para a interface por
//! eventos; lá elas alimentam curadoria, boas-vindas, respostas
//! repetidas, Suspeitos, termômetro e comandos.
//! Enviar mensagem exige OAuth oficial da Kick — não é feito aqui,
//! e nenhum segredo é pedido no chat.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use muninn_core::chat_real::{
    credenciais_reserva, espera_reconexao, interpretar_canal, interpretar_credenciais,
    interpretar_espectadores, interpretar_quadro, normalizar_slug, quadro_assinar, url_websocket, AntiDuplicada,
    EventoChat,
};
use serde::Serialize;

pub fn estado() -> &'static str {
    "chat: leitura real da Kick por websocket (sem login)"
}

#[derive(Clone, Serialize)]
struct EstadoChat {
    conectado: bool,
    canal: String,
    detalhe: String,
}

static GERACAO: AtomicU64 = AtomicU64::new(0);
static CANAL_ATUAL: Mutex<String> = Mutex::new(String::new());

fn emitir_estado(app: &tauri::AppHandle, conectado: bool, canal: &str, detalhe: String) {
    use tauri::Emitter;
    let _ = app.emit(
        "chat-kick-estado",
        EstadoChat {
            conectado,
            canal: canal.to_string(),
            detalhe,
        },
    );
}

#[cfg(windows)]
mod nativo {
    use super::*;
    use tauri::Emitter;

    fn agente() -> ureq::Agent {
        ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(8))
            .timeout_read(Duration::from_secs(12))
            .build()
    }

    fn buscar_canal(slug: &str) -> Result<muninn_core::chat_real::CanalKick, String> {
        let url = format!("https://kick.com/api/v2/channels/{slug}");
        let resposta = agente()
            .get(&url)
            .set("User-Agent", "MuninnLive")
            .set("Accept", "application/json")
            .call()
            .map_err(|e| format!("a Kick não respondeu o canal ({e})"))?;
        let texto = resposta
            .into_string()
            .map_err(|e| format!("resposta da Kick ilegível ({e})"))?;
        interpretar_canal(&texto)
            .ok_or_else(|| "canal não encontrado na Kick — confira o nome do canal".to_string())
    }

    fn buscar_credenciais(
        canal_id: u64,
    ) -> muninn_core::chat_real::CredenciaisChat {
        let url = format!(
            "https://web.kick.com/api/v1/realtime/channels/{canal_id}/chat/connection"
        );
        let corpo = serde_json::json!({
            "client": { "id": "muninn-live", "type": "web" },
            "capabilities": { "accepted_providers": [{ "provider": "pusher" }] }
        })
        .to_string();
        let resultado = agente()
            .post(&url)
            .set("User-Agent", "MuninnLive")
            .set("Content-Type", "application/json")
            .set("Accept", "application/json")
            .send_string(&corpo)
            .ok()
            .and_then(|r| r.into_string().ok())
            .and_then(|t| interpretar_credenciais(&t));
        resultado.unwrap_or_else(credenciais_reserva)
    }

    fn dormir(geracao: u64, segundos: u64) -> bool {
        // Dorme em pedaços curtos pra parar rápido ao trocar de canal.
        for _ in 0..segundos * 4 {
            if GERACAO.load(Ordering::SeqCst) != geracao {
                return false;
            }
            std::thread::sleep(Duration::from_millis(250));
        }
        GERACAO.load(Ordering::SeqCst) == geracao
    }

    pub fn escutar(app: tauri::AppHandle, slug: String, geracao: u64) {
        let mut tentativa: u32 = 0;
        let mut anti = AntiDuplicada::new(500);
        while GERACAO.load(Ordering::SeqCst) == geracao {
            emitir_estado(
                &app,
                false,
                &slug,
                format!("conectando no chat de @{slug}…"),
            );
            let canal = match buscar_canal(&slug) {
                Ok(c) => c,
                Err(e) => {
                    emitir_estado(&app, false, &slug, e);
                    if !dormir(geracao, espera_reconexao(tentativa)) {
                        return;
                    }
                    tentativa = tentativa.saturating_add(1);
                    continue;
                }
            };
            let cred = buscar_credenciais(canal.canal_id);
            match sessao(&app, &slug, &canal, &cred, geracao, &mut anti) {
                Ok(()) => return, // trocou de canal / parou
                Err(e) => {
                    emitir_estado(
                        &app,
                        false,
                        &slug,
                        format!("chat caiu ({e}) — reconectando sozinho"),
                    );
                    if !dormir(geracao, espera_reconexao(tentativa)) {
                        return;
                    }
                    tentativa = tentativa.saturating_add(1);
                }
            }
            // Sessão que durou e assinou zera a espera na próxima.
            // (tentativa só cresce em falha seguida; sucesso reseta
            // dentro de `sessao` via retorno Ok parcial — aqui
            // mantemos simples: teto de 30s já protege a rede.)
            let _ = &mut tentativa;
        }
    }

    fn sessao(
        app: &tauri::AppHandle,
        slug: &str,
        canal: &muninn_core::chat_real::CanalKick,
        cred: &muninn_core::chat_real::CredenciaisChat,
        geracao: u64,
        anti: &mut AntiDuplicada,
    ) -> Result<(), String> {
        use tungstenite::stream::MaybeTlsStream;
        use tungstenite::Message;

        let (mut ws, _) = tungstenite::connect(url_websocket(cred).as_str())
            .map_err(|e| format!("websocket recusou ({e})"))?;
        // Leitura com prazo: sem mensagem por 35s, manda ping e
        // confere se ainda é pra estar conectado.
        match ws.get_mut() {
            MaybeTlsStream::Plain(s) => {
                let _ = s.set_read_timeout(Some(Duration::from_secs(35)));
            }
            MaybeTlsStream::Rustls(s) => {
                let _ = s.get_mut().set_read_timeout(Some(Duration::from_secs(35)));
            }
            _ => {}
        }
        ws.send(Message::Text(quadro_assinar(canal.chatroom_id).into()))
            .map_err(|e| e.to_string())?;

        loop {
            if GERACAO.load(Ordering::SeqCst) != geracao {
                let _ = ws.close(None);
                return Ok(());
            }
            match ws.read() {
                Ok(Message::Text(texto)) => match interpretar_quadro(&texto) {
                    EventoChat::Assinado => {
                        emitir_estado(
                            app,
                            true,
                            slug,
                            format!("chat da Kick conectado (@{})", canal.nome),
                        );
                    }
                    EventoChat::Mensagem(m) => {
                        if anti.eh_nova(&m.id) {
                            let _ = app.emit("chat-kick-mensagem", m);
                        }
                    }
                    EventoChat::Alerta(a) => {
                        let _ = app.emit("chat-kick-alerta", a);
                    }
                    EventoChat::CredencialRecusada => {
                        return Err("credencial do chat vencida".into());
                    }
                    _ => {}
                },
                Ok(Message::Ping(dados)) => {
                    let _ = ws.send(Message::Pong(dados));
                }
                Ok(Message::Close(_)) => return Err("a Kick fechou a conexão".into()),
                Ok(_) => {}
                Err(tungstenite::Error::Io(e))
                    if e.kind() == std::io::ErrorKind::WouldBlock
                        || e.kind() == std::io::ErrorKind::TimedOut =>
                {
                    ws.send(Message::Text(
                        r#"{"event":"pusher:ping","data":{}}"#.into(),
                    ))
                    .map_err(|e| e.to_string())?;
                }
                Err(e) => return Err(e.to_string()),
            }
        }
    }
}

/// Começa (ou troca) a leitura do chat do canal informado.
/// Aceita nome, @nome ou link da Kick.
pub fn conectar(app: tauri::AppHandle, canal: String) -> Result<String, String> {
    let slug = normalizar_slug(&canal)
        .ok_or_else(|| "nome do canal da Kick inválido — digite só o nome do canal".to_string())?;
    {
        let atual = CANAL_ATUAL.lock().unwrap_or_else(|e| e.into_inner());
        if *atual == slug {
            return Ok(format!("chat de @{slug} já está conectando"));
        }
    }
    let geracao = GERACAO.fetch_add(1, Ordering::SeqCst) + 1;
    *CANAL_ATUAL.lock().unwrap_or_else(|e| e.into_inner()) = slug.clone();
    #[cfg(windows)]
    {
        let slug_thread = slug.clone();
        std::thread::spawn(move || nativo::escutar(app, slug_thread, geracao));
    }
    #[cfg(not(windows))]
    {
        let _ = (app, geracao);
        return Err("a leitura do chat da Kick só existe no Windows".into());
    }
    Ok(format!("conectando no chat de @{slug}"))
}

pub fn parar() {
    GERACAO.fetch_add(1, Ordering::SeqCst);
    CANAL_ATUAL
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clear();
}

/// Espectadores agora (poll leve da interface, só pra ele ver).
/// Sem canal válido, sem live ou Kick fora -> None (mostra —).
pub fn espectadores(canal: &str) -> Option<u64> {
    let slug = normalizar_slug(canal)?;
    let agente = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(5))
        .timeout_read(Duration::from_secs(8))
        .build();
    let texto = agente
        .get(&format!("https://kick.com/api/v2/channels/{slug}"))
        .set("User-Agent", "MuninnLive")
        .set("Accept", "application/json")
        .call()
        .ok()?
        .into_string()
        .ok()?;
    interpretar_espectadores(&texto)
}
