# Omni Digital — dashboard de estatísticas

Estatísticas Google Analytics 4 e disponibilidade de todos os sites geridos, numa só página.
Aplicação Node.js (22.13 ou mais recente), sem dependências: `node server.js`.

- **Visão geral**: cada site com os visitantes agora, hoje e nos últimos 28 dias (com a evolução), as conversões,
  a disponibilidade e alertas (site em baixo, queda de visitas, etiqueta Google que deixou de medir).
- **Relatório por site**: visitantes agora (últimos 30 minutos, atualizado a cada minuto), indicadores com a
  comparação com o período anterior, evolução, origem das visitas, aparelhos, cidades, páginas mais vistas,
  conversões e disponibilidade das últimas 24 horas.
- **Modo apresentação**: o mesmo relatório em francês, sem os elementos internos, para mostrar a um cliente
  ou imprimir em PDF.
- **Link para o cliente** (opcional): um link só de leitura (`/r/…`) para um site, que se desativa num clique.

Sem conta de serviço Google, o dashboard funciona em **modo demonstração** (números fictícios, bem assinalados).

## 1. Ligação ao Google Analytics com a conta Google (recomendado)

O dashboard lê o GA4 com a conta Google do administrador (OAuth, só leitura). Não é preciso acrescentar ninguém no Analytics.

1. Google Cloud → projeto `omni-dashboard` → **Google Auth Platform / Écran de consentement OAuth**: tipo **Externe**, nome «Omni Dashboard», email de suporte; depois **Publier l'application** (em «Test» a autorização expira ao fim de 7 dias).
2. **Clients → Créer un client → Application Web**, com o URI de redirecionamento autorizado `https://dashboard.omnidigital.fr/api/google/callback`. Guardar o ID e o segredo do cliente.
3. Ativar a **Google Analytics Data API** e a **Google Analytics Admin API** (esta para detetar as propriedades).
4. Hostinger → variáveis de ambiente: `GOOGLE_OAUTH_CLIENT_ID` e `GOOGLE_OAUTH_CLIENT_SECRET`.
5. No dashboard: **Sites → Ligar conta Google** (escolher a conta com acesso às propriedades GA4) e depois **Detetar propriedades em falta**.

A autorização fica guardada na base de dados (`DASH_DATA_DIR`). «Desligar» revoga-a.

## 1b. Alternativa: conta de serviço Google

1. Em https://console.cloud.google.com, crie um projeto (ex.: «Omni Dashboard»).
2. **APIs e serviços → Biblioteca**: ative a **Google Analytics Data API**.
3. **IAM e administração → Contas de serviço → Criar**: nome «omni-dashboard», sem papel no projeto.
4. Na conta criada: **Chaves → Adicionar chave → JSON**. Guarde o ficheiro: é a credencial (não o envie por email
   nem o ponha no Git).
5. Em **cada propriedade GA4** (https://analytics.google.com): **Administração → Gestão de acessos à propriedade →
   + → Adicionar utilizadores**, cole o email da conta de serviço (…@….iam.gserviceaccount.com), papel **Leitor**,
   sem notificação.

## 2. Publicar na Hostinger (dashboard.omnidigital.fr)

1. hPanel → **Sites → Adicionar site → Node.js**, a partir do repositório GitHub, ramo `main`.
2. Domínio `dashboard.omnidigital.fr`, Node.js 22 ou 24, ficheiro de entrada `server.js`, sem comando de build.
3. Variáveis de ambiente:

| Variável | Valor |
|---|---|
| `DASH_ADMIN_EMAIL` | o seu email de acesso |
| `DASH_ADMIN_PASSWORD` | palavra-passe forte (12 caracteres no mínimo); só serve para criar a conta no 1.º arranque |
| `DASH_DATA_DIR` | uma pasta **fora** da aplicação, ex.: `/home/u158743973/dashboard-data` |
| `GA_SERVICE_ACCOUNT_JSON` | o conteúdo completo do ficheiro JSON da conta de serviço |
| `TZ` | `Europe/Paris` |

Para repor a palavra-passe: mude `DASH_ADMIN_PASSWORD`, acrescente `DASH_ADMIN_RESET=1`, reinicie e retire-a depois.

## 3. Sites

Os sites são geridos em **Sites** (nome, domínio, cliente, ID da propriedade GA4). No primeiro arranque são criados:

| Site | Propriedade GA4 | Estado |
|---|---|---|
| omnidigital.fr | 506482162 | pronto |
| lesbrascasses.fr | 506430888 | pronto |
| pratik-informatique.fr | 510610998 | pronto |
| sbe-boutique.com | 499600033 | pronto (outra conta Google Analytics: dar acesso também aí) |
| brokenarms.fr | — | tem a etiqueta G-W3J8Z8NB0M: falta o ID da propriedade |
| digitalreseau.fr | — | sem Google Analytics |

O ID da propriedade é um número (GA4 → Administração → Detalhes da propriedade), não o ID de medição G-….

## Notas técnicas

- Os pedidos ao Google ficam em cache: tempo real 1 minuto, hoje 10 minutos, períodos longos 3 a 12 horas
  (botão «Atualizar» para forçar). Os períodos terminam ontem (dias completos) e comparam com o período anterior.
- A disponibilidade é verificada a cada 5 minutos (HTTP < 500 = online) e guardada 30 dias.
- Nenhuma página é indexada (`X-Robots-Tag: noindex` e `robots.txt`).
