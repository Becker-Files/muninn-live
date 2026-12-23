//! Transmissão nativa para a Kick (sem OBS): o programa compõe o
//! palco, codifica H.264 e envia por RTMPS direto do notebook.
//!
//! Limites da Kick: H.264, CBR de 1.000 a 8.000 kbps, keyframe de
//! 2s, até 1920x1080 a 60 fps, áudio estéreo a 48 kHz. A chave de
//! transmissão NUNCA fica em arquivo comum nem no repositório: ela
//! mora no cofre do Windows (Credential Manager) e só é lida na
//! hora de montar o destino. Título e categoria continuam sendo
//! definidos no painel da Kick.

/// Servidor RTMPS global da Kick (o mesmo para todos os canais;
/// o que muda é a chave). Conferido na ajuda da Kick em 2026-12.
pub const URL_RTMPS_KICK: &str = "rtmps://fa723fc1b171.global-contribute.live-video.net:443/app";

pub const BITRATE_MIN_KBPS: u32 = 1_000;
pub const BITRATE_MAX_KBPS: u32 = 8_000;
pub const KEYFRAME_SEGUNDOS: u32 = 2;
pub const LARGURA_MAX: u32 = 1920;
pub const ALTURA_MAX: u32 = 1080;
pub const FPS_MAX: u32 = 60;
pub const AUDIO_HZ: u32 = 48_000;
pub const AUDIO_KBPS: u32 = 160;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Qualidade {
    pub largura: u32,
    pub altura: u32,
    pub fps: u32,
    pub bitrate_kbps: u32,
}

impl Qualidade {
    /// Ajusta qualquer pedido para dentro dos limites da Kick.
    pub fn dentro_dos_limites(largura: u32, altura: u32, fps: u32, bitrate_kbps: u32) -> Self {
        Self {
            largura: largura.clamp(320, LARGURA_MAX) & !1,
            altura: altura.clamp(240, ALTURA_MAX) & !1,
            fps: fps.clamp(1, FPS_MAX),
            bitrate_kbps: bitrate_kbps.clamp(BITRATE_MIN_KBPS, BITRATE_MAX_KBPS),
        }
    }

    pub fn keyframe_quadros(&self) -> u32 {
        self.fps * KEYFRAME_SEGUNDOS
    }
}

impl Default for Qualidade {
    /// 720p30 a 3.500 kbps: padrão leve para notebook fraco não
    /// travar (a interface ainda codifica VP8 antes). 1080p fica
    /// como opção nos Ajustes.
    fn default() -> Self {
        Self {
            largura: 1280,
            altura: 720,
            fps: 30,
            bitrate_kbps: 3_500,
        }
    }
}

/// Destino completo (URL + chave). A chave só entra aqui, em memória,
/// na hora de abrir a conexão — nunca é salva nem logada.
pub fn destino_rtmps(chave: &str) -> String {
    format!("{URL_RTMPS_KICK}/{}", chave.trim())
}

/// Argumentos do FFmpeg: recebe a composição do palco em WebM pelo
/// stdin (canvas + microfone/mistura) e sai H.264 CBR + AAC 48 kHz
/// estéreo para a Kick. `destino` já vem com a chave embutida.
pub fn args_ffmpeg(q: &Qualidade, destino: &str) -> Vec<String> {
    args_ffmpeg_formato(q, destino, false)
}

/// `h264_pronto`: a interface já codificou H.264 (MediaRecorder
/// MP4, muitas vezes com ajuda da GPU). Aí o FFmpeg só remuxa o
/// vídeo (copy) e converte o áudio — sem a segunda codificação
/// que saturava o notebook fraco. Sem isso, cai no caminho
/// WebM/VP8 + libx264 ultrafast.
pub fn args_ffmpeg_formato(q: &Qualidade, destino: &str, h264_pronto: bool) -> Vec<String> {
    if h264_pronto {
        return vec![
            "-hide_banner".into(),
            "-loglevel".into(),
            "warning".into(),
            "-fflags".into(),
            "+genpts".into(),
            "-f".into(),
            "mp4".into(),
            "-i".into(),
            "pipe:0".into(),
            "-map".into(),
            "0:v:0".into(),
            "-map".into(),
            "0:a:0?".into(),
            "-c:v".into(),
            "copy".into(),
            "-c:a".into(),
            "aac".into(),
            "-b:a".into(),
            format!("{AUDIO_KBPS}k"),
            "-ar".into(),
            AUDIO_HZ.to_string(),
            "-ac".into(),
            "2".into(),
            "-avoid_negative_ts".into(),
            "make_zero".into(),
            "-f".into(),
            "flv".into(),
            destino.to_string(),
        ];
    }
    let g = q.keyframe_quadros().to_string();
    vec![
        "-hide_banner".into(),
        "-loglevel".into(),
        "warning".into(),
        "-f".into(),
        "webm".into(),
        "-i".into(),
        "pipe:0".into(),
        "-map".into(),
        "0:v:0".into(),
        "-map".into(),
        "0:a:0?".into(),
        "-c:v".into(),
        "libx264".into(),
        "-preset".into(),
        "ultrafast".into(),
        "-tune".into(),
        "zerolatency".into(),
        "-profile:v".into(),
        "main".into(),
        "-pix_fmt".into(),
        "yuv420p".into(),
        "-s".into(),
        format!("{}x{}", q.largura, q.altura),
        "-r".into(),
        q.fps.to_string(),
        "-b:v".into(),
        format!("{}k", q.bitrate_kbps),
        "-minrate".into(),
        format!("{}k", q.bitrate_kbps),
        "-maxrate".into(),
        format!("{}k", q.bitrate_kbps),
        "-bufsize".into(),
        format!("{}k", q.bitrate_kbps * 2),
        "-g".into(),
        g.clone(),
        "-keyint_min".into(),
        g,
        "-sc_threshold".into(),
        "0".into(),
        "-c:a".into(),
        "aac".into(),
        "-b:a".into(),
        format!("{AUDIO_KBPS}k"),
        "-ar".into(),
        AUDIO_HZ.to_string(),
        "-ac".into(),
        "2".into(),
        "-f".into(),
        "flv".into(),
        destino.to_string(),
    ]
}

