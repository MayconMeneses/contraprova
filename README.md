# Contraprova

Verificador de pull requests. Ele executa cenários de risco na versão atual do projeto e na versão do PR, e comenta o resultado com a prova. Quem decide mesclar é sempre uma pessoa.

**Estado:** etapa 1, em construção. Verifica um risco: cobrança duplicada.

## Como funciona

1. O GitHub avisa que um PR mudou. A API confere a assinatura e grava aviso, análise e mensagem na mesma transação.
2. O processador publica a mensagem no RabbitMQ e dispara a verificação no GitHub Actions.
3. O cenário roda na versão base e na versão do PR, cada uma com o seu banco.
4. Um trabalho separado envia o resultado com um token temporário do GitHub. A API só aceita a execução que ela mesma disparou.
5. Uma regra decide, e o processador comenta no PR.

| Versão base | Versão do PR | Resultado |
|---|---|---|
| Passa | Passa | Aprovado |
| Passa | Falha na conferência do cenário | Reprovado |
| Falha ou não roda | Qualquer | Bloqueado |
| Passa | Não roda | Bloqueado |
| Sem cenário | Qualquer | Não executado |

Bloqueado e não executado não contam como aprovado.

## Declarar um cenário

O projeto analisado tem um `contraprova.yml` na raiz. O arquivo e o cenário são lidos da versão base, para o PR não enfraquecer a própria verificação.

```yaml
versao: 1
cobranca_duplicada:
  pasta: app
  preparar: ["pnpm install --frozen-lockfile", "pnpm run db:migrate"]
  cenario: contraprova/pagamento-repetido.test.ts
  destino: server/contraprova.test.ts
  esperados: ["pagamento repetido grava uma vez"]
```

## Desenvolver

Precisa de Node 24, pnpm, PostgreSQL e RabbitMQ.

```
pnpm install
pnpm check
pnpm test
DATABASE_URL=... RABBITMQ_URL=... pnpm test:integracao
```

## Prova de ponta a ponta

O fluxo `prova` sobe API, processador, PostgreSQL e RabbitMQ numa máquina descartável do GitHub, com um túnel temporário, e espera os PRs do repositório de teste. No fim, os avisos do aplicativo voltam para um endereço vazio.

## Limites conhecidos

- O código do PR roda durante a verificação e, se for malicioso, pode falsificar o próprio resultado. Serve para autores confiáveis; PR vindo de cópia de outra conta é ignorado.
- Só projetos com Vitest e MySQL.
- Se a execução no GitHub cair antes de enviar, a análise fica sem resultado. A recuperação é da etapa 2.

O código foi escrito com apoio de IA.
