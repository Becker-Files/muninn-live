//! Plataformas de streaming (top 10) e destinos RTMP configuráveis.
//! Multistream: transmitir para várias ao mesmo tempo (um FFmpeg por
//! destino ou relay). Chaves RTMP só no cofre do Windows.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Plataforma { Kick, Twitch, YouTube, TikTok, Instagram, Facebook, X, Trovo, Rumble, DLive }
#[derive(Debug, Clone)]
pub struct Destino { pub plataforma: Plataforma, pub nome: &'static str,
    pub servidor_rtmp: &'static str, pub tem_rtmp: bool, pub tem_chat: bool, pub ligado: bool }
pub fn todas() -> Vec<Destino> { vec![
    d(Plataforma::Kick,"Kick","rtmps://fa723fc1b171.global-contribute.live-video.net",true,true),
    d(Plataforma::Twitch,"Twitch","rtmp://live.twitch.tv/app",true,true),
    d(Plataforma::YouTube,"YouTube","rtmp://a.rtmp.youtube.com/live2",true,true),
    d(Plataforma::TikTok,"TikTok","(chave RTMP no painel, com requisitos)",true,true),
    d(Plataforma::Instagram,"Instagram","(live producer/RTMP quando liberado)",true,true),
    d(Plataforma::Facebook,"Facebook","rtmps://live-api-s.facebook.com:443/rtmp",true,true),
    d(Plataforma::X,"X (Twitter)","rtmp://va.pscp.tv:80/x",true,true),
    d(Plataforma::Trovo,"Trovo","rtmp://livepush.trovo.live/live",true,true),
    d(Plataforma::Rumble,"Rumble","rtmp://live.rumble.com/broadcast",true,true),
    d(Plataforma::DLive,"DLive","rtmp://stream.dlive.tv/live",true,true),
]}
fn d(p: Plataforma, n: &'static str, s: &'static str, r: bool, c: bool) -> Destino {
    Destino { plataforma: p, nome: n, servidor_rtmp: s, tem_rtmp: r, tem_chat: c, ligado: false } }
#[cfg(test)] mod tests { use super::*;
    #[test] fn dez() { assert_eq!(todas().len(), 10); } }
