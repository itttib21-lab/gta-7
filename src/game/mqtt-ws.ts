/**
 * Lightweight, zero-dependency OASIS MQTT 3.1.1 over WebSocket client
 * for Zero-Server P2P/Cloud room multiplayer in VERA NOIR: Санта-Вера.
 *
 * Works identically from file:// (VERA_NOIR_PLAY.html), GitHub Pages (https://),
 * and local dev servers (http://), behind routers/CGNAT/mobile networks.
 */

export const DEFAULT_PUBLIC_MQTT_BROKERS: readonly string[] = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://mqtt.eclipseprojects.io/mqtt',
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
  varHeader[protoName.length] = 0x04; // Protocol Level 4 = MQTT 3.1.1
  varHeader[protoName.length + 1] = 0x02; // Connect Flags: Clean Session = 1
  varHeader[protoName.length + 2] = (keepAliveSec >> 8) & 0xff;
  varHeader[protoName.length + 3] = keepAliveSec & 0xff;

  const clientIdBytes = encodeUtf8String(clientId);
  return buildPacket(0x10, [varHeader, clientIdBytes]);
}

export function buildSubscribePacket(packetId: number, topic: string): Uint8Array {
  const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicBytes = encodeUtf8String(topic);
  const qos = new Uint8Array([0x00]); // QoS 0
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
  onConnect: (brokerUrl: string) => void;
  onMessage: (topic: string, payload: string) => void;
  onStatus?: (status: string) => void;
  onDisconnect: (reason: string) => void;
}

export class MqttWsClient {
  private brokers: readonly string[];
  private brokerIdx = 0;
  private clientId: string;
  private connectTimeoutMs: number;
  private keepAliveSec: number;
  private opts: MqttWsOptions;

  private ws: WebSocket | null = null;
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
    this.connectTimeoutMs = opts.connectTimeoutMs ?? 4800;
    this.keepAliveSec = opts.keepAliveSec ?? 25;
  }

  public connect(): void {
    this.closedByUser = false;
    this.brokerIdx = 0;
    this.tryNextBroker();
  }

  public isConnected(): boolean {
    return this.connected && this.ws !== null && this.ws.readyState === WebSocket.OPEN;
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

  public publish(topic: string, payload: string): void {
    if (!this.isConnected() || !this.ws) return;
    try {
      this.ws.send(buildPublishPacket(topic, payload));
    } catch {
      // ignore transient send errors
    }
  }

  public disconnect(): void {
    this.closedByUser = true;
    this.clearTimers();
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

  private tryNextBroker(): void {
    if (this.closedByUser) return;
    this.clearTimers();
    this.rxBuf = new Uint8Array(0);

    if (this.brokerIdx >= this.brokers.length) {
      this.connected = false;
      this.opts.onDisconnect('Все публичные реле-серверы недоступны (проверь интернет)');
      return;
    }

    const url = this.brokers[this.brokerIdx];
    const attemptNum = this.brokerIdx + 1;
    this.opts.onStatus?.(`Подключение к облаку (${attemptNum}/${this.brokers.length})...`);

    let ws: WebSocket;
    try {
      ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';
    } catch {
      this.brokerIdx++;
      this.tryNextBroker();
      return;
    }

    this.ws = ws;
    let settled = false;

    const failAndFallback = () => {
      if (settled || this.closedByUser || this.ws !== ws) return;
      settled = true;
      this.clearTimers();
      try {
        ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
      this.connected = false;
      this.brokerIdx++;
      this.tryNextBroker();
    };

    this.connectTimer = setTimeout(() => {
      if (!this.connected) {
        failAndFallback();
      }
    }, this.connectTimeoutMs);

    ws.onopen = () => {
      if (this.ws !== ws || this.closedByUser) return;
      try {
        ws.send(buildConnectPacket(this.clientId, this.keepAliveSec));
      } catch {
        failAndFallback();
      }
    };

    ws.onmessage = (ev: MessageEvent) => {
      if (this.ws !== ws || this.closedByUser) return;
      const handleBytes = (chunk: Uint8Array) => {
        this.appendAndParse(chunk, url, () => {
          settled = true;
        }, failAndFallback);
      };

      if (ev.data instanceof ArrayBuffer) {
        handleBytes(new Uint8Array(ev.data));
      } else if (ArrayBuffer.isView(ev.data)) {
        handleBytes(new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength));
      } else if (typeof Blob !== 'undefined' && ev.data instanceof Blob) {
        ev.data.arrayBuffer().then((buf) => handleBytes(new Uint8Array(buf)));
      }
    };

    ws.onerror = () => {
      if (!this.connected) {
        failAndFallback();
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.clearTimers();
      this.ws = null;
      if (this.closedByUser) return;
      if (!this.connected) {
        failAndFallback();
      } else {
        this.connected = false;
        this.opts.onDisconnect('Соединение с облачным сервером прервано');
      }
    };
  }

  private appendAndParse(
    chunk: Uint8Array,
    brokerUrl: string,
    markSettled: () => void,
    onConnectReject: () => void
  ): void {
    const merged = new Uint8Array(this.rxBuf.length + chunk.length);
    merged.set(this.rxBuf, 0);
    merged.set(chunk, this.rxBuf.length);
    this.rxBuf = merged;

    while (this.rxBuf.length >= 2) {
      const header = this.rxBuf[0];
      const packetType = (header >> 4) & 0x0f;

      // Decode Variable-Length Remaining Length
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
          // Malformed header — reset buffer
          this.rxBuf = new Uint8Array(0);
          return;
        }
      }

      if (!completeHeader) return;
      const totalLen = pos + remLen;
      if (this.rxBuf.length < totalLen) return;

      const body = this.rxBuf.subarray(pos, totalLen);
      this.rxBuf = this.rxBuf.subarray(totalLen);

      if (packetType === 2) {
        // CONNACK
        const returnCode = body.length >= 2 ? body[1] : 0xff;
        if (returnCode === 0x00) {
          markSettled();
          if (this.connectTimer) {
            clearTimeout(this.connectTimer);
            this.connectTimer = null;
          }
          this.connected = true;
          for (const t of this.pendingTopics) {
            this.ws?.send(buildSubscribePacket(this.nextPacketId(), t));
          }
          this.pingTimer = setInterval(() => {
            if (this.isConnected() && this.ws) {
              try {
                this.ws.send(buildPingReqPacket());
              } catch {
                // ignore
              }
            }
          }, Math.max(10000, (this.keepAliveSec - 6) * 1000));
          this.opts.onConnect(brokerUrl);
        } else {
          onConnectReject();
          return;
        }
      } else if (packetType === 3) {
        // PUBLISH
        if (body.length < 2) continue;
        const topicLen = (body[0] << 8) | body[1];
        const qos = (header >> 1) & 0x03;
        const payloadStart = 2 + topicLen + (qos > 0 ? 2 : 0);
        if (payloadStart > body.length) continue;
        const topic = decoder.decode(body.subarray(2, 2 + topicLen));
        const payload = decoder.decode(body.subarray(payloadStart));
        this.opts.onMessage(topic, payload);
      }
      // packetType === 9 (SUBACK) & packetType === 13 (PINGRESP) acknowledged silently
    }
  }
}
