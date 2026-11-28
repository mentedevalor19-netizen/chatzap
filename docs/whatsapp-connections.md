# Vários números na mesma aplicação

Cada conexão pertence à organização do administrador e contém nome, número exibido, Phone Number ID, WABA ID, versão da Graph API, token de acesso, App Secret e token de verificação. O cadastro fica em **Admin > WhatsApp**. Apenas administradores podem criar ou editar conexões.

Tokens de acesso e App Secrets são criptografados com AES-256-GCM. O token de verificação é armazenado como hash SHA-256. A API de administração nunca devolve esses segredos. Na edição, campos secretos vazios preservam os valores anteriores. O Phone Number ID não pode ser alterado: cadastre outra conexão para outro número. A desativação preserva o histórico e impede envio e recebimento nessa conexão.

## Atualização de uma instalação existente

1. Faça backup do PostgreSQL e guarde as credenciais atuais antes de atualizar.
2. Gere uma chave aleatória com `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` e configure **WHATSAPP_CREDENTIALS_KEY** no Coolify. São 64 caracteres hexadecimais. Guarde a chave junto ao backup; ela deve ser a mesma em todas as réplicas e após cada redeploy. Não substitua a chave após cadastrar credenciais sem um processo de recriptografia.
3. Faça o deploy. O Compose executa `prisma migrate deploy`; a migração `20261128120000_whatsapp_connections` cria a tabela de conexões e adiciona uma referência opcional às conversas. Não apaga mensagens nem associa o histórico automaticamente.
4. Entre em **Admin > WhatsApp** e cadastre primeiro o número que já era usado. Informe suas credenciais atuais e o App Secret do aplicativo Meta. Use uma versão da Graph API suportada pelo seu aplicativo.
5. Nesse cadastro, clique em **Vincular histórico antigo** e confirme. A ação associa todas as conversas sem conexão, somente da sua organização. Use-a apenas para o número que atendia essas conversas antes da atualização. Conversas já vinculadas nunca são transferidas por essa ação.
6. Configure na Meta a URL de callback exibida no cadastro, o mesmo token de verificação e a assinatura do campo `messages`. O endpoint antigo sem ID foi substituído por `/api/v1/webhooks/whatsapp/:connectionId`; agende essa troca junto ao deploy para reduzir interrupções.
7. Cadastre os demais números e configure suas assinaturas de webhook. Números do mesmo aplicativo Meta podem compartilhar uma URL de callback; todos precisam ter o App Secret correto no cadastro. Se desativar a conexão usada na URL, primeiro altere o callback na Meta para outra conexão ativa do mesmo aplicativo.
8. Confirme recebimento e resposta em cada número, inclusive enviando mensagens do mesmo contato para dois números diferentes. Teste também anexos, funil e status de leitura.

As antigas variáveis **WHATSAPP_ACCESS_TOKEN**, **WHATSAPP_PHONE_NUMBER_ID**, **WHATSAPP_BUSINESS_ACCOUNT_ID** e **WHATSAPP_WEBHOOK_VERIFY_TOKEN** não configuram mais o transporte WhatsApp e foram removidas do Compose Coolify. Cadastros de novos números não exigem redeploy. A chave de criptografia e as configurações de infraestrutura continuam no ambiente.

## Roteamento e histórico

- O webhook valida `X-Hub-Signature-256` sobre o corpo bruto usando o App Secret da conexão da URL. A organização e o número de destino são resolvidos pelo `metadata.phone_number_id`; números desconhecidos, inativos ou de outro App Secret são ignorados.
- Um mesmo contato pode ter conversas separadas em cada número. Contatos e etiquetas continuam compartilhados dentro da organização.
- Mensagens manuais, templates, anexos, confirmação de leitura e funis usam a conexão da conversa. Não há fallback para um número global quando a conexão estiver ausente ou inativa.
- A lista e o cabeçalho da conversa mostram nome e número da conexão. O histórico de mídia usa as credenciais da conexão associada à conversa.
- O funil ativo continua sendo configurado por organização, e o primeiro contato é contado separadamente por número.
- Meta Ads/CAPI mantém dataset e token por organização. O WABA do evento passa a ser o da conexão da conversa. Caso use WABAs diferentes, valide que o dataset/token configurados têm acesso a todos; esta alteração não cria configurações CAPI por número.

## Endpoints administrativos

Todos exigem JWT e perfil ADMIN. A organização vem do usuário autenticado.

| Método | Caminho (prefixo `/api/v1`) | Finalidade |
| --- | --- | --- |
| GET | `/whatsapp/connections` | Listar dados públicos e URLs de callback |
| POST | `/whatsapp/connections` | Cadastrar número |
| PUT | `/whatsapp/connections/:id` | Editar metadados, credenciais ou ativação |
| POST | `/whatsapp/connections/:id/bind-legacy` | Associar conversas antigas ainda sem conexão |

## Validação

Teste de regressão com fronteiras Nest/Prisma simuladas e serviços reais, sem dependências externas (Node 24+):

```sh
node --test apps/api/test/whatsapp-connections.test.cjs
```

Antes de publicar, em um ambiente com dependências e PostgreSQL disponíveis:

```sh
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm --filter @wa-crm/api exec prisma validate
pnpm build
pnpm lint
```

Teste a migração em uma cópia do banco e o fluxo real na Meta. Os testes isolados não substituem a compilação TypeScript nem a integração com PostgreSQL/Meta.

Referência: [validação de webhooks da Meta](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/).
