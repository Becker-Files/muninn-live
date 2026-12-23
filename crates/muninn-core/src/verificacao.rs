//! Checagem do Início: verifica somente câmera, microfone, transmissão e configurações,
//! como o usuário pediu (2026-12-23). Captura de tela, chat e configurações
//! não entram aqui e nunca amarelam nem seguram a largada.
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
    pub chave_transmissao_no_cofre: bool,
    pub motor_transmissao_pronto: bool,
    pub config_valida: bool,
}

pub fn verificar(e: &Entradas) -> Vec<ItemVerificacao> {
    let item = |nome, ok, detalhe_ok: &str, detalhe_falha: &str| ItemVerificacao {
        nome,
        estado: if ok { EstadoItem::Ok } else { EstadoItem::FalhaCritica },
        detalhe: if ok { detalhe_ok.into() } else { detalhe_falha.into() },
    };
    let transmissao_ok = e.chave_transmissao_no_cofre && e.motor_transmissao_pronto;
    let detalhe_transmissao = match (e.chave_transmissao_no_cofre, e.motor_transmissao_pronto) {
        (true, true) => "chave no cofre e motor prontos",
        (false, true) => "falta guardar a chave em Ajustes → Transmissão",
        (true, false) => "falta baixar o motor em Ajustes → Transmissão",
        (false, false) => "falta guardar a chave e baixar o motor em Ajustes → Transmissão",
    };
    vec![
        item("Câmera", e.camera, "webcam pronta", "câmera não liberada"),
        item("Microfone", e.microfone, "microfone pronto", "microfone não liberado"),
        item("Transmissão Kick", transmissao_ok, detalhe_transmissao, detalhe_transmissao),
        item("Configurações", e.config_valida, "tudo válido", "configuração inválida — confira em Ajustes"),
    ]
}

pub fn pode_comecar(itens: &[ItemVerificacao]) -> bool {
    itens.iter().all(|i| i.estado != EstadoItem::FalhaCritica)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tudo_ok() -> Entradas {
        Entradas {
            camera: true,
            microfone: true,
            chave_transmissao_no_cofre: true,
            motor_transmissao_pronto: true,
            config_valida: true,
        }
    }

    #[test]
    fn so_camera_microfone_transmissao_e_configuracoes() {
        let itens = verificar(&tudo_ok());
        let nomes: Vec<&str> = itens.iter().map(|i| i.nome).collect();
        assert_eq!(nomes, vec!["Câmera", "Microfone", "Transmissão Kick", "Configurações"]);
        assert!(itens.iter().all(|i| i.estado == EstadoItem::Ok));
        assert!(pode_comecar(&itens));
    }

    #[test]
    fn falha_critica_segura_largada() {
        for e in [
            Entradas { camera: false, ..tudo_ok() },
            Entradas { microfone: false, ..tudo_ok() },
            Entradas { chave_transmissao_no_cofre: false, ..tudo_ok() },
            Entradas { motor_transmissao_pronto: false, ..tudo_ok() },
            Entradas { config_valida: false, ..tudo_ok() },
        ] {
            assert!(!pode_comecar(&verificar(&e)));
        }
    }
}
