# Atualização automática em produção

O GitHub Actions inicia **Deploy Vultr production** após o CI bem-sucedido de um push em `master`. Uma verificação agendada a cada 15 minutos oferece uma segunda oportunidade, e o workflow também aceita disparo manual. Em todos os casos, ele confirma que o último commit de `master` passou pelo CI e difere do SHA publicado antes de iniciar o deploy.

## Ativação inicial

1. No Vultr, confirme que o frontend existente responde em `127.0.0.1:8081`, que o MySQL embutido roda no container `aerosuite-mysql-local` e que há recursos para dois ambientes e o build simultâneos. O host requer `jq`, `curl`, `flock` e Docker Compose com suporte a `!override`.
2. Envie `scripts/deploy/vultr-blue-green.sh` e `scripts/deploy/blue-green-gateway.conf` ao mesmo diretório no servidor e execute `INSTALL_DIR=/opt/aerosuite bash vultr-blue-green.sh init`. O gateway inicia em `127.0.0.1:8181` encaminhando para a versão existente.
3. Confirme que `curl -fsS http://127.0.0.1:8181/api/public/deployment` retorna o SHA em produção. Direcione a origem do hostname de produção no Cloudflare Tunnel para `http://127.0.0.1:8181`. Verifique também o acesso público a `/deployment-status.json`, com estado `idle` e sem cache. Para retornar à origem anterior durante esta configuração, use `http://127.0.0.1:8081`.
4. Com o gateway ativo, envie a implementação para `master`. A implantação usa `VULTR_HOST`, `VULTR_SSH_USER`, `VULTR_SSH_PRIVATE_KEY` e `VULTR_PUBLIC_URL` do workflow existente. A automação depende de o ambiente GitHub `production` permitir execução sem aprovação manual.

## Durante o deploy

O gateway continua servindo a versão ativa durante a montagem e a validação da candidata. O script troca o tráfego com um reload do Nginx e confirma o SHA via URL pública. Se essa confirmação falhar, restaura a rota anterior. Os ambientes usam o mesmo banco e volumes de produção. Migrações precisam ser compatíveis com as duas versões durante a troca. Um rollback de tráfego não desfaz migrações do banco.

As tarefas periódicas da aplicação usam a identificação do ambiente ativo. Em uma migração inicial, o backend anterior é drenado após a troca. Não execute o deploy legado em paralelo com este fluxo.

Em produção, o rodapé do AeroSuite oferece **Ativar avisos de atualização no Windows**. No Chrome ou Edge, conceda permissão ao site e mantenha uma aba do AeroSuite aberta. A Central de Notificações do Windows recebe o progresso por etapa e a orientação para salvar o trabalho e usar **Ctrl+F5** após a conclusão. A aplicação não recarrega a aba automaticamente.
