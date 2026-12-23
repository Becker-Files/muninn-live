//! Saúde do PC: leitura real e barata de CPU/memória do programa e
//! do sistema (Windows, via sysinfo), consultada a cada ~3s pela
//! interface. Sem temperatura: a leitura não é confiável em todo
//! notebook, então não fingimos. A política de degraus fica no
//! núcleo (`muninn_core::saude`) e na interface (`ui/regras.js`).

use muninn_core::saude::LeituraPc;

pub fn estado() -> &'static str {
    "saude do PC: CPU/memoria do programa e do sistema (sem temperatura)"
}

#[cfg(windows)]
pub fn ler() -> LeituraPc {
    use std::sync::{Mutex, OnceLock};
    use sysinfo::{Pid, ProcessesToUpdate, System};

    // Um System só, reaproveitado: CPU é calculada entre leituras,
    // então a primeira pode vir zerada e as seguintes valem.
    static SISTEMA: OnceLock<Mutex<System>> = OnceLock::new();
    let mutex = SISTEMA.get_or_init(|| Mutex::new(System::new()));
    let Ok(mut sistema) = mutex.lock() else {
        return LeituraPc::default();
    };
    sistema.refresh_cpu_usage();
    sistema.refresh_memory();
    let meu_pid = Pid::from_u32(std::process::id());
    sistema.refresh_processes(ProcessesToUpdate::Some(&[meu_pid]), true);
    let (cpu_programa, memoria_programa_mb) = sistema
        .process(meu_pid)
        .map(|p| (p.cpu_usage(), p.memory() as f32 / 1_048_576.0))
        .unwrap_or((0.0, 0.0));
    let total = sistema.total_memory();
    LeituraPc {
        cpu_programa,
        memoria_programa_mb,
        cpu_sistema: sistema.global_cpu_usage(),
        memoria_sistema_percentual: if total > 0 {
            sistema.used_memory() as f32 * 100.0 / total as f32
        } else {
            0.0
        },
    }
}

#[cfg(not(windows))]
pub fn ler() -> LeituraPc {
    // Fora do Windows (desenvolvimento) não há leitura: a interface
    // mostra "sem leitura" em vez de inventar número.
    LeituraPc::default()
}
