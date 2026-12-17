const campo = document.getElementById("identificador");
const botao = document.getElementById("buscar");
const status = document.getElementById("status");
const carregando = document.getElementById("carregando");

function definirCarregamento(ativo) {
  carregando.style.display = ativo ? "flex" : "none";
  botao.disabled = ativo;
  campo.disabled = ativo;
  botao.textContent = ativo ? "Pesquisando..." : "Pesquisar cliente";
}

function mostrarMensagem(texto, tipo = "erro") {
  status.textContent = texto || "";
  status.className = tipo;
}

function identificarEntrada(valorOriginal) {
  const valor = valorOriginal.trim();
  const documento = valor.replace(/\D/g, "");

  if (/^https:\/\/download\.sejaefi\.com\.br\/v1\//i.test(valor)) {
    return { tipo: "boleto", valor };
  }

  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)) {
    return { tipo: "email", valor: valor.toLowerCase() };
  }

  if (/^[\d.\-/\s]+$/.test(valor) && [11, 14].includes(documento.length)) {
    return { tipo: "documento", valor: documento };
  }

  // Aceita domínio puro ou URL de site, mas não outros links genéricos.
  const semProtocolo = valor.replace(/^https?:\/\//i, "").split(/[/?#]/)[0];
  const dominio = semProtocolo.replace(/^www\./i, "");
  if (
    !/\s/.test(valor) &&
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(dominio) &&
    !/^[\d.]+$/.test(dominio)
  ) {
    return { tipo: "dominio", valor: dominio.toLowerCase() };
  }

  return null;
}

function iniciarBusca() {
  const entrada = campo.value.trim();
  if (!entrada) {
    mostrarMensagem("Digite um CPF/CNPJ, e-mail, domínio ou link de boleto.");
    return;
  }

  const identificacao = identificarEntrada(entrada);
  if (!identificacao) {
    mostrarMensagem("Não consegui identificar o formato. Confira o valor digitado.");
    return;
  }

  mostrarMensagem("");
  definirCarregamento(true);

  chrome.runtime.sendMessage(
    { acao: "buscarCliente", ...identificacao },
    (resposta) => {
      definirCarregamento(false);

      if (chrome.runtime.lastError) {
        mostrarMensagem("Erro ao executar a busca. Tente novamente.");
        return;
      }
      if (!resposta) {
        mostrarMensagem("Não foi possível obter uma resposta.");
        return;
      }
      mostrarMensagem(
        resposta.ok ? resposta.mensagem : (resposta.mensagem || "Cliente não localizado"),
        resposta.ok ? "sucesso" : "erro"
      );
    }
  );
}

botao.addEventListener("click", iniciarBusca);
campo.addEventListener("keydown", (evento) => {
  if (evento.key === "Enter" && !botao.disabled) iniciarBusca();
});