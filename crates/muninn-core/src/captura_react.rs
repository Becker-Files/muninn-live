//! Captura nativa do vídeo do React (link do YouTube/Vimeo).
//!
//! O vídeo por link toca num iframe de outra origem: o canvas da
//! composição não consegue ler os pixels dele (regra do navegador),
//! então ele não saía na live. A saída é capturar nativamente, no
//! Windows, a região da própria janela onde o iframe está desenhado
//! (FFmpeg `gdigrab`, região do desktop já composto pelo Windows —
//! inclui o WebView2) e injetar esses quadros na composição.
//! O áudio do vídeo vem do loopback do Windows (o que sai no
//! alto-falante) e entra no canal React do mixer.
//!
//! Este módulo guarda só a lógica pura (testável em qualquer
//! sistema): retângulo da captura, argumentos do FFmpeg, extração
//! de quadros JPEG do fluxo e base64 para mandar à interface.

/// Retângulo físico (pixels da tela) da região do iframe.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Retangulo {
    pub x: i32,
    pub y: i32,
    pub largura: u32,
    pub altura: u32,
}

impl Retangulo {
    /// Normaliza o pedido da interface: dimensões pares (o
    /// codificador exige), dentro de limites sãos. `None` se a
    /// região for pequena demais para ser o vídeo.
    pub fn normalizar(x: i32, y: i32, largura: u32, altura: u32) -> Option<Self> {
        let largura = largura.clamp(0, 3840) & !1;
        let altura = altura.clamp(0, 2160) & !1;
        if largura < 160 || altura < 90 {
            return None;
        }
        Some(Self {
            x,
            y,
            largura,
            altura,
        })
    }
}

/// Argumentos do FFmpeg que captura a região e devolve quadros
/// JPEG (MJPEG) pelo stdout, sem cursor do mouse. A interface
/// desenha o quadro mais recente na composição do palco — assim o
/// vídeo por link sai na live sem capturar aba manualmente e sem
/// reiniciar a transmissão ao trocar de cena.
pub fn args_ffmpeg_captura(r: &Retangulo, fps: u32) -> Vec<String> {
    let fps = fps.clamp(5, 30);
    vec![
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
        "-f".into(),
        "gdigrab".into(),
        "-framerate".into(),
        fps.to_string(),
        "-draw_mouse".into(),
        "0".into(),
        "-offset_x".into(),
        r.x.to_string(),
        "-offset_y".into(),
        r.y.to_string(),
        "-video_size".into(),
        format!("{}x{}", r.largura, r.altura),
        "-i".into(),
        "desktop".into(),
        "-an".into(),
        // Reduz na captura: região cheia (~1400px) a 15fps em JPEG
        // q5 saturava CPU (gdigrab+MJPEG+base64+decode). Na
        // composição 720p o conteúdo tem ~900px; 854 basta.
        "-vf".into(),
        "scale='min(854,iw)':-2".into(),
        "-c:v".into(),
        "mjpeg".into(),
        "-q:v".into(),
        "8".into(),
        "-f".into(),
        "image2pipe".into(),
        "pipe:1".into(),
    ]
}

/// Extrai quadros JPEG completos (FFD8 … FFD9) de um fluxo MJPEG
/// que chega em pedaços. Devolve os quadros prontos e mantém o
/// resto no buffer. Se o buffer crescer sem fechar quadro
/// (fluxo quebrado), descarta para não comer memória.
pub fn extrair_quadros_jpeg(buffer: &mut Vec<u8>) -> Vec<Vec<u8>> {
    let mut quadros = Vec::new();
    loop {
        let inicio = buffer.windows(2).position(|j| j == [0xFF, 0xD8]);
        let Some(inicio) = inicio else {
            // Sem início de quadro: guarda só o último byte (pode
            // ser metade de um marcador partido entre pedaços).
            if buffer.len() > 1 {
                let ultimo = *buffer.last().unwrap();
                buffer.clear();
                buffer.push(ultimo);
            }
            break;
        };
        if inicio > 0 {
            buffer.drain(..inicio);
        }
        let fim = buffer[2..]
            .windows(2)
            .position(|j| j == [0xFF, 0xD9])
            .map(|p| p + 2);
        let Some(fim) = fim else {
            if buffer.len() > 8 * 1024 * 1024 {
                buffer.clear();
            }
            break;
        };
        quadros.push(buffer.drain(..fim + 2).collect());
    }
    quadros
}

