/**
 * Lightweight, zero-dependency OASIS MQTT 3.1.1 over WebSocket client
 * with PARALLEL fastest-broker racing & TCP backpressure protection.
 *
 * Used for Zero-Server room discovery + WebRTC P2P signaling (+ compact fallback).
 */

export const DEFAULT_PUBLIC_MQTT_BROKERS: readonly string[] = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://mqtt.eclipseprojects.io/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeRemainingLength(len: number): number[] {
  const out: number[] = [];
  let x = len;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encodedByte |= 0x80;
    out.push(encodedByte);
  } while (x > 0);
  return out;
}

function encodeUtf8String(str: string): Uint8Array {
  const bytes = encoder.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function buildPacket(headerByte: number, bodyChunks: Uint8Array[]): Uint8Array {
  let bodyLen = 0;
  for (const c of bodyChunks) bodyLen += c.length;
  const remLen = encodeRemainingLength(bodyLen);
  const packet = new Uint8Array(1 + remLen.length + bodyLen);
  packet[0] = headerByte;
  for (let i = 0; i < remLen.length; i++) packet[1 + i] = remLen[i];
  let offset = 1 + remLen.length;
  for (const c of bodyChunks) {
    packet.set(c, offset);
    offset += c.length;
  }
  return packet;
}

export function buildConnectPacket(clientId: string, keepAliveSec = 25): Uint8Array {
  const protoName = encodeUtf8String('MQTT');
  const varHeader = new Uint8Array(protoName.length + 4);
  varHeader.set(protoName, 0);
  varHeader[protoName.length] = 0x04; // MQTT 3.1.1
  varHeader[protoName.length + 1] = 0x02; // Clean Session
  varHeader[protoName.length + 2] = (keepAliveSec >> 8) & 0xff;
  varHeader[protoName.length + 3] = keepAliveSec & 0xff;

  const clientIdBytes = encodeUtf8String(clientId);
  return buildPacket(0x10, [varHeader, clientIdBytes]);
}

export function buildSubscribePacket(packetId: number, topic: string): Uint8Array {
  const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicBytes = encodeUtf8String(topic);
  const qos = new Uint8Array([0x00]);
  return buildPacket(0x82, [pid, topicBytes, qos]);
}

export function buildPublishPacket(topic: string, payloadText: string): Uint8Array {
  const topicBytes = encodeUtf8String(topic);
  const payloadBytes = encoder.encode(payloadText);
  return buildPacket(0x30, [topicBytes, payloadBytes]);
}

export function buildPingReqPacket(): Uint8Array {
  return new Uint8Array([0xc0, 0x00]);
}

export function buildDisconnectPacket(): Uint8Array {
  return new Uint8Array([0xe0, 0x00]);
}

export interface MqttWsOptions {
  brokers?: readonly string[];
  clientId?: string;
  connectTimeoutMs?: number;
  keepAliveSec?: number;
  onConnect: (brokerUrl: string, connectMs: number) => void;
  onMessage: (topic: string, payload: string) => void;
  onStatus?: (status: string) => void;
  onDisconnect: (reason: string) => void;
}

export class MqttWsClient {
  private brokers: readonly string[];
  private clientId: string;
  private connectTimeoutMs: number;
  private keepAliveSec: number;
  private opts: MqttWsOptions;

  private ws: WebSocket | null = null;
  private raceSockets: WebSocket[] = [];
  private connected = false;
  private closedByUser = false;
  private packetIdCounter = 1;
  private pendingTopics: string[] = [];
  private rxBuf = new Uint8Array(0);
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(opts: MqttWsOptions) {
    this.opts = opts;
    this.brokers = opts.brokers && opts.brokers.length > 0 ? opts.brokers : DEFAULT_PUBLIC_MQTT_BROKERS;
    this.clientId =
      opts.clientId ||
      `vn_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    this.connectTimeoutMs = opts.connectTimeoutMs ?? 4500;
    this.keepAliveSec = opts.keepAliveSec ?? 20;
  }

  /** Races all brokers in parallel — lowest-latency CONNACK wins immediately! */
  public connect(): void {
    this.closedByUser = false;
    this.clearTimers();
    this.closeRaceSockets();
    this.rxBuf = new Uint8Array(0);
    this.opts.onStatus?.('Поиск самого быстрого сервера...');

    const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let failedCount = 0;
    const total = this.brokers.length;
    let winnerChosen = false;

    const markFailure = () => {
      failedCount++;
      if (!winnerChosen && !this.closedByUser && failedCount >= total) {
        this.clearTimers();
        this.opts.onDisconnect('Облачные серверы недоступны (проверь интернет)');
      }
    };

    this.connectTimer = setTimeout(() => {
      if (!winnerChosen && !this.closedByUser) {
        this.closeRaceSockets();
        this.opts.onDisconnect('Таймаут подключения к облаку');
      }
    }, this.connectTimeoutMs);

    for (let i = 0; i < this.brokers.length; i++) {
      const url = this.brokers[i];
      let ws: WebSocket;
      try {
        ws = new WebSocket(url, 'mqtt');
        ws.binaryType = 'arraybuffer';
      } catch {
        markFailure();
        continue;
      }

      this.raceSockets.push(ws);
      let candidateFailed = false;
      let candidateRx = new Uint8Array(0);

      const failCandidate = () => {
        if (candidateFailed || winnerChosen || this.closedByUser) return;
        candidateFailed = true;
        try {
          ws.close();
        } catch {
          // ignore
        }
        markFailure();
      };

      ws.onopen = () => {
        if (winnerChosen || this.closedByUser) {
          try {
            ws.close();
          } catch {
            // ignore
          }
          return;
        }
        try {
          // Unique per-candidate clientId prevents race collision on same broker
          ws.send(buildConnectPacket(`${this.clientId}_${i}`, this.keepAliveSec));
        } catch {
          failCandidate();
        }
      };

      ws.onmessage = (ev: MessageEvent) => {
        if (this.closedByUser) return;
        const onBytes = (chunk: Uint8Array) => {
          if (winnerChosen) {
            if (this.ws === ws) {
              this.appendAndParse(chunk);
            }
            return;
          }

          // Check CONNACK for this race candidate
          const merged = new Uint8Array(candidateRx.length + chunk.length);
          merged.set(candidateRx, 0);
          merged.set(chunk, candidateRx.length);
          candidateRx = merged;

          if (candidateRx.length >= 4 && ((candidateRx[0] >> 4) & 0x0f) === 2) {
            const returnCode = candidateRx[3];
            if (returnCode === 0x00) {
              // WE HAVE A FASTEST WINNER!
              winnerChosen = true;
              this.ws = ws;
              this.connected = true;
              this.clearTimers();

              // Close all slower race candidates immediately
              for (const other of this.raceSockets) {
                if (other !== ws) {
                  try {
                    other.close();
                  } catch {
                    // ignore
                  }
                }
              }
              this.raceSockets = [];

              // Subscribe all pending topics
              for (const t of this.pendingTopics) {
                ws.send(buildSubscribePacket(this.nextPacketId(), t));
              }

              // Keepalive pings
              this.pingTimer = setInterval(() => {
                if (this.isConnected() && this.ws) {
                  try {
                    this.ws.send(buildPingReqPacket());
                  } catch {
                    // ignore
                  }
                }
              }, Math.max(10000, (this.keepAliveSec - 6) * 1000));

              const elapsedMs = Math.max(
                1,
                Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime)
              );
              this.opts.onConnect(url, elapsedMs);

              // Process any trailing bytes that arrived right after CONNACK
              if (candidateRx.length > 4) {
                this.appendAndParse(candidateRx.subarray(4));
              }
            } else {
              failCandidate();
            }
          }
        };

        if (ev.data instanceof ArrayBuffer) {
          onBytes(new Uint8Array(ev.data));
        } else if (ArrayBuffer.isView(ev.data)) {
          onBytes(new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength));
        } else if (typeof Blob !== 'undefined' && ev.data instanceof Blob) {
          ev.data.arrayBuffer().then((buf) => onBytes(new Uint8Array(buf)));
        }
      };

      ws.onerror = () => {
        if (!winnerChosen) failCandidate();
      };

      ws.onclose = () => {
        if (!winnerChosen) {
          failCandidate();
        } else if (this.ws === ws && !this.closedByUser) {
          this.clearTimers();
          this.ws = null;
          this.connected = false;
          this.opts.onDisconnect('Соединение с облаком прервано');
        }
      };
    }
  }

  public isConnected(): boolean {
    return this.connected && this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  /** Prevents TCP send-queue bufferbloat from causing multi-second ping spikes */
  public getBufferedAmount(): number {
    return this.ws ? this.ws.bufferedAmount || 0 : 0;
  }

  public subscribe(topic: string): void {
    if (!this.pendingTopics.includes(topic)) {
      this.pendingTopics.push(topic);
    }
    if (this.isConnected() && this.ws) {
      const pid = this.nextPacketId();
      this.ws.send(buildSubscribePacket(pid, topic));
    }
  }

  public publish(topic: string, payload: string, allowDropOnCongestion = false): boolean {
    if (!this.isConnected() || !this.ws) return false;
    if (allowDropOnCongestion && (this.ws.bufferedAmount || 0) > 2048) {
      return false;
    }
    try {
      this.ws.send(buildPublishPacket(topic, payload));
      return true;
    } catch {
      return false;
    }
  }

  public disconnect(): void {
    this.closedByUser = true;
    this.clearTimers();
    this.closeRaceSockets();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(buildDisconnectPacket());
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connected = false;
    this.rxBuf = new Uint8Array(0);
  }

  private closeRaceSockets(): void {
    for (const s of this.raceSockets) {
      try {
        s.close();
      } catch {
        // ignore
      }
    }
    this.raceSockets = [];
  }

  private nextPacketId(): number {
    this.packetIdCounter = (this.packetIdCounter % 65535) + 1;
    return this.packetIdCounter;
  }

  private clearTimers(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private appendAndParse(chunk: Uint8Array): void {
    const merged = new Uint8Array(this.rxBuf.length + chunk.length);
    merged.set(this.rxBuf, 0);
    merged.set(chunk, this.rxBuf.length);
    this.rxBuf = merged;

    while (this.rxBuf.length >= 2) {
      const header = this.rxBuf[0];
      const packetType = (header >> 4) & 0x0f;

      let multiplier = 1;
      let remLen = 0;
      let pos = 1;
      let completeHeader = false;
      while (pos < this.rxBuf.length) {
        const encodedByte = this.rxBuf[pos];
        remLen += (encodedByte & 0x7f) * multiplier;
        pos++;
        if ((encodedByte & 0x80) === 0) {
          completeHeader = true;
          break;
        }
        multiplier *= 128;
        if (pos > 4) {
          this.rxBuf = new Uint8Array(0);
          return;
        }
      }

      if (!completeHeader) return;
      const totalLen = pos + remLen;
      if (this.rxBuf.length < totalLen) return;

      const body = this.rxBuf.subarray(pos, totalLen);
      this.rxBuf = this.rxBuf.subarray(totalLen);

      if (packetType === 3) {
        if (body.length < 2) continue;
        const topicLen = (body[0] << 8) | body[1];
        const qos = (header >> 1) & 0x03;
        const payloadStart = 2 + topicLen + (qos > 0 ? 2 : 0);
        if (payloadStart > body.length) continue;
        const topic = decoder.decode(body.subarray(2, 2 + topicLen));
        const payload = decoder.decode(body.subarray(payloadStart));
        this.opts.onMessage(topic, payload);
      }
    }
  }
}
