> **Atualizacao para varios numeros:** siga [o guia de conexoes WhatsApp](whatsapp-connections.md). Cadastre o numero existente, vincule o historico e atualize a URL de callback na Meta.

# Deploy no Coolify

Este projeto deve ser publicado no Coolify como um recurso Docker Compose.
Use o arquivo `docker-compose.coolify.yml`.

## Dominios recomendados

Use dois subdominios:

- Frontend: `https://crm.seudominio.com`
- API/Webhooks: `https://api-crm.seudominio.com`

O webhook da Meta ficara:

```txt
https://api-crm.seudominio.com/api/v1/webhooks/whatsapp/:connectionId
```

## Passo a passo

1. Envie este repositorio para o GitHub/GitLab.
2. No Coolify, abra o projeto e crie um novo recurso.
3. Escolha o repositorio Git.
4. Troque o build pack para `Docker Compose`.
5. Configure:
   - Base Directory: `/`
   - Docker Compose Location: `docker-compose.coolify.yml`
6. Abra Environment Variables em modo Developer e cole as variaveis de `.env.coolify.example`.
7. Ajuste os dominios:
   - service `web`, porta interna `3000`: `https://crm.seudominio.com`
   - service `api`, porta interna `4000`: `https://api-crm.seudominio.com`
8. Clique em Deploy.

## Variaveis de producao

```env
POSTGRES_USER=wa_crm
POSTGRES_DB=wa_crm

JWT_EXPIRES_IN=7d
ADMIN_EMAIL=admin@crm.local
ADMIN_PASSWORD=admin123
ADMIN_NAME=Administrador

FRONTEND_URL=https://crm.seudominio.com
PUBLIC_API_URL=https://api-crm.seudominio.com
NEXT_PUBLIC_API_URL=/api/v1
NEXT_PUBLIC_WS_URL=https://api-crm.seudominio.com
API_INTERNAL_URL=http://api:4000

DEFAULT_ORGANIZATION_ID=demo-org
META_GRAPH_API_VERSION=v20.0
WHATSAPP_CREDENTIALS_KEY=chave-aleatoria-de-64-caracteres-hexadecimais

META_CAPI_ENABLED=false
META_DATASET_ID=id-do-dataset-do-events-manager
META_CAPI_ACCESS_TOKEN=token-do-usuario-de-sistema
META_CAPI_ENCRYPTION_KEY=uma-chave-longa-para-criptografar-o-token
META_CAPI_GRAPH_API_VERSION=v20.0
META_TEST_EVENT_CODE=
META_CAPI_CURRENCY=BRL
META_CAPI_SEND_LEAD_EVENTS=false
META_CAPI_SEND_PURCHASE_EVENTS=true

FUNNEL_ENABLED=true
FUNNEL_ASSIGN_TO_HUMAN=true
FUNNEL_MESSAGE_1=Ola! Recebemos sua mensagem. Para agilizar, responda com uma opcao: 1 - Comercial, 2 - Suporte, 3 - Financeiro.
FUNNEL_MESSAGE_2=Perfeito. Ja estou chamando um especialista para continuar seu atendimento por aqui.
FUNNEL_HANDOFF_MESSAGE=Atendimento humano iniciado.
```

O `docker-compose.coolify.yml` usa variaveis magicas do Coolify para gerar e persistir:

- `SERVICE_PASSWORD_POSTGRES`
- `SERVICE_PASSWORD_64_JWT`

Nao crie essas duas variaveis manualmente com valor vazio.

## Primeiro acesso

Na primeira subida, o container da API roda:

```bash
pnpm prisma migrate deploy
pnpm prisma db seed
pnpm exec ts-node -r tsconfig-paths/register src/main.ts
```

Credenciais iniciais:

```txt
admin@crm.local
admin123
```

Troque essa senha assim que entrar.

## Depois desta atualizacao

Ao subir esta versao, o `migrate deploy` cria:

- tabela `products` para o catalogo selecionavel de vendas;
- vinculo opcional `product_id` em `sales`;
- campos de imagem em `quick_replies`;
- categoria de gasto `LTV`.

Depois do deploy, entre no CRM e configure:

- `Admin > Produtos`: cadastre os produtos que os atendentes vao selecionar ao marcar venda.
- `Respostas`: crie atalhos `/comando` com texto e imagem opcional.
- Painel lateral do lead: use `Marcar venda` para registrar a venda do contato/conversa atual.
- `Admin > Financeiro`: use a categoria `LTV` para custos de recompra/remarketing e acompanhe receita, custo e lucro LTV.

## Configuracao na Meta

No app da Meta, configure o webhook:

