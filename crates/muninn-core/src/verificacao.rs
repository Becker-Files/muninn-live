//! Checagem do Início: verifica os mecanismos antes de começar.
//! Tudo certo -> live começa e vai sozinha para a cena Câmera.
//! Falha crítica -> segura a largada e mostra o problema.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EstadoItem {
    Ok,
    Aviso,
    FalhaCritica,
}

#[derive(Debug, Clone)]
pub struct ItemVerificacao {
    pub nome: &'static str,
    pub estado: EstadoItem,
    pub detalhe: String,
}

#[derive(Debug, Clone, Default)]
pub struct Entradas {
    pub camera: bool,
    pub microfone: bool,
    pub captura_tela: bool,
    pub chat_kick_conectado: bool,
    pub chave_transmissao_no_cofre: bool,
    pub config_valida: bool,
}

pub fn verificar(e: &Entradas) -> Vec<ItemVerificacao> {
    let item = |nome, ok, critico, detalhe_ok: &str, detalhe_falha: &str| ItemVerificacao {
        nome,
        estado: if ok {
            EstadoItem::Ok
        } else if critico {
            EstadoItem::FalhaCritica
        } else {
            EstadoItem::Aviso
        },
        detalhe: if ok { detalhe_ok.into() } else { detalhe_falha.into() },
    };
    vec![
        item("Câmera", e.camera, true, "webcam pronta", "câmera não liberada"),
        item("Microfone", e.microfone, true, "microfone pronto", "microfone não liberado"),
        item("Captura de tela", e.captura_tela, false, "tela/janela pronta", "sem captura (dá para ligar na cena)"),
        item("Chat da Kick", e.chat_kick_conectado, false, "chat conectado", "chat real ainda não conectado"),
        item("Transmissão Kick", e.chave_transmissao_no_cofre, false, "chave no cofre", "chave ainda não guardada no cofre"),
        item("Configurações", e.config_valida, true, "tudo válido", "configuração inválida"),
    ]
}

pub fn pode_comecar(itens: &[ItemVerificacao]) -> bool {
    itens.iter().all(|i| i.estado != EstadoItem::FalhaCritica)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn falha_critica_segura_largada() {
        let e = Entradas { camera: false, microfone: true, config_valida: true, ..Default::default() };
        assert!(!pode_comecar(&verificar(&e)));
        let e = Entradas { camera: true, microfone: true, config_valida: true, ..Default::default() };
        assert!(pode_comecar(&verificar(&e))); // avisos não seguram
    }
}
