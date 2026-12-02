import { EventEmitter } from "node:events";
import type { Readable, Writable } from "node:stream";

/** Both LSP and DAP use byte-counted Content-Length framing. */
export class FramedConnection extends EventEmitter {
  private buffer = Buffer.alloc(0);
  private sequence = 0;
  private pending = new Map<
    number,
    {
      resolve: (value: any) => void;
      reject: (error: Error) => void;
      timer: NodeJS.Timeout;
    }
  >();
  private closed = false;
  constructor(
    readable: Readable,
    private writable: Writable,
    private protocol: "lsp" | "dap",
    private onRequest?: (method: string, params: any) => any,
  ) {
    super();
    readable.on("data", (chunk) => this.consume(Buffer.from(chunk)));
    readable.on("end", () => this.close());
    readable.on("error", (error) => this.close(error));
    writable.on("error", (error) => this.close(error));
  }
  private consume(chunk: Buffer) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (true) {
      const index = this.buffer.indexOf("\r\n\r\n");
      if (index < 0) {
        if (this.buffer.length > 8192)
          this.close(new Error("Invalid protocol header"));
        return;
      }
      const match = /Content-Length:\s*(\d+)/i.exec(
        this.buffer.subarray(0, index).toString(),
      );
      const length = Number(match?.[1]);
      if (!match || length > 32 * 1024 * 1024) {
        this.close(new Error("Invalid protocol length"));
        return;
      }
      if (this.buffer.length < index + 4 + length) return;
      const body = this.buffer.subarray(index + 4, index + 4 + length);
      this.buffer = this.buffer.subarray(index + 4 + length);
      try {
        this.message(JSON.parse(body.toString("utf8")));
      } catch (error) {
        this.close(error as Error);
        return;
      }
    }
  }
  private message(message: any) {
    const id = this.protocol === "dap" ? message.request_seq : message.id;
    if (
      (this.protocol === "dap"
        ? message.type === "response"
        : !message.method) &&
      this.pending.has(id)
    ) {
      const pending = this.pending.get(id)!;
      this.pending.delete(id);
      clearTimeout(pending.timer);
      if (message.error || message.success === false)
        pending.reject(
          new Error(
            message.error?.message ??
              message.message ??
              "Protocol request failed",
          ),
        );
      else
        pending.resolve(
          this.protocol === "dap" ? message.body : message.result,
        );
    } else if (message.method && message.id !== undefined) {
      Promise.resolve()
        .then(() =>
          this.onRequest
            ? this.onRequest(message.method, message.params)
            : message.method === "workspace/configuration"
              ? (message.params?.items ?? []).map(() => ({}))
              : null,
        )
        .then((result) => {
          if (!this.closed)
            this.send({
              jsonrpc: "2.0",
              id: message.id,
              result: result ?? null,
            });
        })
        .catch((error) => {
          if (!this.closed)
            this.send({
              jsonrpc: "2.0",
              id: message.id,
              error: { code: -32603, message: String(error) },
            });
        });
    } else if (message.type === "request") {
      this.send({
        type: "response",
        seq: ++this.sequence,
        request_seq: message.seq,
        command: message.command,
        success: false,
        message: "Reverse request is not supported",
      });
    } else this.emit("notification", message);
  }
  send(message: any) {
    if (this.closed) throw new Error("Protocol connection is closed");
    const body = JSON.stringify(message);
    this.writable.write(
      `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`,
    );
  }
  request(method: string, params: any = {}, timeout = 30000): Promise<any> {
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout: ${method}`));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.send(
          this.protocol === "lsp"
            ? { jsonrpc: "2.0", id, method, params }
            : { seq: id, type: "request", command: method, arguments: params },
        );
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }
  notify(method: string, params: any) {
    this.send({ jsonrpc: "2.0", method, params });
  }
  close(error = new Error("Protocol process exited")) {
    if (this.closed) return;
    this.closed = true;
    for (const value of this.pending.values()) {
      clearTimeout(value.timer);
      value.reject(error);
    }
    this.pending.clear();
    this.emit("closed", error);
  }
}
