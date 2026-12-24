import net from 'node:net';
import crypto from 'node:crypto';

/**
 * Lightweight zero-dependency Discord Rich Presence IPC client over Windows named pipe.
 */
export class DiscordRpcClient {
  private socket: net.Socket | null = null;
  private connectedClientId = '';

  private encodeFrame(opcode: number, payload: unknown): Buffer {
    const json = Buffer.from(JSON.stringify(payload), 'utf8');
    const header = Buffer.alloc(8);
    header.writeInt32LE(opcode, 0);
    header.writeInt32LE(json.length, 4);
    return Buffer.concat([header, json]);
  }

  async updateActivity(
    clientId: string,
    details: string,
    stateText: string
  ): Promise<void> {
    if (process.platform !== 'win32' || !clientId.trim()) return;

    try {
      if (!this.socket || this.connectedClientId !== clientId) {
        await this.connect(clientId);
      }
      if (!this.socket) return;

      const payload = {
        cmd: 'SET_ACTIVITY',
        args: {
          pid: process.pid,
          activity: {
            details: details.slice(0, 128),
            state: stateText.slice(0, 128),
            timestamps: { start: Math.floor(Date.now() / 1000) },
          },
        },
        nonce: crypto.randomUUID(),
      };
      this.socket.write(this.encodeFrame(1, payload));
    } catch {
      this.disconnect();
    }
  }

  private connect(clientId: string): Promise<void> {
    this.disconnect();
    return new Promise((resolve, reject) => {
      const sock = net.createConnection('\\\\.\\pipe\\discord-ipc-0');
      const timeout = setTimeout(() => {
        sock.destroy();
        reject(new Error('Discord IPC timeout'));
      }, 1500);

      sock.once('connect', () => {
        clearTimeout(timeout);
        this.socket = sock;
        // Discord closed: forget the pipe, so the next update connects again
        sock.once('close', () => {
          if (this.socket === sock) this.disconnect();
        });
        this.connectedClientId = clientId;
        sock.write(this.encodeFrame(0, { v: 1, client_id: clientId }));
        resolve();
      });

      sock.on('error', (err) => {
        clearTimeout(timeout);
        sock.destroy();
        reject(err);
      });
    });
  }

  disconnect(): void {
    if (this.socket) {
      try {
        this.socket.destroy();
      } catch {
        // ignore
      }
      this.socket = null;
      this.connectedClientId = '';
    }
  }
}
