const URL_BUSCA =

  "https://connect.maxcast.com.br/admin/cliente/buscacliente";



const URL_CENTRAL =

  "https://connect.maxcast.com.br/admin/cliente";



const URL_BOLETO_HOST = "download.sejaefi.com.br";



// --------------------------------------------------

// UTILITÁRIOS

// --------------------------------------------------



function pausa(ms) {

  return new Promise(resolve => setTimeout(resolve, ms));

}



function normalizarTexto(texto) {

  return String(texto || "")

    .replace(/\s+/g, " ")

    .trim();

}



function normalizarDominio(texto) {

  return normalizarTexto(texto)

    .toLowerCase()

    .replace(/^https?:\/\//, "")

    .replace(/^www\./, "")

    .replace(/\/+$/, "");

}



function aguardarCarregamento(tabId, timeoutMs = 25000) {

  return new Promise((resolve, reject) => {

    let encerrado = false;

    let timeout;



    function finalizar(erro) {

      if (encerrado) return;



      encerrado = true;

      clearTimeout(timeout);

      chrome.tabs.onUpdated.removeListener(atualizar);



      if (erro) reject(erro);

      else resolve();

    }



    function atualizar(id, info) {

      if (id === tabId && info.status === "complete") {

        finalizar();

      }

    }



    timeout = setTimeout(

      () => finalizar(

        new Error("Tempo esgotado ao carregar a página.")

      ),

      timeoutMs

    );



    chrome.tabs.onUpdated.addListener(atualizar);



    chrome.tabs.get(tabId)

      .then(tab => {

        if (tab.status === "complete") finalizar();

      })

      .catch(finalizar);

  });

}



function aguardarProximaNavegacao(tabId, timeoutMs = 20000) {
  let viuCarregamento = false;
  let finalizado = false;
  let timeout;
  let resolver;
  let rejeitar;

  const promise = new Promise((resolve, reject) => {
    resolver = resolve;
    rejeitar = reject;
  });

  function limpar() {
    clearTimeout(timeout);
    chrome.tabs.onUpdated.removeListener(atualizar);
  }

  function finalizar(erro) {
    if (finalizado) return;
    finalizado = true;
    limpar();
    if (erro) rejeitar(erro);
    else resolver();
  }

  function atualizar(id, info) {
    if (id !== tabId) return;
    if (info.status === "loading") viuCarregamento = true;
    if (viuCarregamento && info.status === "complete") finalizar();
  }

  chrome.tabs.onUpdated.addListener(atualizar);
  timeout = setTimeout(() => {
    finalizar(new Error("O CRM não concluiu a atualização dos resultados dentro do tempo esperado."));
  }, timeoutMs);

  return {
    promise,
    iniciou: () => viuCarregamento,
    cancelar: () => finalizar(new Error("Espera de navegação cancelada."))
  };
}

async function executarNaAba(tabId, func, args = []) {

  const execucao = await chrome.scripting.executeScript({

    target: { tabId },

    func,

    args

  });



  return execucao[0]?.result;

}



// --------------------------------------------------

// BOLETO EFI: EXTRAIR CPF/CNPJ DO PAGADOR

// --------------------------------------------------



async function extrairDocumentoDoBoleto(url) {

  let abaBoleto;



  try {

    const urlValidada = new URL(url);



    if (

      urlValidada.protocol !== "https:" ||

      urlValidada.hostname !== URL_BOLETO_HOST ||

      !urlValidada.pathname.startsWith("/v1/")

    ) {

      throw new Error(

        "O link informado não parece ser um boleto válido da Efí."

      );

    }



    abaBoleto = await chrome.tabs.create({

      url: urlValidada.href,

      active: false

    });



    await aguardarCarregamento(abaBoleto.id);



    for (let tentativa = 0; tentativa < 16; tentativa++) {

      const documento = await executarNaAba(

        abaBoleto.id,

        () => {

          const normalizar = texto =>

            (texto || "").replace(/\s+/g, " ").trim();



          function extrairDocumento(texto) {

            const t = normalizar(texto);



            const encontrados = t.match(

              /\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g

            ) || [];



            for (const encontrado of encontrados) {

              const numeros = encontrado.replace(/\D/g, "");



              if ([11, 14].includes(numeros.length)) {

                return numeros;

              }

            }



            return null;

          }



          const elementos = [

            ...document.querySelectorAll(

              "button, a, [role='button']"

            )

          ];



          const expandir = elementos.find(el =>

            /expandir informa(?:ç|c)(?:õ|o)es/i.test(

              normalizar(el.innerText || el.textContent)

            )

          );



          if (expandir) expandir.click();



          const rotulos = [

            ...document.querySelectorAll("body \*")

          ].filter(el =>

            el.children.length === 0 &&

            /^PAGADOR:?$/i.test(

              normalizar(el.textContent)

            )

          );



          for (const rotulo of rotulos) {

            let atual = rotulo;



            for (

              let nivel = 0;

              nivel < 4 && atual;

              nivel++, atual = atual.parentElement

            ) {

              const documento = extrairDocumento(

                atual.innerText || atual.textContent

              );



              if (documento) return documento;

            }



            const proximo =

              rotulo.parentElement?.nextElementSibling;



            const documentoProximo = extrairDocumento(

              proximo?.innerText || proximo?.textContent

            );



            if (documentoProximo) return documentoProximo;

          }



          const blocos = [

            ...document.querySelectorAll("div, p, li, td, span")

          ];



          for (const bloco of blocos) {

            const texto = bloco.innerText || "";



            if (

              /PAGADOR/i.test(texto) &&

              texto.length < 700

            ) {

              const documento = extrairDocumento(texto);



              if (documento) return documento;

            }

          }



          return null;

        }

      );



      if (documento) return documento;



      await pausa(500);

    }



    throw new Error(

      "Não consegui localizar o CPF/CNPJ em PAGADOR. " +

      "Confira se o boleto abriu e se as informações foram expandidas."

    );



  } finally {

    if (abaBoleto?.id != null) {

      try {

        await chrome.tabs.remove(abaBoleto.id);

      } catch {}

    }

  }

}



// --------------------------------------------------

// PREENCHER E ENVIAR A PESQUISA NO CRM

// --------------------------------------------------



async function preencherFormularioBusca(tabId, tipo, valor) {

  const resultado = await executarNaAba(

    tabId,

    async (tipoBusca, valorBusca) => {

      const dispararEventos = campo => {

        campo.dispatchEvent(

          new Event("input", { bubbles: true })

        );



        campo.dispatchEvent(

          new Event("change", { bubbles: true })

        );

      };



      const esperar = ms =>

        new Promise(resolve => setTimeout(resolve, ms));



      // CPF/CNPJ

      if (tipoBusca === "documento") {

        const campo = document.querySelector(

          'input[name="buscacpfcnpj"]'

        );



        const botao = document.querySelector(

          'button[name="submit"]'

        );



        if (!campo || !botao) {

          throw new Error(

            "Campo de CPF/CNPJ ou botão Pesquisar não encontrado."

          );

        }



        campo.focus();

        campo.value = valorBusca;

        dispararEventos(campo);



        botao.click();



        return { enviado: true };

      }



      // E-MAIL

      if (tipoBusca === "email") {

        const campo = document.querySelector(

          'input[name="buscaemail"]'

        );



        if (!campo) {

          throw new Error(

            "Campo Email não encontrado no CRM."

          );

        }



        const formulario = campo.closest("form");



        const botao =

          formulario?.querySelector(

            'button[name="submit"], input[name="submit"]'

          ) ||

          campo.parentElement?.querySelector(

            'button[name="submit"]'

          );



        if (!botao) {

          throw new Error(

            "Botão Pesquisar do campo Email não encontrado."

          );

        }



        campo.focus();

        campo.value = valorBusca;

        dispararEventos(campo);



        await esperar(200);



        botao.click();



        return { enviado: true };

      }



      // DOMÍNIO: FORMULÁRIO EXPANSÍVEL SEPARADO

      if (tipoBusca === "dominio") {

        const abrirFiltro = document.querySelector(

          'a[href="#buscadominiotag"]'

        );



        if (!abrirFiltro) {

          throw new Error(

            "Filtro por Domínio não encontrado no CRM."

          );

        }



        let painel = document.querySelector(

          "#buscadominiotag"

        );



        if (!painel || !painel.classList.contains("show")) {

          abrirFiltro.click();

        }



        let campo = null;

        let botao = null;



        // Aguarda o formulário separado abrir por completo.

        for (let i = 0; i < 30; i++) {

          await esperar(200);



          painel = document.querySelector(

            "#buscadominiotag"

          );



          campo = painel?.querySelector(

            'input[name="buscadominio"]'

          );



          if (painel?.classList.contains("show") && campo) {

            const formulario = campo.closest("form");



            botao =

              formulario?.querySelector(

                'button[name="submit"], input[name="submit"], ' +

                'button[type="submit"], input[type="submit"]'

              ) ||

              painel.querySelector(

                'button[name="submit"], input[name="submit"], ' +

                'button[type="submit"], input[type="submit"]'

              );



            if (botao) break;

          }

        }



        if (!painel || !painel.classList.contains("show")) {

          throw new Error(

            "O filtro por Domínio não abriu."

          );

        }



        if (!campo) {

          throw new Error(

            "Campo de digitação do Domínio não encontrado."

          );

        }



        if (!botao) {

          throw new Error(

            "Botão Pesquisar do filtro por Domínio não encontrado."

          );

        }



        campo.focus();

        campo.value = valorBusca;

        dispararEventos(campo);



        await esperar(250);



        // Clica no botão Pesquisar do próprio formulário de domínio.

        botao.click();



        return { enviado: true };

      }



      throw new Error(

        "Tipo de pesquisa não reconhecido."

      );

    },

    [tipo, valor]

  );



  if (!resultado?.enviado) {

    throw new Error(

      "Não foi possível enviar a pesquisa ao CRM."

    );

  }



  return resultado;

}



// --------------------------------------------------

// LER A TABELA "CLIENTES LOCALIZADOS"

// --------------------------------------------------



async function lerResultados(tabId) {
  let assinaturaAnterior = null;
  let estabilidade = 0;
  let tabelaEncontrada = false;
  let linhas = [];

  // A pesquisa já terminou de recarregar a página. Só fazemos uma
  // verificação curta para garantir que a tabela esteja pronta.
  for (let tentativa = 0; tentativa < 12; tentativa++) {
    try {
      const resultado = await executarNaAba(tabId, () => {
        const tabelas = [...document.querySelectorAll("table")];
        let tabelaEscolhida = null;

        for (const tabela of tabelas) {
          if (tabela.querySelector('tbody a[href*="/cliente?id="], tbody a[href$="/cliente"]')) {
            tabelaEscolhida = tabela;
            break;
          }
        }

        if (!tabelaEscolhida) {
          tabelaEscolhida = tabelas.find(t => t.querySelector("tbody tr")) || null;
        }

        if (!tabelaEscolhida) return { tabelaEncontrada: false, linhas: [] };

        const cabecalhos = [...tabelaEscolhida.querySelectorAll("thead th, thead td")]
          .map(el => (el.innerText || el.textContent || "")
            .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
            .replace(/\s+/g, " ").trim().toLowerCase());

        const indiceDocumento = cabecalhos.findIndex(h => h.includes("cpf/cnpj"));
        const indiceDominio = cabecalhos.findIndex(h => h.includes("dominio"));
        const indiceEmail = cabecalhos.findIndex(h => h.includes("email"));

        const linhas = [...tabelaEscolhida.querySelectorAll("tbody tr")].map(linha => {
          const colunas = [...linha.querySelectorAll("td")];
          const link = linha.querySelector('a[href*="/cliente?id="], a[href$="/cliente"]');
          return {
            texto: (linha.innerText || linha.textContent || "").replace(/\s+/g, " ").trim(),
            documento: (colunas[indiceDocumento >= 0 ? indiceDocumento : 3]?.textContent || "").replace(/\D/g, ""),
            dominio: (colunas[indiceDominio]?.textContent || "").trim(),
            email: (colunas[indiceEmail]?.textContent || "").trim(),
            href: link?.href || ""
          };
        }).filter(item => item.href);

        return { tabelaEncontrada: true, linhas };
      });

      if (resultado?.tabelaEncontrada) {
        tabelaEncontrada = true;
        linhas = resultado.linhas || [];
        const assinatura = JSON.stringify(linhas);
        if (assinatura === assinaturaAnterior) estabilidade++;
        else {
          assinaturaAnterior = assinatura;
          estabilidade = 0;
        }
        if (estabilidade >= 1) break;
      }
    } catch (erro) {
      // A aba pode estar terminando de renderizar após a navegação.
    }
    await pausa(250);
  }

  if (!tabelaEncontrada) {
    throw new Error("Não foi possível localizar a tabela de resultados do CRM.");
  }

  return linhas;
}


// --------------------------------------------------

// VALIDAR LINK DO CADASTRO

// --------------------------------------------------



function validarLinkCentral(href) {

  if (!href) return null;



  try {

    const link = new URL(href);



    if (

      link.hostname !== "connect.maxcast.com.br" ||

      !link.pathname.endsWith("/cliente")

    ) {

      return null;

    }



    const id = link.searchParams.get("id");



    if (!id || !/^\d+$/.test(id)) {

      return null;

    }



    return `${URL_CENTRAL}?id=${encodeURIComponent(id)}`;



  } catch {

    return null;

  }

}



// --------------------------------------------------

// PESQUISAR CLIENTE E ABRIR A CENTRAL

// --------------------------------------------------



async function pesquisarCliente(tipo, valor) {

  let abaBusca;



  try {

    const [abaOrigem] = await chrome.tabs.query({

      active: true,

      currentWindow: true

    });



    if (!abaOrigem) {

      throw new Error(

        "Não foi possível identificar a aba atual."

      );

    }



    abaBusca = await chrome.tabs.create({

      url: URL_BUSCA,

      active: false

    });



    await aguardarCarregamento(abaBusca.id);



    // Registra a espera ANTES de clicar em Pesquisar para não perder
    // o evento de recarga da página do CRM.
    const esperaNavegacao = aguardarProximaNavegacao(abaBusca.id);
    try {
      await preencherFormularioBusca(abaBusca.id, tipo, valor);
    } catch (erroExecucao) {
      // O Chrome pode encerrar o script injetado quando a página navega.
      if (!esperaNavegacao.iniciou()) {
        esperaNavegacao.cancelar();
        throw erroExecucao;
      }
    }
    await esperaNavegacao.promise;

    const linhas = await lerResultados(abaBusca.id);



    // Mantém a validação exata de CPF/CNPJ.

    const cadastrosBrutos = tipo === "documento"

      ? linhas.filter(item =>

          item.documento === valor &&

          validarLinkCentral(item.href)

        )

      : linhas.filter(item =>

          validarLinkCentral(item.href)

        );



    // Conta cadastros por ID único, não por quantidade de linhas.

    const cadastrosUnicos = new Map();



    for (const item of cadastrosBrutos) {

      const urlCentral = validarLinkCentral(item.href);



      if (!urlCentral) continue;



      const id = new URL(urlCentral)

        .searchParams

        .get("id");



      if (id && !cadastrosUnicos.has(id)) {

        cadastrosUnicos.set(id, {

          ...item,

          href: urlCentral

        });

      }

    }



    const cadastros = [

      ...cadastrosUnicos.values()

    ];



    if (cadastros.length === 0) {

      throw new Error(

        "Nenhum cliente localizado."

      );

    }



    if (cadastros.length > 1) {

      throw new Error(

        "Erro: mais de 1 cadastro localizado."

      );

    }



    const urlFinal = validarLinkCentral(

      cadastros[0].href

    );



    if (!urlFinal) {

      throw new Error(

        "Nenhum cliente localizado."

      );

    }



    await chrome.tabs.create({

      url: urlFinal,

      index: abaOrigem.index + 1,

      active: true

    });



    return {

      ok: true,

      mensagem: "Central encontrada."

    };



  } finally {

    // Fecha a aba temporária da pesquisa.

    if (abaBusca?.id != null) {

      try {

        await chrome.tabs.remove(abaBusca.id);

      } catch {}

    }

  }

}



// --------------------------------------------------

// RECEBER SOLICITAÇÕES DO POPUP

// --------------------------------------------------



chrome.runtime.onMessage.addListener(

  (mensagem, remetente, responder) => {

    if (mensagem.acao !== "buscarCliente") return;



    (async () => {

      try {

        let tipo = mensagem.tipo;

        let valor = String(mensagem.valor || "").trim();



        // Compatibilidade com versões antigas do popup.

        if (!tipo && mensagem.cpf) {

          tipo = "documento";

          valor = String(mensagem.cpf).replace(/\D/g, "");

        }



        // Link de boleto: extrai o CPF/CNPJ do pagador.

        if (tipo === "boleto") {

          valor = await extrairDocumentoDoBoleto(valor);

          tipo = "documento";

        }



        if (!["documento", "email", "dominio"].includes(tipo)) {

          throw new Error(

            "Não consegui identificar o tipo de dado informado."

          );

        }



        if (tipo === "documento") {

          valor = valor.replace(/\D/g, "");



          if (![11, 14].includes(valor.length)) {

            throw new Error(

              "Informe um CPF ou CNPJ válido."

            );

          }

        }



        if (

          tipo === "email" &&

          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)

        ) {

          throw new Error(

            "O e-mail informado não parece válido."

          );

        }



        if (tipo === "dominio") {

          valor = normalizarDominio(valor);



          if (

            !valor ||

            !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(valor)

          ) {

            throw new Error(

              "Informe um domínio válido."

            );

          }

        }



        const resultado = await pesquisarCliente(

          tipo,

          valor

        );



        responder(resultado);



      } catch (erro) {

        responder({

          ok: false,

          mensagem:

            erro?.message ||

            "Ocorreu um erro durante a busca."

        });

      }

    })();



    return true;

  }

);