/// Base64 padrão (para mandar quadro/áudio à interface por evento).
pub fn codificar_base64(bytes: &[u8]) -> String {
    const TABELA: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut saida = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for trio in bytes.chunks(3) {
        let b = [
            trio[0],
            *trio.get(1).unwrap_or(&0),
            *trio.get(2).unwrap_or(&0),
        ];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | b[2] as u32;
        saida.push(TABELA[(n >> 18) as usize & 63] as char);
        saida.push(TABELA[(n >> 12) as usize & 63] as char);
        saida.push(if trio.len() > 1 {
            TABELA[(n >> 6) as usize & 63] as char
        } else {
            '='
        });
        saida.push(if trio.len() > 2 {
            TABELA[n as usize & 63] as char
        } else {
            '='
        });
    }
    saida
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn retangulo_normaliza_e_recusa_pequeno() {
        assert_eq!(
            Retangulo::normalizar(10, 20, 1001, 601),
            Some(Retangulo {
                x: 10,
                y: 20,
                largura: 1000,
                altura: 600
            })
        );
        assert_eq!(Retangulo::normalizar(0, 0, 100, 50), None);
        assert_eq!(
            Retangulo::normalizar(-1920, 0, 800, 450).map(|r| r.x),
            Some(-1920)
        );
    }

    #[test]
    fn args_captura_regiao_sem_cursor() {
        let r = Retangulo::normalizar(100, 200, 1280, 720).unwrap();
        let args = args_ffmpeg_captura(&r, 30);
        let junto = args.join(" ");
        assert!(junto.contains("-f gdigrab"));
        assert!(junto.contains("-draw_mouse 0"));
        assert!(junto.contains("-offset_x 100 -offset_y 200"));
        assert!(junto.contains("-video_size 1280x720"));
        assert!(junto.contains("-i desktop"));
        assert!(junto.ends_with("pipe:1"));
        // fps fora da faixa é limitado (notebook fraco agradece)
        assert!(args_ffmpeg_captura(&r, 240)
            .join(" ")
            .contains("-framerate 30"));
    }

    #[test]
    fn extrai_quadros_em_pedacos() {
        let q1 = [0xFF, 0xD8, 1, 2, 3, 0xFF, 0xD9];
        let q2 = [0xFF, 0xD8, 9, 0xFF, 0xD9];
        let mut buffer = Vec::new();
        buffer.extend_from_slice(&[0, 0]); // lixo antes do primeiro quadro
        buffer.extend_from_slice(&q1[..4]); // quadro partido
        assert!(extrair_quadros_jpeg(&mut buffer).is_empty());
        buffer.extend_from_slice(&q1[4..]);
        buffer.extend_from_slice(&q2);
        buffer.extend_from_slice(&[0xFF]); // marcador partido no fim
        let quadros = extrair_quadros_jpeg(&mut buffer);
        assert_eq!(quadros, vec![q1.to_vec(), q2.to_vec()]);
        assert_eq!(buffer, vec![0xFF]);
    }

    #[test]
    fn base64_confere() {
        assert_eq!(codificar_base64(b"hello"), "aGVsbG8=");
        assert_eq!(codificar_base64(b"hi"), "aGk=");
        assert_eq!(codificar_base64(b""), "");
        assert_eq!(codificar_base64(&[0xFF, 0xD8, 0xFF]), "/9j/");
    }
}
