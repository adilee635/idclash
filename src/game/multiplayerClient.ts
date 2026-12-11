import { RemotePlayerSnapshot } from './GameEngine';
import {
  FriendInvite,
  GameModeId,
  KillFeedEntry,
  MapId,
  OperatorProfile,
  RoomDetails,
  RoomSummary,
  TeamId,
  WeaponId,
} from './types';

export interface MultiplayerEvents {
  onConnectionChange: (connected: boolean, playerId: string) => void;
  onRoomsUpdate: (rooms: RoomSummary[], onlineUsers: string[]) => void;
  onRoomDetails: (room: RoomDetails | null) => void;
  onInviteReceived: (invite: FriendInvite) => void;
  onMatchStarted: (data: { room: RoomDetails; team: TeamId; timeRemainingSec: number }) => void;
  onMatchState: (data: {
    players: RemotePlayerSnapshot[];
    alphaScore: number;
    bravoScore: number;
    timeRemainingSec: number;
  }) => void;
  onRemoteFire: (data: { shooterId: string; weaponId: WeaponId; origin: [number, number, number]; dir: [number, number, number] }) => void;
  onRemoteGrenade: (data: {
    ownerId: string;
    ownerName: string;
    ownerTeam: TeamId;
    origin: [number, number, number];
    vel: [number, number, number];
  }) => void;
  onTakeDamage: (data: {
    amount: number;
    attackerName: string;
    attackerTeam: TeamId;
    attackerPos: [number, number, number];
    weaponName: string;
    isHeadshot: boolean;
  }) => void;
  onKillEvent: (data: { entry: KillFeedEntry; alphaScore: number; bravoScore: number }) => void;
  onMatchEnd: (data: { winnerText: string }) => void;
  onError: (message: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners: Partial<MultiplayerEvents> = {};
  private playerId = '';
  private connected = false;
  private lastRtt = 16;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private disposed = false;

  public setListeners(listeners: Partial<MultiplayerEvents>) {
    this.listeners = listeners;
  }

  public getPlayerId() {
    return this.playerId;
  }

  public isConnected() {
    return this.connected;
  }

  public getPing() {
    return this.lastRtt;
  }

  public connect(profile: OperatorProfile, weaponId: WeaponId) {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.disposed = false;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.identify(profile, weaponId);
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        this.send('ping_check', { ts: Date.now(), lastRtt: this.lastRtt });
      }, 2500);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        const p = msg.payload || {};
        switch (msg.type) {
          case 'welcome':
            this.playerId = p.playerId;
            this.listeners.onConnectionChange?.(true, p.playerId);
            this.listeners.onRoomsUpdate?.(p.rooms || [], p.onlineUsers || []);
            break;
          case 'pong_check':
            if (typeof p.ts === 'number') {
              this.lastRtt = Math.max(1, Date.now() - p.ts);
            }
            break;
          case 'rooms_update':
            this.listeners.onRoomsUpdate?.(p.rooms || [], p.onlineUsers || []);
            break;
          case 'room_details':
            this.listeners.onRoomDetails?.(p);
            break;
          case 'left_room':
            this.listeners.onRoomDetails?.(null);
            break;
          case 'friend_invite':
            this.listeners.onInviteReceived?.(p);
            break;
          case 'match_started':
            this.listeners.onMatchStarted?.(p);
            break;
          case 'match_state':
            this.listeners.onMatchState?.(p);
            break;
          case 'remote_fire':
            this.listeners.onRemoteFire?.(p);
            break;
          case 'remote_grenade':
            this.listeners.onRemoteGrenade?.(p);
            break;
          case 'take_damage':
            this.listeners.onTakeDamage?.(p);
            break;
          case 'kill_event':
            this.listeners.onKillEvent?.(p);
            break;
          case 'match_end':
            this.listeners.onMatchEnd?.(p);
            break;
          case 'error_msg':
            this.listeners.onError?.(p.message || 'Multiplayer error');
            break;
        }
      } catch {
        // ignore malformed packet
      }
    };

    ws.onclose = () => {
      this.connected = false;
      this.listeners.onConnectionChange?.(false, this.playerId);
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (!this.disposed) {
        this.reconnectTimer = window.setTimeout(() => this.connect(profile, weaponId), 3000);
      }
    };
  }

  private send(type: string, payload: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    }
  }

  public identify(profile: OperatorProfile, weaponId: WeaponId) {
    this.send('identify', {
      name: profile.username,
      camoId: profile.camoId,
      helmet: profile.helmet,
      weaponId,
    });
  }

  public createRoom(params: { name: string; mode: GameModeId; mapId: MapId; isPrivate: boolean; withBots: boolean }) {
    this.send('create_room', params);
  }

  public joinRoom(roomIdOrCode: { roomId?: string; code?: string }) {
    this.send('join_room', roomIdOrCode);
  }

  public quickMatch(mode: GameModeId, mapId: MapId) {
    this.send('quick_match', { mode, mapId });
  }

  public leaveRoom() {
    this.send('leave_room', {});
  }

  public switchTeam(team: TeamId) {
    this.send('switch_team', { team });
  }

  public setReady(ready: boolean) {
    this.send('set_ready', { ready });
  }

  public updateRoom(data: { mapId?: MapId; mode?: GameModeId; withBots?: boolean }) {
    this.send('update_room', data);
  }

  public sendInvite(targetName?: string) {
    this.send('send_invite', { targetName });
  }

  public startMatch() {
    this.send('start_match', {});
  }

  public sendState(state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    crouch: boolean;
    weaponId: WeaponId;
  }) {
    this.send('player_state', state);
  }

  public sendFire(weaponId: WeaponId, origin: [number, number, number], dir: [number, number, number]) {
    this.send('player_fire', { weaponId, origin, dir });
  }

  public sendHit(targetId: string, damage: number, isHeadshot: boolean, weaponId: WeaponId) {
    this.send('player_hit', { targetId, damage, isHeadshot, weaponId });
  }

  public sendGrenade(origin: [number, number, number], vel: [number, number, number]) {
    this.send('player_grenade', { origin, vel });
  }

  public dispose() {
    this.disposed = true;
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export const mpClient = new MultiplayerClient();
