import React, { useState } from 'react';
import { Check, Copy, Lock, Play, Plus, Send, Users, Zap } from 'lucide-react';
import { GAME_MODES, MAPS, MAP_LIST } from '../game/constants';
import { mpClient } from '../game/multiplayerClient';
import { GameModeId, MapId, OperatorProfile, RoomDetails, RoomSummary } from '../game/types';

interface MultiplayerPanelProps {
  connected: boolean;
  localPlayerId: string;
  pingMs: number;
  rooms: RoomSummary[];
  onlineUsers: string[];
  activeRoom: RoomDetails | null;
  profile: OperatorProfile;
  errorMsg: string;
}

export const MultiplayerPanel: React.FC<MultiplayerPanelProps> = ({
  connected,
  localPlayerId,
  pingMs,
  rooms,
  onlineUsers,
  activeRoom,
  profile,
  errorMsg,
}) => {
  const [roomName, setRoomName] = useState(`${profile.username}'s Squad`);
  const [createMode, setCreateMode] = useState<GameModeId>('tdm');
  const [createMap, setCreateMap] = useState<MapId>('modern_city');
  const [isPrivate, setIsPrivate] = useState(false);
  const [withBots, setWithBots] = useState(true);
  const [joinCode, setJoinCode] = useState('');
  const [inviteTarget, setInviteTarget] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopyCode = (code: string) => {
    const inviteUrl = `${window.location.origin}?room=${code}`;
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (activeRoom) {
    const isHost = activeRoom.hostId === localPlayerId;
    const localMember = activeRoom.players.find((p) => p.id === localPlayerId);

    return (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 w-full">
        {/* Room Roster & Team Selection */}
        <div className="lg:col-span-2 bg-[#10141B]/95 border border-white/12 rounded-xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div>
              <div className="flex items-center gap-2 text-xs text-amber-400 font-display uppercase tracking-wider">
                {activeRoom.isPrivate && <Lock className="w-3.5 h-3.5" />}
                <span>{activeRoom.isPrivate ? 'Private Custom Room' : 'Public Match Room'}</span>
                <span className="text-slate-500">·</span>
                <span className="font-mono-tabular">Code: {activeRoom.code}</span>
              </div>
              <h2 className="text-xl font-display font-bold text-white mt-0.5">{activeRoom.name}</h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopyCode(activeRoom.code)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 rounded border border-white/10"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Link Copied' : 'Copy Invite Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => mpClient.leaveRoom()}
                className="px-3 py-1.5 bg-red-950/70 hover:bg-red-900 text-xs text-red-200 rounded border border-red-500/30"
              >
                Leave Room
              </button>
            </div>
          </div>

          {/* Team Switch Controls */}
          {activeRoom.mode !== 'ffa' && (
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-400">Select Squad:</span>
              <button
                type="button"
                onClick={() => mpClient.switchTeam('alpha')}
                className={`px-4 py-1.5 rounded text-xs font-display font-bold uppercase border ${
                  localMember?.team === 'alpha'
                    ? 'bg-sky-500 text-slate-950 border-sky-400'
                    : 'bg-slate-900 text-sky-300 border-white/10'
                }`}
              >
                Alpha Team
              </button>
              <button
                type="button"
                onClick={() => mpClient.switchTeam('bravo')}
                className={`px-4 py-1.5 rounded text-xs font-display font-bold uppercase border ${
                  localMember?.team === 'bravo'
                    ? 'bg-red-500 text-white border-red-400'
                    : 'bg-slate-900 text-red-300 border-white/10'
                }`}
              >
                Bravo Team
              </button>
            </div>
          )}

          {/* Player Table */}
          <div className="border border-white/10 rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/90 text-slate-400">
                <tr>
                  <th className="py-2.5 px-3">Operator</th>
                  <th className="py-2.5 px-3">Squad</th>
                  <th className="py-2.5 px-3">Ping</th>
                  <th className="py-2.5 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {activeRoom.players.map((p) => (
                  <tr key={p.id} className="border-t border-white/5 text-slate-200">
                    <td className="py-2.5 px-3 font-medium">
                      {p.name} {p.isHost && <span className="text-amber-400 ml-1">(Host)</span>}
                    </td>
                    <td className="py-2.5 px-3 uppercase">
                      <span
                        className={
                          p.team === 'alpha'
                            ? 'text-sky-400'
                            : p.team === 'bravo'
                              ? 'text-red-400'
                              : 'text-amber-400'
                        }
                      >
                        {p.team === 'none' ? 'Solo' : p.team}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular">{p.ping} ms</td>
                    <td className="py-2.5 px-3 text-right">
                      <span className={p.ready ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                        {p.ready ? 'Ready' : 'Waiting'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Friends Invite Bar */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
            <input
              type="text"
              value={inviteTarget}
              onChange={(e) => setInviteTarget(e.target.value)}
              placeholder="Invite callsign (leave blank to invite all online)"
              className="flex-1 min-w-[200px] px-3 py-2 bg-slate-900 border border-white/12 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              onClick={() => {
                mpClient.sendInvite(inviteTarget);
                setInviteTarget('');
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-amber-300 rounded-lg border border-white/10 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Invite</span>
            </button>
          </div>
        </div>

        {/* Room Settings & Launch */}
        <div className="bg-[#10141B]/95 border border-white/12 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-display font-bold uppercase tracking-wider text-white">
              Match Configuration
            </h3>

            <div>
              <label className="text-xs text-slate-400 block mb-1">Mode</label>
              <select
                disabled={!isHost}
                value={activeRoom.mode}
                onChange={(e) => mpClient.updateRoom({ mode: e.target.value as GameModeId })}
                className="w-full px-3 py-2 bg-slate-900 border border-white/12 rounded-lg text-xs text-white disabled:opacity-60"
              >
                <option value="tdm">Team Deathmatch (5v5)</option>
                <option value="ffa">Free For All</option>
                <option value="custom">Custom Tactical</option>
              </select>
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-1">Map</label>
              <select
                disabled={!isHost}
                value={activeRoom.mapId}
                onChange={(e) => mpClient.updateRoom({ mapId: e.target.value as MapId })}
                className="w-full px-3 py-2 bg-slate-900 border border-white/12 rounded-lg text-xs text-white disabled:opacity-60"
              >
                {MAP_LIST.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center justify-between p-2.5 bg-slate-900 border border-white/10 rounded-lg text-xs text-slate-200">
              <span>Fill Empty Slots with AI Bots</span>
              <input
                type="checkbox"
                disabled={!isHost}
                checked={activeRoom.withBots}
                onChange={(e) => mpClient.updateRoom({ withBots: e.target.checked })}
                className="accent-amber-500"
              />
            </label>

            <div className="text-xs text-slate-400 mt-1">
              Online Operators ({onlineUsers.length}): {onlineUsers.slice(0, 6).join(', ')}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => mpClient.setReady(!localMember?.ready)}
              className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-white text-xs font-display font-semibold uppercase tracking-wider rounded-lg border border-white/10"
            >
              {localMember?.ready ? 'Cancel Ready' : 'Mark Ready'}
            </button>
            {isHost ? (
              <button
                type="button"
                onClick={() => mpClient.startMatch()}
                className="w-full py-3 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase tracking-wider text-sm rounded-lg flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" />
                <span>Deploy Match</span>
              </button>
            ) : (
              <div className="text-center text-xs text-slate-400 py-2">
                Waiting for host to launch match...
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 w-full">
      {/* Left: Matchmaking & Room Browser */}
      <div className="lg:col-span-2 bg-[#10141B]/95 border border-white/12 rounded-xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <h2 className="text-lg font-display font-bold uppercase tracking-wider text-white">
              Online Tactical Servers
            </h2>
            <div className="text-xs text-slate-400 mt-0.5 font-mono-tabular">
              {connected ? `Connected · ${pingMs} ms · ${onlineUsers.length} Operators Online` : 'Connecting to server...'}
            </div>
          </div>

          <button
            type="button"
            disabled={!connected}
            onClick={() => mpClient.quickMatch(createMode, createMap)}
            className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-display font-bold uppercase tracking-wider text-xs rounded-lg whitespace-nowrap"
          >
            <Zap className="w-4 h-4" />
            <span>Quick Matchmaking</span>
          </button>
        </div>

        {errorMsg && (
          <div className="px-3 py-2 bg-red-950/70 border border-red-500/40 rounded text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        {/* Join by Invite Code */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="Enter Private Room Invite Code (e.g. AB12CD)"
            className="flex-1 px-3 py-2 bg-slate-900 border border-white/12 rounded-lg text-xs font-mono-tabular text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
          />
          <button
            type="button"
            disabled={!connected || !joinCode.trim()}
            onClick={() => mpClient.joinRoom({ code: joinCode })}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg border border-white/10 whitespace-nowrap"
          >
            Join Code
          </button>
        </div>

        {/* Public Rooms List */}
        <div className="flex-1 overflow-y-auto max-h-[300px] border border-white/10 rounded-lg">
          {rooms.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No public rooms active right now. Create a room on the right or press Quick Matchmaking.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/90 text-slate-400">
                <tr>
                  <th className="py-2.5 px-3">Room</th>
                  <th className="py-2.5 px-3">Mode</th>
                  <th className="py-2.5 px-3">Map</th>
                  <th className="py-2.5 px-3">Players</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {rooms.map((r) => (
                  <tr key={r.id} className="border-t border-white/5 text-slate-200">
                    <td className="py-2.5 px-3 font-medium">
                      {r.name}
                      <div className="text-[11px] text-slate-500">Host: {r.hostName}</div>
                    </td>
                    <td className="py-2.5 px-3">{GAME_MODES[r.mode]?.shortName || r.mode}</td>
                    <td className="py-2.5 px-3">{MAPS[r.mapId]?.name || r.mapId}</td>
                    <td className="py-2.5 px-3 font-mono-tabular">
                      {r.playerCount}/{r.maxPlayers}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => mpClient.joinRoom({ roomId: r.id })}
                        className="px-3 py-1 bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold rounded text-xs"
                      >
                        Join
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Right: Create Room Form */}
      <div className="bg-[#10141B]/95 border border-white/12 rounded-xl p-5 flex flex-col gap-3">
        <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
          <Users className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-display font-bold uppercase tracking-wider text-white">
            Create Room
          </h3>
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">Room Name</label>
          <input
            type="text"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            className="w-full px-3 py-2 bg-slate-900 border border-white/12 rounded-lg text-xs text-white"
          />
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">Game Mode</label>
          <select
            value={createMode}
            onChange={(e) => setCreateMode(e.target.value as GameModeId)}
            className="w-full px-3 py-2 bg-slate-900 border border-white/12 rounded-lg text-xs text-white"
          >
            <option value="tdm">Team Deathmatch (5v5)</option>
            <option value="ffa">Free For All</option>
            <option value="custom">Custom Private Match</option>
          </select>
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">Map</label>
          <select
            value={createMap}
            onChange={(e) => setCreateMap(e.target.value as MapId)}
            className="w-full px-3 py-2 bg-slate-900 border border-white/12 rounded-lg text-xs text-white"
          >
            {MAP_LIST.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center justify-between p-2.5 bg-slate-900 border border-white/10 rounded-lg text-xs text-slate-200 cursor-pointer">
          <span>Private Room (Invite Code Only)</span>
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
            className="accent-amber-500"
          />
        </label>

        <label className="flex items-center justify-between p-2.5 bg-slate-900 border border-white/10 rounded-lg text-xs text-slate-200 cursor-pointer">
          <span>Backfill with Tactical AI Bots</span>
          <input
            type="checkbox"
            checked={withBots}
            onChange={(e) => setWithBots(e.target.checked)}
            className="accent-amber-500"
          />
        </label>

        <button
          type="button"
          disabled={!connected}
          onClick={() =>
            mpClient.createRoom({
              name: roomName,
              mode: createMode,
              mapId: createMap,
              isPrivate,
              withBots,
            })
          }
          className="mt-auto w-full py-2.5 px-4 bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-display font-bold uppercase tracking-wider text-sm rounded-lg flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" />
          <span>Create Tactical Room</span>
        </button>
      </div>
    </div>
  );
};