/// Decodifica base64 (os pedaços da composição chegam da interface
/// assim). Sem dependência nova só para isso.
pub fn decodificar_base64(texto: &str) -> Result<Vec<u8>, String> {
    fn valor(c: u8) -> Result<u32, String> {
        match c {
            b'A'..=b'Z' => Ok((c - b'A') as u32),
            b'a'..=b'z' => Ok((c - b'a' + 26) as u32),
            b'0'..=b'9' => Ok((c - b'0' + 52) as u32),
            b'+' => Ok(62),
            b'/' => Ok(63),
            _ => Err("base64 inválido".into()),
        }
    }
    let limpo: Vec<u8> = texto.bytes().filter(|b| !b.is_ascii_whitespace()).collect();
    if limpo.len() % 4 != 0 {
        return Err("base64 inválido".into());
    }
    let mut saida = Vec::with_capacity(limpo.len() / 4 * 3);
    for grupo in limpo.chunks(4) {
        let pad = grupo.iter().filter(|&&c| c == b'=').count();
        if pad > 2 {
            return Err("base64 inválido".into());
        }
        let mut n: u32 = 0;
        for (i, &c) in grupo.iter().enumerate() {
            let v = if c == b'=' { 0 } else { valor(c)? };
            n |= v << (18 - 6 * i);
        }
        saida.push((n >> 16) as u8);
        if pad < 2 {
            saida.push((n >> 8) as u8);
        }
        if pad < 1 {
            saida.push(n as u8);
        }
    }
    Ok(saida)
}

/// Tira a chave de qualquer texto de log antes de mostrar/salvar.
pub fn esconder_chave(texto: &str, chave: &str) -> String {
    if chave.trim().is_empty() {
        texto.to_string()
    } else {
        texto.replace(chave.trim(), "***")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn qualidade_respeita_limites_da_kick() {
        let q = Qualidade::dentro_dos_limites(3840, 2160, 120, 20_000);
        assert_eq!(
            (q.largura, q.altura, q.fps, q.bitrate_kbps),
            (1920, 1080, 60, 8_000)
        );
        let q = Qualidade::dentro_dos_limites(1920, 1080, 60, 8_000);
        assert_eq!(q.keyframe_quadros(), 120); // 2s a 60fps
        assert_eq!(Qualidade::default().keyframe_quadros(), 60); // 2s a 30fps
        assert_eq!(
            (
                Qualidade::default().largura,
                Qualidade::default().bitrate_kbps
            ),
            (1280, 3_500)
        );
    }

    #[test]
    fn args_h264_pronto_so_remuxa_sem_recodificar() {
        let q = Qualidade::dentro_dos_limites(1920, 1080, 30, 6_000);
        let args = args_ffmpeg_formato(&q, &destino_rtmps("sk_teste"), true);
        let junto = args.join(" ");
        assert!(junto.contains("-f mp4"));
        assert!(junto.contains("-c:v copy"));
        assert!(!junto.contains("libx264"));
        assert!(junto.contains("-c:a aac"));
        // caminho antigo continua recodificando
        let junto2 = args_ffmpeg_formato(&q, &destino_rtmps("sk_teste"), false).join(" ");
        assert!(junto2.contains("-f webm") && junto2.contains("libx264"));
    }

    #[test]
    fn args_h264_cbr_keyframe_2s_audio_48k() {
        let q = Qualidade::dentro_dos_limites(1920, 1080, 60, 8_000);
        let args = args_ffmpeg(&q, &destino_rtmps("sk_teste"));
        let junto = args.join(" ");
        assert!(junto.contains("libx264"));
        assert!(junto.contains("-b:v 8000k -minrate 8000k -maxrate 8000k"));
        assert!(junto.contains("-g 120"));
        assert!(junto.contains("-ar 48000 -ac 2"));
        assert!(args.last().unwrap().starts_with("rtmps://"));
        assert!(args.last().unwrap().ends_with("/sk_teste"));
    }

    #[test]
    fn base64_e_esconder_chave() {
        assert_eq!(decodificar_base64("aGVsbG8=").unwrap(), b"hello");
        assert_eq!(decodificar_base64("aGk=").unwrap(), b"hi");
        assert!(decodificar_base64("!!!").is_err());
        assert_eq!(
            esconder_chave("erro em sk_123 aqui", "sk_123"),
            "erro em *** aqui"
        );
    }
}
