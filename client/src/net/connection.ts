// Conexão WebSocket do jogo. Todo pacote enviado começa com um número de sequência.
import { ClientOp, Reader, VERSION, Writer } from './protocol';

export class Connection {
  private ws: WebSocket;
  private seq = 1;
  onMessage: (op: number, r: Reader) => void = () => {};
  onClose: (reason: string) => void = () => {};
  private kickReason = '';

  constructor(token: string, characterId: number) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.ws = new WebSocket(`${proto}//${location.host}/ws`);
    this.ws.binaryType = 'arraybuffer';
    this.ws.onopen = () => this.send(ClientOp.Hello, w => w.u16(VERSION).str(token).u32(characterId));
    this.ws.onmessage = ev => {
      const r = new Reader(ev.data as ArrayBuffer);
      const op = r.u8();
      if (op === 0x8f) this.kickReason = r.str();
      else this.onMessage(op, r);
    };
    this.ws.onclose = () => this.onClose(this.kickReason || 'Conexão encerrada.');
  }

  send(op: ClientOp, write?: (w: Writer) => void) {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const w = new Writer().u32(this.seq++).u8(op);
    write?.(w);
    this.ws.send(w.bytes());
  }

  close() { this.ws.close(); }
}
