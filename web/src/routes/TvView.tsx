import React, { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import QRCode from 'qrcode';
import {
  CLASS_DEFS,
  RACE_DEFS,
  type ClientToServerEvents,
  type CouchReactionEvent,
  type RoomSnapshot,
  type ServerToClientEvents,
} from '@dungeon/shared';
import { DungeonCanvas, type ActiveActionAnim } from '../canvas/DungeonCanvas.js';
import { TownCanvas } from '../canvas/TownCanvas.js';
import { DungeonMinimap } from '../components/DungeonMinimap.js';
import {
  playCombatSfx,
  playUiSfx,
  setSfxMuted as setGlobalSfxMuted,
  unlockSfxContext,
} from '../audio/sfx.js';
import { BgmController, type BgmTrack } from '../audio/bgm.js';

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface FloatingReaction extends CouchReactionEvent {
  lane: number;
}

interface CalloutBanner {
  id: string;
  kind: 'crit' | 'fumble';
  text: string;
  subtext: string;
}

export const TvView: React.FC = () => {
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [ttsMuted, setTtsMuted] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [musicMuted, setMusicMuted] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [activeAction, setActiveAction] = useState<ActiveActionAnim | null>(null);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [callout, setCallout] = useState<CalloutBanner | null>(null);
  const socketRef = useRef<GameSocket | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);
  const ttsMutedRef = useRef(false);
  const sfxMutedRef = useRef(false);
  const unlockedRef = useRef(false);
  const bgmRef = useRef<BgmController | null>(null);
  const duckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRoomIdRef = useRef<string | null>(null);
  const lastBossCombatRef = useRef<boolean>(false);
  const reactionLaneRef = useRef(0);
  const calloutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unitNameLookupRef = useRef<Record<string, string>>({});

  useEffect(() => {
    ttsMutedRef.current = ttsMuted;
  }, [ttsMuted]);

  useEffect(() => {
    sfxMutedRef.current = sfxMuted;
    setGlobalSfxMuted(sfxMuted);
  }, [sfxMuted]);

  useEffect(() => {
    unlockedRef.current = audioUnlocked;
    bgmRef.current?.setUnlocked(audioUnlocked);
  }, [audioUnlocked]);

  useEffect(() => {
    bgmRef.current?.setMuted(musicMuted);
  }, [musicMuted]);

  useEffect(() => {
    const ctrl = new BgmController();
    bgmRef.current = ctrl;
    return () => {
      if (duckTimerRef.current) clearTimeout(duckTimerRef.current);
      if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
      ctrl.dispose();
      bgmRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map: Record<string, string> = {};
    if (snapshot?.combat) {
      for (const u of Object.values(snapshot.combat.units)) {
        map[u.id] = u.name;
      }
    }
    unitNameLookupRef.current = map;

    if (!snapshot) {
      bgmRef.current?.setTrack(null);
      return;
    }

    const roomType = snapshot.currentRoomId
      ? snapshot.dungeonGraph?.rooms[snapshot.currentRoomId]?.roomType
      : undefined;
    const isBossActive =
      snapshot.status === 'combat' &&
      (Boolean(snapshot.combat?.isBossFight) || roomType === 'boss');

    let nextTrack: BgmTrack = null;
    if (snapshot.status === 'town') {
      nextTrack = 'town';
    } else if (isBossActive) {
      nextTrack = 'boss';
    } else if (
      snapshot.status === 'exploring' ||
      snapshot.status === 'combat' ||
      snapshot.status === 'origin'
    ) {
      nextTrack = 'explore';
    }
    bgmRef.current?.setTrack(nextTrack);

    // Door transition SFX when moving between rooms
    if (
      lastRoomIdRef.current &&
      snapshot.currentRoomId &&
      snapshot.currentRoomId !== lastRoomIdRef.current &&
      unlockedRef.current &&
      !sfxMutedRef.current
    ) {
      playUiSfx('door');
    }
    lastRoomIdRef.current = snapshot.currentRoomId;

    // Boss entrance sting once per boss combat start
    if (isBossActive && !lastBossCombatRef.current && unlockedRef.current && !sfxMutedRef.current) {
      playUiSfx('boss_intro');
    }
    lastBossCombatRef.current = isBossActive;
  }, [snapshot]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [snapshot?.logEntries.length]);

  useEffect(() => {
    const socket: GameSocket = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 800,
    });
    socketRef.current = socket;

    const savedRoom = sessionStorage.getItem('tvRoomCode');

    socket.on('connect', () => {
      if (savedRoom) {
        socket.emit('tv:reconnect', { roomCode: savedRoom }, (res) => {
          if (res.ok && res.snapshot) {
            setServerOffsetMs(res.snapshot.serverTimeMs - Date.now());
            setSnapshot(res.snapshot);
          } else {
            socket.emit('tv:create_room', (createRes) => {
              if (createRes.ok && createRes.roomCode) {
                sessionStorage.setItem('tvRoomCode', createRes.roomCode);
              }
            });
          }
        });
      } else {
        socket.emit('tv:create_room', (res) => {
          if (res.ok && res.roomCode) {
            sessionStorage.setItem('tvRoomCode', res.roomCode);
          }
        });
      }
    });

    socket.on('room:hydrate', (next) => {
      setServerOffsetMs(next.serverTimeMs - Date.now());
      setSnapshot(next);
      sessionStorage.setItem('tvRoomCode', next.roomCode);
    });

    socket.on('room:log', (entry) => {
      setSnapshot((prev) =>
        prev ? { ...prev, logEntries: [...prev.logEntries.slice(-79), entry] } : prev,
      );
      if (unlockedRef.current && !sfxMutedRef.current && entry.kind === 'loot') {
        const isMarket = /bought|sold/i.test(entry.text);
        playUiSfx(isMarket ? 'coin' : 'chest');
      }
    });

    socket.on('explore:skill_check', () => {
      if (unlockedRef.current && !sfxMutedRef.current) {
        playUiSfx('dice_roll');
      }
    });

    socket.on('combat:victory', (summary) => {
      if (summary.levelUps.length > 0 && unlockedRef.current && !sfxMutedRef.current) {
        playUiSfx('level_up');
      }
    });

    socket.on('tv:reaction', (reaction) => {
      const lane = reactionLaneRef.current % 3;
      reactionLaneRef.current += 1;
      const item: FloatingReaction = { ...reaction, lane };
      setReactions((prev) => [...prev.slice(-7), item]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== item.id));
      }, 3200);
      if (unlockedRef.current && !sfxMutedRef.current) {
        playUiSfx('reaction');
      }
    });

    socket.on('explore:voice_state', (voice, serverTimeMs) => {
      setServerOffsetMs(serverTimeMs - Date.now());
      setSnapshot((prev) => (prev ? { ...prev, explorationVoice: voice } : prev));
    });

    socket.on('combat:state', (combat, serverTimeMs) => {
      setServerOffsetMs(serverTimeMs - Date.now());
      setSnapshot((prev) => (prev ? { ...prev, combat } : prev));
    });

    socket.on('combat:action_event', (event) => {
      const startedAt = performance.now();
      setActiveAction({ event, startedAt, endsAt: startedAt + Math.max(400, event.durationMs) });
      if (!sfxMutedRef.current && unlockedRef.current) {
        playCombatSfx(event);
      }
      if (event.isCrit || event.isFumble) {
        const actorName = unitNameLookupRef.current[event.actorId] ?? 'Combatant';
        setCallout({
          id: event.id,
          kind: event.isCrit ? 'crit' : 'fumble',
          text: event.isCrit ? 'CRITICAL HIT!' : 'NATURAL 1!',
          subtext: event.isCrit
            ? `${actorName} deals devastating damage!`
            : `${actorName} fumbles wildly!`,
        });
        if (calloutTimerRef.current) clearTimeout(calloutTimerRef.current);
        calloutTimerRef.current = setTimeout(() => setCallout(null), 1650);
      }
    });

    const beginDuck = (fallbackMs = 9000) => {
      bgmRef.current?.setDucked(true);
      if (duckTimerRef.current) clearTimeout(duckTimerRef.current);
      duckTimerRef.current = setTimeout(() => {
        bgmRef.current?.setDucked(false);
      }, fallbackMs);
    };

    const endDuck = () => {
      if (duckTimerRef.current) {
        clearTimeout(duckTimerRef.current);
        duckTimerRef.current = null;
      }
      bgmRef.current?.setDucked(false);
    };

    const speakWithBrowserFallback = (text: string) => {
      if (ttsMutedRef.current || !unlockedRef.current || typeof window === 'undefined') return;
      if (!('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 1.0;
        beginDuck(Math.max(4000, text.length * 80));
        utter.onend = endDuck;
        utter.onerror = endDuck;
        window.speechSynthesis.speak(utter);
      } catch {
        endDuck();
      }
    };

    socket.on('tv:tts', (payload) => {
      if (ttsMutedRef.current || !unlockedRef.current) return;
      // Mock silent WAV is tiny (<200 chars); fallback to browser speechSynthesis so voice always works!
      if (!payload.audioBase64 || payload.audioBase64.length < 200) {
        speakWithBrowserFallback(payload.text);
        return;
      }
      try {
        const audio = new Audio(`data:${payload.mimeType};base64,${payload.audioBase64}`);
        beginDuck(15000);
        audio.addEventListener('ended', endDuck, { once: true });
        audio.addEventListener('error', endDuck, { once: true });
        void audio.play().catch(() => {
          speakWithBrowserFallback(payload.text);
        });
      } catch {
        speakWithBrowserFallback(payload.text);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!snapshot?.roomCode) return;
    const url = `${window.location.origin}/play?room=${snapshot.roomCode}`;
    void QRCode.toDataURL(url, { width: 220, margin: 1 })
      .then((dataUrl) => setQrDataUrl(dataUrl))
      .catch(() => setQrDataUrl(''));
  }, [snapshot?.roomCode]);

  const handleUnlockAudio = () => {
    unlockSfxContext();
    setAudioUnlocked(true);
    bgmRef.current?.setUnlocked(true);
    socketRef.current?.emit('tv:audio_unlocked', { unlocked: true });
  };

  const renderAudioControls = (compact = false) => {
    const btnStyle = compact ? { padding: '5px 9px', fontSize: '0.78rem' } : undefined;
    return (
      <>
        <button style={btnStyle} onClick={() => setTtsMuted((m) => !m)}>
          {ttsMuted ? 'TTS Off' : 'TTS On'}
        </button>
        <button style={btnStyle} onClick={() => setSfxMuted((m) => !m)}>
          {sfxMuted ? 'SFX Off' : 'SFX On'}
        </button>
        <button style={btnStyle} onClick={() => setMusicMuted((m) => !m)}>
          {musicMuted ? 'Music Off' : 'Music On'}
        </button>
      </>
    );
  };

  const renderReactionAndCalloutOverlay = () => (
    <>
      {callout && (
        <div
          key={callout.id}
          className={`tv-callout-banner ${callout.kind}`}
          role="status"
          aria-live="polite"
        >
          <div className="tv-callout-title">{callout.text}</div>
          <div className="small">{callout.subtext}</div>
        </div>
      )}
      {reactions.length > 0 && (
        <div className="tv-reaction-layer" aria-hidden="true">
          {reactions.map((r) => (
            <div
              key={r.id}
              className="tv-reaction-bubble"
              style={{ left: `${16 + r.lane * 110}px` }}
            >
              <span className="tv-reaction-emoji">{r.emoji}</span>
              <span className="tv-reaction-name">{r.speakerName}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );

  if (!snapshot) {
    return (
      <div className="tv-pairing">
        <h1 className="brand-logo" style={{ fontSize: '3.2rem', margin: 0 }}>
          Rune Masters
        </h1>
        <p className="muted">Connecting to game server...</p>
      </div>
    );
  }

  // Pairing & Lobby Views
  if (snapshot.status === 'pairing' || snapshot.status === 'lobby') {
    return (
      <div className="tv-pairing">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <h1 className="brand-logo" style={{ margin: 0, fontSize: '3rem' }}>
            Rune Masters
          </h1>
          <span className="badge gold">
            {snapshot.status === 'pairing' ? 'WAITING FOR HOST' : 'LOBBY OPEN'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 32, flexWrap: 'wrap', justifyContent: 'center' }}>
          {qrDataUrl && (
            <div className="qr-frame">
              <img src={qrDataUrl} alt="Scan to join game" width={200} height={200} />
            </div>
          )}
          <div style={{ textAlign: 'left' }}>
            <div className="small muted">Scan QR or visit /play with Room Code</div>
            <div className="room-code-big">{snapshot.roomCode}</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              <button
                className={audioUnlocked ? 'primary' : 'gold'}
                onClick={handleUnlockAudio}
              >
                {audioUnlocked ? 'Audio Unlocked' : 'Unlock Audio'}
              </button>
              {renderAudioControls(false)}
            </div>
            {snapshot.status === 'lobby' && (
              <div className="small muted" style={{ marginTop: 10 }}>
                Session: {snapshot.targetDurationMinutes}m • Difficulty:{' '}
                {snapshot.difficulty.toUpperCase()}
              </div>
            )}
          </div>
        </div>

        {snapshot.players.length > 0 && (
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', maxWidth: 900 }}>
            {snapshot.players.map((p) => (
              <div key={p.uid} className="card" style={{ minWidth: 220, textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10 }}>
                {p.portraitDataUrl && (
                  <img src={p.portraitDataUrl} alt={p.characterName ?? p.displayName} width={48} height={48} className="portrait-avatar" />
                )}
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong>{p.characterName ?? p.displayName}</strong>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {!p.connected && <span className="badge danger">OFFLINE</span>}
                      <span className={`badge ${p.ready ? 'ready' : ''}`}>
                        {p.isHost ? 'HOST • ' : ''}
                        {p.ready ? 'READY' : 'JOINING'}
                      </span>
                    </div>
                  </div>
                  <div className="small muted" style={{ marginTop: 4 }}>
                    {p.raceId && p.classId
                      ? `${RACE_DEFS[p.raceId].name} ${CLASS_DEFS[p.classId].name}`
                      : 'Choosing hero...'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (snapshot.status === 'loading') {
    return (
      <div className="tv-pairing" style={{ gap: 22 }}>
        <h1 className="brand-logo" style={{ margin: 0, fontSize: '3.2rem' }}>
          Rune Masters
        </h1>
        <div className="loading-rune-ring" aria-label="Loading dungeon" />
        <div style={{ maxWidth: 640 }}>
          <h2 style={{ margin: '0 0 8px', color: 'var(--gold)', fontSize: '1.8rem' }}>
            {snapshot.originStory ? 'Forging Your Dungeon...' : 'Weaving Your Backstory...'}
          </h2>
          <p className="muted" style={{ margin: 0, fontSize: '1.05rem', lineHeight: 1.5 }}>
            {snapshot.originStory
              ? 'The AI Dungeon Master is weaving your quest, rooms, traps, and monsters...'
              : 'The AI Dungeon Master is crafting your party’s origin story and opening mission...'}
          </p>
        </div>
        {snapshot.players.length > 0 && (
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', maxWidth: 900 }}>
            {snapshot.players.map((p) => (
              <div
                key={p.uid}
                className="card"
                style={{ minWidth: 200, textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10 }}
              >
                {p.portraitDataUrl && (
                  <img
                    src={p.portraitDataUrl}
                    alt={p.characterName ?? p.displayName}
                    width={48}
                    height={48}
                    className="portrait-avatar"
                  />
                )}
                <div style={{ flex: 1 }}>
                  <strong>{p.characterName ?? p.displayName}</strong>
                  <div className="small muted" style={{ marginTop: 2 }}>
                    {p.raceId && p.classId
                      ? `${RACE_DEFS[p.raceId].name} ${CLASS_DEFS[p.classId].name}`
                      : 'Adventurer'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (snapshot.status === 'town' && snapshot.town) {
    return (
      <div className="tv-shell">
        <div className="tv-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <strong className="brand-logo" style={{ fontSize: '1.35rem' }}>Rune Masters</strong>
            <span className="muted">|</span>
            <strong style={{ color: 'var(--gold)' }}>Town Hub — Tier {snapshot.town.tier}</strong>
            <span className="badge ready">SAFE ZONE</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="small muted">
              Room {snapshot.roomCode} • {snapshot.difficulty.toUpperCase()}
            </span>
            {!audioUnlocked && (
              <button
                className="gold"
                style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                onClick={handleUnlockAudio}
              >
                Enable Audio
              </button>
            )}
            {renderAudioControls(true)}
          </div>
        </div>

        <div className="tv-main">
          <div className="tv-canvas-wrap" style={{ flexDirection: 'column', gap: 14, padding: 14, alignItems: 'stretch', justifyContent: 'flex-start', overflowY: 'auto' }}>
            <TownCanvas
              players={snapshot.players}
              characters={snapshot.characters}
              innRested={snapshot.town.innRested}
              selectedQuestTitle={
                snapshot.town.quests.find((q) => q.id === snapshot.town?.selectedQuestId)?.title ?? null
              }
            />

            {snapshot.recapText && (
              <div className="card" style={{ borderColor: 'var(--gold)', background: 'rgba(245, 193, 86, 0.08)' }}>
                <div className="badge gold">PREVIOUSLY ON RUNE MASTERS</div>
                <p style={{ margin: '8px 0 0', lineHeight: 1.5 }}>{snapshot.recapText}</p>
              </div>
            )}

            {snapshot.storyState?.nemesis && (
              <div
                className="card"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  padding: '8px 14px',
                  borderColor:
                    snapshot.storyState.nemesis.trailProgress >= snapshot.storyState.nemesis.trailThreshold
                      ? 'var(--gold)'
                      : 'var(--blood-bright)',
                }}
              >
                <div>
                  <strong style={{ color: 'var(--gold)' }}>
                    Nemesis: {snapshot.storyState.nemesis.name} {snapshot.storyState.nemesis.title}
                  </strong>
                  <div className="small muted">{snapshot.storyState.nemesis.scheme}</div>
                </div>
                <span
                  className={`badge ${
                    snapshot.storyState.nemesis.trailProgress >= snapshot.storyState.nemesis.trailThreshold
                      ? 'gold'
                      : 'danger'
                  }`}
                >
                  {snapshot.storyState.nemesis.trailProgress >= snapshot.storyState.nemesis.trailThreshold
                    ? 'SHOWDOWN READY!'
                    : `Trail ${snapshot.storyState.nemesis.trailProgress}/${snapshot.storyState.nemesis.trailThreshold}`}
                </span>
              </div>
            )}

            {snapshot.town.activeDialogue && snapshot.town.activeDialogue.phase !== 'idle' && (
              <div className="card" style={{ borderColor: 'var(--gold)', background: 'rgba(200, 17, 36, 0.14)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ color: 'var(--gold)', fontSize: '1.05rem' }}>
                    {snapshot.town.activeDialogue.npcName} ({snapshot.town.activeDialogue.npcRole})
                  </strong>
                  <span className="badge gold">
                    {snapshot.town.activeDialogue.phase === 'react_window'
                      ? `+1 REACT: ${Math.max(
                          0,
                          ((snapshot.town.activeDialogue.windowExpiresAt ?? 0) - (nowMs + serverOffsetMs)) / 1000,
                        ).toFixed(1)}s`
                      : snapshot.town.activeDialogue.phase.toUpperCase()}
                  </span>
                </div>
                {snapshot.town.activeDialogue.lead?.text && (
                  <p className="small muted" style={{ margin: '6px 0 0' }}>
                    <strong>{snapshot.town.activeDialogue.lead.characterName}:</strong>{' '}
                    &ldquo;{snapshot.town.activeDialogue.lead.text}&rdquo;
                  </p>
                )}
                {snapshot.town.activeDialogue.reactor?.text && (
                  <p className="small muted" style={{ margin: '4px 0 0' }}>
                    <strong>{snapshot.town.activeDialogue.reactor.characterName} (React):</strong>{' '}
                    &ldquo;{snapshot.town.activeDialogue.reactor.text}&rdquo;
                  </p>
                )}
                {snapshot.town.activeDialogue.lastReply && (
                  <p style={{ margin: '8px 0 0', lineHeight: 1.45 }}>
                    &ldquo;{snapshot.town.activeDialogue.lastReply}&rdquo;
                  </p>
                )}
                {snapshot.town.activeDialogue.outcomeSummary && (
                  <div className="badge gold" style={{ marginTop: 8 }}>
                    {snapshot.town.activeDialogue.outcomeSummary}
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
              {snapshot.town.quests.map((q) => {
                const selected = snapshot.town?.selectedQuestId === q.id;
                return (
                  <div
                    key={q.id}
                    className="card"
                    style={{
                      borderColor: q.isNemesisShowdown
                        ? 'var(--gold)'
                        : selected
                          ? 'var(--gold)'
                          : 'var(--border)',
                      borderWidth: q.isNemesisShowdown ? 2 : 1,
                      background: selected ? 'rgba(200, 17, 36, 0.14)' : 'var(--panel)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong>{q.title}</strong>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {q.isNemesisShowdown && <span className="badge gold">NEMESIS SHOWDOWN</span>}
                        {q.isSpecial && !q.isNemesisShowdown && <span className="badge danger">SPECIAL</span>}
                        <span className={`badge ${selected ? 'gold' : ''}`}>{q.biome}</span>
                      </div>
                    </div>
                    <p className="small muted" style={{ margin: '6px 0 0' }}>{q.hook}</p>
                    {q.uniqueReward && (
                      <div className="small" style={{ marginTop: 6, color: 'var(--gold)' }}>
                        Unique Relic: <strong>{q.uniqueReward.name}</strong>
                      </div>
                    )}
                    {q.clues && q.clues.length > 0 && (
                      <div className="small" style={{ marginTop: 4, color: '#9ee8ff' }}>
                        Clue: {q.clues[0]}
                      </div>
                    )}
                    <div className="small" style={{ marginTop: 6, color: 'var(--blood-bright)' }}>
                      {q.bossTeaser}
                    </div>
                  </div>
                );
              })}
            </div>
            {renderReactionAndCalloutOverlay()}
          </div>

          <aside className="tv-log">
            <strong style={{ color: 'var(--gold)' }}>Campaign Chronicle</strong>
            <div className="tv-log-entries">
              {snapshot.campaignLog.length === 0 ? (
                <div className="small muted">Begin your campaign legend on the Quest Board!</div>
              ) : (
                snapshot.campaignLog.map((line, i) => (
                  <div key={`${i}_${line}`} className="log-item loot">{line}</div>
                ))
              )}
              {snapshot.logEntries.slice(-12).map((entry) => (
                <div key={entry.id} className={`log-item ${entry.kind}`}>
                  {entry.speaker && <strong>{entry.speaker}: </strong>}
                  <span>{entry.text}</span>
                </div>
              ))}
            </div>
          </aside>
        </div>

        <div className="tv-party-bar">
          {snapshot.players.map((p) => {
            const char = p.characterId ? snapshot.characters[p.characterId] : undefined;
            return (
              <div key={p.uid} className="hero-pill" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {p.portraitDataUrl && (
                  <img src={p.portraitDataUrl} alt={p.characterName ?? p.displayName} width={44} height={44} className="portrait-avatar" />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                    <strong>{char?.name ?? p.displayName} {char ? `Lv${char.level}` : ''}</strong>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {!p.connected && <span className="badge danger">OFFLINE</span>}
                      <span className={`badge ${p.ready ? 'ready' : ''}`}>{p.ready ? 'READY' : 'IN TOWN'}</span>
                    </div>
                  </div>
                  {char && (
                    <div className="small muted">
                      HP {char.currentHp}/{char.maxHp} • MP {char.currentMp}/{char.maxMp} • {char.gold}g
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (snapshot.status === 'paused') {
    return (
      <div className="tv-pairing" style={{ gap: 18 }}>
        <h1 className="brand-logo" style={{ margin: 0, fontSize: '3rem' }}>Rune Masters</h1>
        <div className="badge gold">SESSION PAUSED &amp; SAVED</div>
        <p className="muted" style={{ maxWidth: 520, margin: 0 }}>
          Progress for <strong>{snapshot.dungeonGraph?.title ?? 'your campaign'}</strong> is safely stored. Host can tap Resume anytime to continue with an AI-voiced recap!
        </p>
      </div>
    );
  }

  const currentRoom = snapshot.dungeonGraph?.rooms[snapshot.currentRoomId ?? ''];
  const reactRemainingMs = snapshot.explorationVoice.windowExpiresAt
    ? Math.max(0, snapshot.explorationVoice.windowExpiresAt - (nowMs + serverOffsetMs))
    : 0;
  const elapsedMin = Math.floor(snapshot.elapsedSeconds / 60);
  const elapsedSec = snapshot.elapsedSeconds % 60;

  return (
    <div className="tv-shell">
      <div className="tv-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <strong className="brand-logo" style={{ fontSize: '1.35rem' }}>
            Rune Masters
          </strong>
          <span className="muted">|</span>
          <strong style={{ color: 'var(--gold)', fontSize: '1.02rem' }}>
            {snapshot.dungeonGraph?.title ?? 'The Crimson Hearth'}
          </strong>
          <span className="badge">{currentRoom?.name ?? 'PROLOGUE'}</span>
          <span className="badge gold">
            {snapshot.status === 'combat'
              ? `COMBAT • RD ${snapshot.combat?.round ?? 1}`
              : snapshot.status.toUpperCase()}
          </span>
          {snapshot.bossSteeringActive && (
            <span className="badge danger">BOSS CLIMAX AHEAD</span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="small muted">
            {elapsedMin}:{String(elapsedSec).padStart(2, '0')} /{' '}
            {snapshot.targetDurationMinutes === 0
              ? 'Multiday'
              : `${snapshot.targetDurationMinutes}m`}{' '}
            • {snapshot.difficulty.toUpperCase()} • Room {snapshot.roomCode}
          </span>
          {!audioUnlocked && (
            <button
              className="gold"
              style={{ padding: '5px 10px', fontSize: '0.8rem' }}
              onClick={handleUnlockAudio}
            >
              Enable Audio
            </button>
          )}
          {renderAudioControls(true)}
        </div>
      </div>

      <div className="tv-main">
        <div className="tv-canvas-wrap" style={{ flexDirection: 'column', gap: 6, padding: 6 }}>
          {snapshot.storyState?.nemesis && !snapshot.isTownBrawl && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                width: '100%',
                maxWidth: 960,
                padding: '4px 12px',
                borderRadius: 8,
                background: 'rgba(18, 10, 22, 0.8)',
                border: '1px solid rgba(245, 193, 86, 0.3)',
                fontSize: '0.78rem',
              }}
            >
              <span>
                <strong style={{ color: 'var(--gold)' }}>
                  {snapshot.storyState.nemesis.name} {snapshot.storyState.nemesis.title}
                </strong>
                {snapshot.dungeonGraph?.questObjective ? ` — ${snapshot.dungeonGraph.questObjective}` : ''}
              </span>
              <span
                className={`badge ${
                  snapshot.storyState.nemesis.trailProgress >= snapshot.storyState.nemesis.trailThreshold
                    ? 'gold'
                    : 'danger'
                }`}
              >
                {snapshot.storyState.nemesis.trailProgress >= snapshot.storyState.nemesis.trailThreshold
                  ? 'SHOWDOWN READY'
                  : `Trail ${snapshot.storyState.nemesis.trailProgress}/${snapshot.storyState.nemesis.trailThreshold}`}
              </span>
            </div>
          )}

          {snapshot.activeDilemma && (
            <div className="modal-backdrop" style={{ position: 'absolute' }}>
              <div className="modal-card" style={{ maxWidth: 680, gap: 12, borderColor: 'var(--gold)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="badge gold">MORAL DILEMMA — VOTE ON YOUR PHONES</span>
                  <span className="badge danger">
                    {Math.max(0, (snapshot.activeDilemma.expiresAt - (nowMs + serverOffsetMs)) / 1000).toFixed(0)}s
                  </span>
                </div>
                <h2 style={{ margin: 0, color: 'var(--gold)' }}>{snapshot.activeDilemma.title}</h2>
                <p style={{ margin: 0, lineHeight: 1.45 }}>{snapshot.activeDilemma.prompt}</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                  {snapshot.activeDilemma.choices.map((ch) => {
                    const votes = Object.values(snapshot.activeDilemma!.votes).filter((v) => v === ch.id).length;
                    return (
                      <div key={ch.id} className="card" style={{ borderColor: votes > 0 ? 'var(--gold)' : 'var(--border)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <strong>{ch.label}</strong>
                          <span className="badge gold">{votes}</span>
                        </div>
                        <div className="small muted" style={{ marginTop: 4 }}>{ch.summary}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {snapshot.combat && (
            <div
              style={{
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                justifyContent: 'center',
                width: '100%',
                zIndex: 4,
              }}
            >
              {snapshot.combat.initiativeOrder.map((id) => {
                const u = snapshot.combat!.units[id];
                if (!u || (u.kind === 'enemy' && u.hp <= 0)) return null;
                const isActive = snapshot.combat!.activeUnitId === id;
                return (
                  <span
                    key={id}
                    className={`badge ${isActive ? 'gold' : u.isDowned ? 'danger' : ''}`}
                    style={
                      isActive
                        ? { transform: 'scale(1.08)', boxShadow: '0 0 10px rgba(245,193,86,0.5)' }
                        : undefined
                    }
                  >
                    {isActive ? '▶ ' : ''}
                    {u.name} ({u.initiative})
                  </span>
                );
              })}
            </div>
          )}

          {snapshot.recapText && (
            <div
              className="react-banner"
              style={{ top: 10, maxWidth: '75%', borderColor: 'var(--gold)' }}
            >
              <div className="badge gold" style={{ marginBottom: 4 }}>
                PREVIOUSLY ON RUNE MASTERS
              </div>
              <div className="small" style={{ lineHeight: 1.4 }}>{snapshot.recapText}</div>
            </div>
          )}

          {snapshot.explorationVoice.phase === 'react_window' && (
            <div className="react-banner">
              <div style={{ fontWeight: 800, color: 'var(--gold)' }}>
                {snapshot.explorationVoice.lead?.characterName}:{' '}
                &quot;{snapshot.explorationVoice.lead?.text}&quot;
              </div>
              <div className="small muted">
                +1 REACT WINDOW: {(reactRemainingMs / 1000).toFixed(1)}s
              </div>
              <div className="react-timer-bar">
                <span style={{ width: `${Math.min(100, (reactRemainingMs / 3000) * 100)}%` }} />
              </div>
            </div>
          )}

          {snapshot.status === 'origin' && snapshot.originStory && (
            <div className="modal-backdrop" style={{ position: 'absolute' }}>
              <div className="modal-card" style={{ maxWidth: 680, textAlign: 'center', gap: 14 }}>
                <div className="badge gold" style={{ alignSelf: 'center' }}>
                  {snapshot.dungeonGraph?.title ?? 'THE CHRONICLE BEGINS'}
                </div>
                {!snapshot.dungeonGraph && snapshot.storyState?.nemesis && (
                  <div style={{ fontWeight: 800, color: 'var(--blood-bright)', fontSize: '1.05rem' }}>
                    LOOMING THREAT: {snapshot.storyState.nemesis.name} {snapshot.storyState.nemesis.title} — {snapshot.storyState.nemesis.motive}
                  </div>
                )}
                {snapshot.dungeonGraph?.questObjective && (
                  <div style={{ fontWeight: 800, color: 'var(--blood-bright)', fontSize: '1.05rem' }}>
                    QUEST: {snapshot.dungeonGraph.questObjective}
                  </div>
                )}
                {snapshot.dungeonGraph?.dungeonLore && (
                  <p className="muted" style={{ fontSize: '0.98rem', lineHeight: 1.45, margin: 0 }}>
                    {snapshot.dungeonGraph.dungeonLore}
                  </p>
                )}
                <p style={{ fontSize: '1.15rem', lineHeight: 1.5, margin: 0 }}>
                  {snapshot.originStory}
                </p>
                {!snapshot.dungeonGraph && (
                  <div className="small" style={{ color: 'var(--gold)', fontWeight: 700 }}>
                    Next: Stock up at the Market, question Tavern locals for clues &amp; contracts, and choose your first Quest!
                  </div>
                )}
                <div className="small muted">
                  {snapshot.dungeonGraph
                    ? 'Host can tap "Enter the Dungeon" on their phone when ready.'
                    : 'Host can tap "Enter Town Hub" on their phone when ready.'}
                </div>
              </div>
            </div>
          )}

          {currentRoom && (
            <DungeonCanvas
              mode="tv"
              room={currentRoom}
              biome={snapshot.dungeonGraph?.biome}
              characters={snapshot.characters}
              combat={snapshot.combat}
              heroPositions={snapshot.heroPositions}
              activeAction={activeAction}
              width={1320}
              height={840}
            />
          )}

          {renderReactionAndCalloutOverlay()}

          {(snapshot.status === 'victory' || snapshot.status === 'wipe' || snapshot.status === 'ended') && (
            <div className="modal-backdrop" style={{ position: 'absolute' }}>
              <div className="modal-card" style={{ textAlign: 'center' }}>
                <h2
                  style={{
                    color:
                      snapshot.status === 'victory'
                        ? 'var(--gold)'
                        : snapshot.status === 'wipe'
                          ? 'var(--danger)'
                          : 'var(--blood-bright)',
                    margin: 0,
                  }}
                >
                  {snapshot.status === 'victory'
                    ? 'DUNGEON CONQUERED!'
                    : snapshot.status === 'wipe'
                      ? 'PARTY WIPED'
                      : 'SESSION ENDED'}
                </h2>
                <p className="muted" style={{ margin: 0 }}>
                  {snapshot.status === 'victory'
                    ? 'Your party emerges victorious! Waiting for Host: New Crawl, Retry, or End.'
                    : snapshot.status === 'wipe'
                      ? 'All heroes fell simultaneously. Waiting for Host: New Crawl, Retry, or End.'
                      : 'Thanks for playing Rune Masters!'}
                </p>
                {snapshot.status === 'ended' && (
                  <button
                    className="gold"
                    onClick={() => {
                      sessionStorage.removeItem('tvRoomCode');
                      window.location.reload();
                    }}
                  >
                    Create New TV Room
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <aside className="tv-log">
          <DungeonMinimap
            graph={snapshot.dungeonGraph}
            currentRoomId={snapshot.currentRoomId}
            bossSteeringActive={snapshot.bossSteeringActive}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ color: 'var(--gold)' }}>Combat &amp; Story Log</strong>
            <span className="small muted">
              {audioUnlocked ? 'Voice On' : 'Text Only'}
            </span>
          </div>
          {snapshot.dungeonGraph?.questObjective && (
            <div
              className="small"
              style={{
                marginTop: 6,
                padding: '6px 8px',
                borderRadius: 8,
                background: 'rgba(200, 17, 36, 0.14)',
                border: '1px solid rgba(200, 17, 36, 0.4)',
                color: '#ffd8de',
              }}
            >
              <strong>Quest:</strong> {snapshot.dungeonGraph.questObjective}
            </div>
          )}
          <div className="tv-log-entries">
            {snapshot.logEntries.map((entry) => (
              <div key={entry.id} className={`log-item ${entry.kind}`}>
                {entry.speaker && <strong>{entry.speaker}: </strong>}
                <span>{entry.text}</span>
              </div>
            ))}
            <div ref={logEndRef} />
          </div>
        </aside>
      </div>

      <div className="tv-party-bar">
        {Object.values(snapshot.characters).map((char) => {
          const unit = snapshot.combat?.units[`hero:${char.id}`];
          const hp = unit ? unit.hp : char.currentHp;
          const maxHp = unit ? unit.maxHp : char.maxHp;
          const mp = unit ? unit.mp : char.currentMp;
          const maxMp = unit ? unit.maxMp : char.maxMp;
          const downed = unit ? unit.isDowned : char.currentHp <= 0;
          const ownerPlayer = snapshot.players.find((p) => p.characterId === char.id);
          return (
            <div key={char.id} className="hero-pill" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {char.portraitDataUrl && (
                <img
                  src={char.portraitDataUrl}
                  alt={char.name}
                  width={44}
                  height={44}
                  className="portrait-avatar"
                />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', gap: 4 }}>
                  <strong>
                    {char.name} <span className="muted">Lv{char.level}</span>
                  </strong>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {ownerPlayer && !ownerPlayer.connected && (
                      <span className="badge danger">OFFLINE</span>
                    )}
                    <span className={`badge ${downed ? 'danger' : ''}`}>
                      {downed ? 'DOWNED' : CLASS_DEFS[char.classId].name}
                    </span>
                  </div>
                </div>
                <div className="bar hp">
                  <span style={{ width: `${Math.min(100, maxHp > 0 ? (hp / maxHp) * 100 : 0)}%` }} />
                </div>
                <div className="small muted">
                  HP {hp}/{maxHp} • MP {mp}/{maxMp}
                </div>
                <div className="bar mp">
                  <span style={{ width: `${Math.min(100, maxMp > 0 ? (mp / maxMp) * 100 : 0)}%` }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
