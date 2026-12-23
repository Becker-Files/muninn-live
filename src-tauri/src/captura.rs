//! Câmera, microfone, tela e janelas (mesas do cliente de pôquer).
//! Hoje a interface usa getUserMedia/getDisplayMedia do WebView2.
//! Captura nativa Windows (janelas do CoinPoker/GGPoker, mouse sobre
//! a mesa, mesa pedindo ação) é a próxima fase — sem ler cartas.
pub fn estado() -> &'static str { "captura: WebView2 (nativa Windows pendente)" }
