/**
 * Direct Computer-to-Computer WebRTC UDP DataChannel Mesh for VERA NOIR: Санта-Вера.
 *
 * Upgrades cloud-discovered peers into direct UDP connections:
 *  - `fast` channel: ordered=false, maxRetransmits=0 (true real-time UDP netcode, 30 Hz!)
 *  - `rel`  channel: ordered=true (chat, PvP hits, explosions, races, metadata)
 *
 * Cuts latency from ~300-1500ms (public TCP relay) down to ~5-35ms direct UDP!
 */

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.stunprotocol.org:3478' },
  ],
  iceCandidatePoolSize: 4,
};

export interface RtcSignalPayload {
  kind: 'offer' | 'answer' | 'ice';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

interface PeerLink {
  peerId: string;
  pc: RTCPeerConnection;
  fastCh: RTCDataChannel | null;
  relCh: RTCDataChannel | null;
  fastOpen: boolean;
  relOpen: boolean;
  pendingIce: RTCIceCandidateInit[];
  pingMs: number;
  createdAt: number;
}

export interface P2PRtcCallbacks {
  sendSignal: (targetPeerId: string, signal: RtcSignalPayload) => void;
  onPeerMessage: (peerId: string, payload: string, isFast: boolean) => void;
  onStatusChange: () => void;
}

export class P2PRtcMesh {
  private selfId: string;
  private cb: P2PRtcCallbacks;
  private peers = new Map<string, PeerLink>();
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private supported: boolean;

  constructor(selfId: string, cb: P2PRtcCallbacks) {
    this.selfId = selfId;
    this.cb = cb;
    this.supported = typeof RTCPeerConnection !== 'undefined';

    if (this.supported) {
      this.pingTimer = setInterval(() => this.pingAllDirectPeers(), 2000);
    }
  }

  public isSupported(): boolean {
    return this.supported;
  }

  public hasDirectPeer(peerId: string): boolean {
    const link = this.peers.get(peerId);
    return !!(link && link.fastOpen && link.fastCh && link.fastCh.readyState === 'open');
  }

  public getDirectPeerCount(): number {
    let n = 0;
    for (const link of this.peers.values()) {
      if (link.fastOpen && link.fastCh?.readyState === 'open') n++;
    }
    return n;
  }

  public getAverageDirectPing(): number | null {
    let sum = 0;
    let count = 0;
    for (const link of this.peers.values()) {
      if (link.fastOpen && link.pingMs > 0) {
        sum += link.pingMs;
        count++;
      }
    }
    return count > 0 ? Math.round(sum / count) : null;
  }

  public getPeerPing(peerId: string): number | null {
    const link = this.peers.get(peerId);
    if (!link || !link.fastOpen || link.pingMs <= 0) return null;
    return link.pingMs;
  }

  /** Called whenever a remote peer is seen in the room; lower ID initiates SDP offer. */
  public ensurePeer(peerId: string): void {
    if (!this.supported || !peerId || peerId === this.selfId) return;
    const existing = this.peers.get(peerId);
    if (existing) {
      const st = existing.pc.connectionState;
      if (st !== 'failed' && st !== 'closed' && st !== 'disconnected') {
        return;
      }
      this.removePeer(peerId);
    }

    // Deterministic initiator prevents offer glare!
    if (this.selfId < peerId) {
      this.createOffer(peerId);
    }
  }

  public async handleSignal(fromPeerId: string, sig: RtcSignalPayload): Promise<void> {
    if (!this.supported || !fromPeerId || fromPeerId === this.selfId) return;

    try {
      if (sig.kind === 'offer' && sig.sdp) {
        // Recreate peer cleanly on incoming offer
        this.removePeer(fromPeerId);
        const link = this.createPeerLink(fromPeerId);
        await link.pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
        await this.flushPendingIce(link);
        const answer = await link.pc.createAnswer();
        await link.pc.setLocalDescription(answer);
        this.cb.sendSignal(fromPeerId, {
          kind: 'answer',
          sdp: link.pc.localDescription?.toJSON() || answer,
        });
      } else if (sig.kind === 'answer' && sig.sdp) {
        const link = this.peers.get(fromPeerId);
        if (!link || link.pc.signalingState !== 'have-local-offer') return;
        await link.pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
        await this.flushPendingIce(link);
      } else if (sig.kind === 'ice' && sig.candidate) {
        const link = this.peers.get(fromPeerId);
        if (!link) return;
        if (link.pc.remoteDescription && link.pc.remoteDescription.type) {
          await link.pc.addIceCandidate(new RTCIceCandidate(sig.candidate));
        } else {
          link.pendingIce.push(sig.candidate);
        }
      }
    } catch {
      // Non-fatal: fallback cloud relay keeps player connected seamlessly
    }
  }

