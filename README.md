# Pesquisa CRM

Extensão para Google Chrome que agiliza a localização de cadastros no CRM a partir de diferentes identificadores.

## Funcionalidades

- Pesquisa por CPF ou CNPJ.
- Pesquisa por endereço de e-mail.
- Pesquisa por domínio.
- Leitura de CPF/CNPJ do pagador a partir de links de boleto da Efí.
- Abre a central do cadastro quando encontra exatamente um resultado.
- Exibe mensagens de andamento, sucesso e erro no popup.

## Tecnologias

- Google Chrome Extensions — Manifest V3
- JavaScript
- HTML e CSS

## Estrutura do projeto

```text
pesquisa-crm/
├── manifest.json   # Configuração e permissões da extensão
├── background.js   # Fluxo de pesquisa e comunicação com o CRM
├── popup.html      # Interface do popup
└── popup.js        # Validação da entrada e interação com a interface
```

## Instalação para desenvolvimento

1. Baixe ou clone este repositório.
2. Abra `chrome://extensions` no Google Chrome.
3. Ative o **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação**.
5. Selecione a pasta do projeto.

## Utilização

1. Abra a extensão pelo ícone na barra do Chrome.
2. Informe um CPF/CNPJ, e-mail, domínio ou link de boleto compatível.
3. Clique em **Pesquisar cliente**.
4. Quando houver exatamente um cadastro correspondente, a central do cliente será aberta em uma nova aba.

## Permissões

A extensão utiliza as permissões `tabs` e `scripting`, além de acesso aos domínios configurados em `host_permissions`, para abrir páginas, acompanhar a navegação e executar a leitura/preenchimento dos formulários necessários.

## Requisitos e observações

- Google Chrome com suporte a Manifest V3.
- Acesso autorizado ao CRM e aos serviços necessários.
- Os seletores e fluxos de pesquisa dependem da estrutura atual das páginas do CRM e do boleto. Alterações nesses sistemas podem exigir ajustes na extensão.
- O projeto não substitui as regras de acesso do CRM. Utilize-o somente com uma conta autorizada e respeitando as políticas da organização.

## Status

Projeto em desenvolvimento. A instalação da extensão pode ser feita pelo modo de desenvolvedor do Chrome; ainda é necessário validar os fluxos com uma conta autorizada no ambiente real.

