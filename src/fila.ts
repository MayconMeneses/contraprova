import amqp from "amqplib";
import { z } from "zod";
import type { Mensagem } from "./banco/saida.ts";

const FILA = "contraprova.analises";
const mensagem = z.object({ tipo: z.enum(["analise.solicitada", "analise.decidida"]), analise_id: z.uuid() });

export type Fila = {
  publicar(mensagem: Mensagem): Promise<void>;
  consumir(tratar: (mensagem: Mensagem) => Promise<void>, aoFalhar: (erro: unknown) => void): Promise<void>;
  fechar(): Promise<void>;
};

export async function abrirFila(url: string, nome = FILA): Promise<Fila> {
  const conexao = await amqp.connect(url);
  const canal = await conexao.createConfirmChannel();
  await canal.assertQueue(nome, { durable: true });
  await canal.prefetch(1);

  return {
    async publicar(conteudo) {
      // Só volta quando o RabbitMQ confirma que guardou.
      await new Promise<void>((ok, falhou) => {
        canal.sendToQueue(nome, Buffer.from(JSON.stringify(conteudo)), { persistent: true }, erro => (erro ? falhou(erro) : ok()));
      });
    },
    async consumir(tratar, aoFalhar) {
      await canal.consume(nome, async entrega => {
        if (!entrega) return;
        try {
          await tratar(mensagem.parse(JSON.parse(entrega.content.toString("utf8"))));
          canal.ack(entrega);
        } catch (erro) {
          aoFalhar(erro);
          // Uma nova tentativa. Limite, espera e fila de erros são da etapa 2.
          canal.nack(entrega, false, !entrega.fields.redelivered);
        }
      });
    },
    async fechar() {
      await canal.close();
      await conexao.close();
    },
  };
}