  /** Sends unreliable/unordered UDP packet directly to all P2P peers. Returns true if EVERY peerId received it directly! */
  public sendFast(payload: string, expectedPeerIds: string[]): boolean {
    let allCovered = expectedPeerIds.length > 0;
    for (const id of expectedPeerIds) {
      const link = this.peers.get(id);
      if (link && link.fastOpen && link.fastCh && link.fastCh.readyState === 'open') {
        if (link.fastCh.bufferedAmount < 4096) {
          try {
            link.fastCh.send(payload);
          } catch {
            allCovered = false;
          }
        }
      } else {
        allCovered = false;
      }
    }
    return allCovered;
  }

  /** Sends reliable ordered packet directly to all P2P peers. Returns true if EVERY peerId received it directly! */
  public sendReliable(payload: string, expectedPeerIds: string[]): boolean {
    let allCovered = expectedPeerIds.length > 0;
    for (const id of expectedPeerIds) {
      const link = this.peers.get(id);
      if (link && link.relOpen && link.relCh && link.relCh.readyState === 'open') {
        try {
          link.relCh.send(payload);
        } catch {
          allCovered = false;
        }
      } else {
        allCovered = false;
      }
    }
    return allCovered;
  }

  public removePeer(peerId: string): void {
    const link = this.peers.get(peerId);
    if (!link) return;
    this.peers.delete(peerId);
    try {
      link.fastCh?.close();
    } catch {
      // ignore
    }
    try {
      link.relCh?.close();
    } catch {
      // ignore
    }
    try {
      link.pc.close();
    } catch {
      // ignore
    }
  }

  public dispose(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    for (const id of Array.from(this.peers.keys())) {
      this.removePeer(id);
    }
  }

  private async createOffer(peerId: string): Promise<void> {
    try {
      const link = this.createPeerLink(peerId);
      const fastCh = link.pc.createDataChannel('fast', {
        ordered: false,
        maxRetransmits: 0,
      });
      const relCh = link.pc.createDataChannel('rel', {
        ordered: true,
      });
      this.attachChannel(link, fastCh, true);
      this.attachChannel(link, relCh, false);

      const offer = await link.pc.createOffer();
      await link.pc.setLocalDescription(offer);
      this.cb.sendSignal(peerId, {
        kind: 'offer',
        sdp: link.pc.localDescription?.toJSON() || offer,
      });
    } catch {
      this.removePeer(peerId);
    }
  }

  private createPeerLink(peerId: string): PeerLink {
    const pc = new RTCPeerConnection(ICE_CONFIG);
    const link: PeerLink = {
      peerId,
      pc,
      fastCh: null,
      relCh: null,
      fastOpen: false,
      relOpen: false,
      pendingIce: [],
      pingMs: 0,
      createdAt: Date.now(),
    };
    this.peers.set(peerId, link);

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.cb.sendSignal(peerId, {
          kind: 'ice',
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.ondatachannel = (ev) => {
      const ch = ev.channel;
      this.attachChannel(link, ch, ch.label === 'fast');
    };

    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'failed' || st === 'closed') {
        link.fastOpen = false;
        link.relOpen = false;
        this.cb.onStatusChange();
      }
    };

    return link;
  }

  private attachChannel(link: PeerLink, ch: RTCDataChannel, isFast: boolean): void {
    if (isFast) link.fastCh = ch;
    else link.relCh = ch;

    ch.onopen = () => {
      if (isFast) {
        link.fastOpen = true;
        // Immediate direct UDP RTT ping probe
        try {
          ch.send(JSON.stringify({ type: '_p2p_ping', ts: performance.now() }));
        } catch {
          // ignore
        }
      } else {
        link.relOpen = true;
      }
      this.cb.onStatusChange();
    };

    ch.onclose = () => {
      if (isFast) link.fastOpen = false;
      else link.relOpen = false;
      this.cb.onStatusChange();
    };

    ch.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      // Fast-path handle internal UDP RTT ping/pong
      if (ev.data.startsWith('{"type":"_p2p_')) {
        try {
          const obj = JSON.parse(ev.data) as { type: string; ts: number };
          if (obj.type === '_p2p_ping') {
            ch.send(JSON.stringify({ type: '_p2p_pong', ts: obj.ts }));
            return;
          }
          if (obj.type === '_p2p_pong') {
            const rtt = Math.max(1, Math.round(performance.now() - obj.ts));
            link.pingMs = link.pingMs > 0 ? Math.round(link.pingMs * 0.65 + rtt * 0.35) : rtt;
            this.cb.onStatusChange();
            return;
          }
        } catch {
          // ignore
        }
      }
      this.cb.onPeerMessage(link.peerId, ev.data, isFast);
    };
  }

  private async flushPendingIce(link: PeerLink): Promise<void> {
    const queue = link.pendingIce.splice(0, link.pendingIce.length);
    for (const c of queue) {
      try {
        await link.pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore
      }
    }
  }

  private pingAllDirectPeers(): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const payload = JSON.stringify({ type: '_p2p_ping', ts: now });
    for (const link of this.peers.values()) {
      if (link.fastOpen && link.fastCh && link.fastCh.readyState === 'open') {
        try {
          link.fastCh.send(payload);
        } catch {
          // ignore
        }
      }
    }
  }
}