- Callback URL: `https://api-crm.seudominio.com/api/v1/webhooks/whatsapp/:connectionId`
- Verify token: o mesmo token informado em Admin > WhatsApp

Assine os eventos de mensagens e status do WhatsApp Business Account.

## Funil e handoff humano

Com `FUNNEL_ENABLED=true`, a API envia automaticamente o funil na primeira mensagem recebida de uma conversa nova.
O disparo automatico considera o historico completo do contato: se o lead ja chamou antes, mesmo em outro dia ou em uma nova conversa, o funil nao dispara novamente.
Se uma etapa estiver marcada para aguardar resposta, o funil pausa e continua na proxima mensagem recebida, independente do conteudo respondido pelo cliente.
Depois da ultima etapa, a conversa fica como `OPEN`, recebe uma mensagem interna de handoff e e atribuida ao primeiro usuario `ADMIN` ou `AGENT` da organizacao.

Tambem existe acionamento manual no painel lateral do contato pelo botao `Enviar funil`.
Para alterar o roteiro sem redeploy, acesse a aba `Admin` dentro do CRM e edite o funil ativo.
Cada etapa pode ter um atraso em segundos antes do envio, inclusive etapas com imagem, audio, video e documento.
Etapas de audio podem ser marcadas como `Nota de voz`; nesse caso a API converte o upload para `.ogg` com codec OPUS e envia com `audio.voice=true` na Cloud API.
As variaveis `FUNNEL_MESSAGE_1` ate `FUNNEL_MESSAGE_5` continuam servindo como fallback e seed inicial.

Arquivos de imagem, audio, video e PDF anexados ao funil usam o dominio publico da API.
Em producao, mantenha `PUBLIC_API_URL` apontando para `https://api-crm.seudominio.com`, porque a Meta precisa acessar essa URL para enviar midias pela Cloud API.

## Midias recebidas de clientes

Midias inbound da Cloud API nao podem ser tocadas diretamente pelo navegador, porque a URL temporaria da Meta exige `Authorization: Bearer`.
O CRM usa um proxy interno em:

```txt
https://api-crm.seudominio.com/api/v1/whatsapp/media/:mediaId
```

Esse endpoint resolve a URL temporaria na Meta, baixa com o token cadastrado na conexao da conversa e entrega imagem, audio, video ou documento para o painel.
Se audio/video/documento nao abrir, confirme que o token da conexao esta valido e que a midia ainda existe na Meta.

## Meta Ads e Conversions API

A aba `Admin > Meta Ads` permite configurar a Conversions API sem novo deploy.
Preencha:

- Dataset ID do Events Manager.
- WhatsApp Business Account ID.
- Token de usuario de sistema com acesso ao dataset.
- Test Event Code, apenas durante validacao.

Quando um lead vem de anuncio Click-to-WhatsApp, o webhook salva o `ctwa_clid` da mensagem.
Quando uma venda vinculada ao contato/conversa fica como `Paga`, a API envia um evento `Purchase` para a Meta.
Se faltar token, dataset, WABA ID ou `ctwa_clid`, o CRM registra o evento como `Ignorado` com o motivo na aba `Meta Ads`.

O token salvo pelo painel fica criptografado no banco usando `META_CAPI_ENCRYPTION_KEY`.
Se essa variavel estiver vazia, a API usa `JWT_SECRET` como fallback; em producao, prefira definir uma chave propria e manter o valor fixo.

## Observacoes importantes

- Nao exponha `postgres` nem `redis` com dominio publico.
- Nao adicione redes customizadas no compose; o Coolify cria a rede do stack.
- Os uploads ficam no volume persistente `api_uploads`.
- Se trocar `NEXT_PUBLIC_API_URL` ou `NEXT_PUBLIC_WS_URL`, faca novo deploy para reconstruir o frontend.
- Para chamadas HTTP, `NEXT_PUBLIC_API_URL=/api/v1` usa o proxy interno do Next para o servico `api`.
- Para Socket.IO, mantenha `NEXT_PUBLIC_WS_URL` apontando para o dominio publico da API.

## Troubleshooting

Se o deploy falhar em `RUN pnpm prisma generate`, o build nao recebeu uma `DATABASE_URL`.
O Dockerfile da API ja define uma URL dummy para build; confirme que a VPS esta usando a versao atual do repositorio.

O build da imagem da API nao compila TypeScript no Docker para evitar falhas opacas do BuildKit no Coolify.
A validacao de TypeScript continua sendo feita com `pnpm build` antes do deploy.

Se o log mostrar um commit antigo, faca commit/push das alteracoes locais e redeploy.
