import React, { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  CLASS_DEFS,
  COUCH_REACTIONS,
  DIFFICULTY_CONFIGS,
  type ClientToServerEvents,
  type PausedSessionSummary,
  type RoomSnapshot,
  type SavedPartySummary,
  type ServerToClientEvents,
} from '@dungeon/shared';
import { createDefaultAuthClient, type AuthSession } from '../auth/authClient.js';
import { AuthGate } from '../components/AuthGate.js';
import { HostSetup } from '../components/HostSetup.js';
import { CharacterCreator } from '../components/CharacterCreator.js';
import { ExplorationController } from '../components/ExplorationController.js';
import { CombatController } from '../components/CombatController.js';
import { CharacterStatsModal } from '../components/CharacterStatsModal.js';
import { TownHub } from '../components/TownHub.js';

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export const PlayView: React.FC = () => {
  const authClient = useMemo(() => createDefaultAuthClient(), []);
  const initialRoom = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('room')?.toUpperCase() ?? '';
  }, []);

  const [session, setSession] = useState<AuthSession | null>(null);
  const [roomInput, setRoomInput] = useState(initialRoom);
  const [joinedRoomCode, setJoinedRoomCode] = useState<string>(initialRoom);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [upgradeEmail, setUpgradeEmail] = useState('');
  const [upgradePassword, setUpgradePassword] = useState('');
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [showPartyRoster, setShowPartyRoster] = useState(false);
  const [reactionCooldownUntil, setReactionCooldownUntil] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());
  const [savedParties, setSavedParties] = useState<SavedPartySummary[]>([]);
  const [pausedSessions, setPausedSessions] = useState<PausedSessionSummary[]>([]);

  const socketRef = useRef<GameSocket | null>(null);
  const sessionRef = useRef<AuthSession | null>(null);
  const roomRef = useRef<string>(initialRoom);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    roomRef.current = joinedRoomCode;
  }, [joinedRoomCode]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  useEffect(() => {
    if (!session || !joinedRoomCode) return;
    const socket: GameSocket = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 800,
    });
    socketRef.current = socket;

    const join = () => {
      const s = sessionRef.current;
      const rc = roomRef.current;
      if (!s || !rc) return;
      socket.emit('player:join_room', { roomCode: rc, idToken: s.idToken }, (res) => {
        if (res.ok && res.snapshot) {
          setServerOffsetMs(res.snapshot.serverTimeMs - Date.now());
          setSnapshot(res.snapshot);
        } else if (res.error) {
          showToast(res.error);
        }
      });
    };

    socket.on('connect', join);
    socket.on('room:hydrate', (next) => {
      setServerOffsetMs(next.serverTimeMs - Date.now());
      setSnapshot(next);
    });
    socket.on('room:toast', ({ message }) => showToast(message));
    socket.on('explore:voice_state', (voice, serverTimeMs) => {
      setServerOffsetMs(serverTimeMs - Date.now());
      setSnapshot((prev) => (prev ? { ...prev, explorationVoice: voice } : prev));
    });
    socket.on('combat:state', (combat, serverTimeMs) => {
      setServerOffsetMs(serverTimeMs - Date.now());
      setSnapshot((prev) => (prev ? { ...prev, combat } : prev));
    });

    return () => {
      socket.disconnect();
    };
  }, [session, joinedRoomCode]);

  const pairingRoomCode =
    snapshot && session && snapshot.hostUid === session.uid && snapshot.status === 'pairing'
      ? snapshot.roomCode
      : null;

  useEffect(() => {
    if (reactionCooldownUntil <= Date.now()) return;
    const timer = setTimeout(() => setNowMs(Date.now()), Math.max(50, reactionCooldownUntil - Date.now() + 20));
    return () => clearTimeout(timer);
  }, [reactionCooldownUntil]);

  useEffect(() => {
    if (!pairingRoomCode) return;
    socketRef.current?.emit('host:list_saved', { roomCode: pairingRoomCode }, (res) => {
      if (res.ok) {
        setSavedParties(res.parties ?? []);
        setPausedSessions(res.pausedSessions ?? []);
      }
    });
  }, [pairingRoomCode]);

  if (!session) {
    return (
      <AuthGate
        client={authClient}
        roomCodeHint={joinedRoomCode || undefined}
        onAuthenticated={(s) => setSession(s)}
      />
    );
  }

  if (!joinedRoomCode) {
    return (
      <div className="phone-shell" style={{ justifyContent: 'center' }}>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 style={{ margin: 0, color: 'var(--gold)' }}>Enter TV Room Code</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Open <code>/tv</code> on your Smart TV or scan the QR code shown there.
          </p>
          <input
            placeholder="6-letter code (e.g., CRYPT7)"
            value={roomInput}
            onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
            maxLength={6}
            style={{ textTransform: 'uppercase', letterSpacing: '0.18em', fontWeight: 700 }}
          />
          <button
            className="gold"
            disabled={roomInput.trim().length < 4}
            onClick={() => setJoinedRoomCode(roomInput.trim().toUpperCase())}
          >
            Join Game
          </button>
        </div>
      </div>
    );
  }

  const me = snapshot?.players.find((p) => p.uid === session.uid);
  const myChar = me?.characterId ? snapshot?.characters[me.characterId] : undefined;
  const isHost = snapshot?.hostUid === session.uid;
  const currentRoom = snapshot?.dungeonGraph?.rooms[snapshot.currentRoomId ?? ''];
  const myPendingPerkLevels = myChar ? (snapshot?.pendingPerkLevels?.[myChar.id] ?? []) : [];
  const allReady =
    snapshot !== null &&
    snapshot.players.length > 0 &&
    snapshot.players.every((p) => p.ready && p.characterId);
  const hasDroppedPlayers = snapshot ? snapshot.players.some((p) => !p.connected) : false;
  const wasKicked = snapshot !== null && Boolean(joinedRoomCode) && !me;
  const isLateJoinCreating =
    snapshot !== null &&
    me !== undefined &&
    !myChar &&
    (snapshot.status === 'town' ||
      snapshot.status === 'exploring' ||
      snapshot.status === 'combat' ||
      snapshot.status === 'paused' ||
      snapshot.status === 'origin' ||
      snapshot.status === 'loading');

  return (
    <div className="phone-shell">
      <div className="brand-topbar">
        <span className="brand-logo" style={{ fontSize: '1.15rem' }}>Rune Masters</span>
      </div>
      {/* Compact top bar with clickable Portrait (opens Stats) & Guest-to-Account Upgrade */}
      <div className="card" style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        {myChar ? (
          <button
            type="button"
            className="portrait-trigger"
            aria-label="View hero stats"
            onClick={() => setShowStatsModal(true)}
          >
            {myChar.portraitDataUrl && (
              <img
                src={myChar.portraitDataUrl}
                alt={myChar.name}
                width={38}
                height={38}
                className="portrait-avatar"
              />
            )}
            <div>
              <div style={{ fontSize: '0.92rem', fontWeight: 700 }}>
                {myChar.name}{' '}
                <span className="small muted">• {joinedRoomCode}</span>
              </div>
              <div className="small muted" style={{ fontSize: '0.72rem' }}>
                Lv {myChar.level} • Tap for stats
              </div>
            </div>
          </button>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div>
              <strong style={{ fontSize: '0.92rem' }}>{session.displayName}</strong>{' '}
              <span className="small muted">• {joinedRoomCode}</span>
            </div>
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isHost && snapshot && snapshot.players.length > 0 && (
            <button
              className={hasDroppedPlayers ? 'danger' : ''}
              style={{ padding: '4px 10px', fontSize: '0.75rem' }}
              onClick={() => setShowPartyRoster((v) => !v)}
            >
              {hasDroppedPlayers
                ? `Party (${snapshot.players.filter((p) => !p.connected).length} Dropped)`
                : `Party (${snapshot.players.length})`}
            </button>
          )}
          {isHost &&
            snapshot &&
            (snapshot.status === 'exploring' ||
              snapshot.status === 'combat' ||
              snapshot.status === 'town') && (
              <button
                style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                onClick={() =>
                  socketRef.current?.emit('host:pause_save', { roomCode: snapshot.roomCode }, (res) => {
                    if (!res.ok && res.error) showToast(res.error);
                    else showToast('Session paused & saved!');
                  })
                }
              >
                Pause &amp; Save
              </button>
            )}
          {session.isGuest && (
            <button
              style={{ padding: '4px 10px', fontSize: '0.75rem' }}
              onClick={() => setShowUpgrade((v) => !v)}
            >
              Save Account
            </button>
          )}
        </div>
      </div>

      {isHost && snapshot && (showPartyRoster || hasDroppedPlayers) && (
        <div
          className="card"
          style={{
            borderColor: hasDroppedPlayers ? 'var(--danger)' : 'var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong className="small">Party Roster</strong>
            {!hasDroppedPlayers && (
              <button
                style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                onClick={() => setShowPartyRoster(false)}
              >
                Close
              </button>
            )}
          </div>
          {snapshot.players.map((p) => (
            <div
              key={p.uid}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                padding: '6px 8px',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.04)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <strong className="small">{p.characterName ?? p.displayName}</strong>
                  <span className={`badge ${p.connected ? 'ready' : 'danger'}`}>
                    {p.connected ? 'ONLINE' : 'DROPPED'}
                  </span>
                  {p.isHost && <span className="badge gold">HOST</span>}
                </div>
                <div className="small muted" style={{ fontSize: '0.72rem' }}>
                  {p.classId ? CLASS_DEFS[p.classId].name : 'Creating hero...'}
                </div>
              </div>
              {!p.isHost && (
                <button
                  className="danger"
                  style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                  onClick={() =>
                    socketRef.current?.emit(
                      'host:kick_player',
                      { roomCode: snapshot.roomCode, targetUid: p.uid },
                      (res) => {
                        if (!res.ok && res.error) showToast(res.error);
                        else showToast(`Removed ${p.characterName ?? p.displayName}`);
                      },
                    )
                  }
                >
                  Kick
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {session.isGuest && showUpgrade && (
        <div className="card" style={{ borderColor: 'var(--gold)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong className="small">Upgrade Guest Account (keeps your hero!)</strong>
          <button
            className="primary"
            onClick={async () => {
              const upgraded = await authClient.upgradeGuestWithGoogle(session);
              setSession(upgraded);
              setShowUpgrade(false);
              showToast('Guest upgraded to Google account!');
            }}
          >
            Link Google Account
          </button>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="email"
              placeholder="Email"
              value={upgradeEmail}
              onChange={(e) => setUpgradeEmail(e.target.value)}
            />
            <input
              type="password"
              placeholder="Password"
              value={upgradePassword}
              onChange={(e) => setUpgradePassword(e.target.value)}
            />
          </div>
          <button
            onClick={async () => {
              const upgraded = await authClient.upgradeGuestWithEmail(
                session,
                upgradeEmail,
                upgradePassword,
              );
              setSession(upgraded);
              setShowUpgrade(false);
              showToast('Guest upgraded to Email account!');
            }}
          >
            Link Email &amp; Password
          </button>
        </div>
      )}

      {!snapshot && <div className="card muted">Joining room {joinedRoomCode}...</div>}

      {wasKicked && (
        <div className="card" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 12, borderColor: 'var(--danger)' }}>
          <h2 style={{ margin: 0, color: 'var(--danger)' }}>Removed From Party</h2>
          <p className="small muted" style={{ margin: 0 }}>
            You were removed from the party by the Host.
          </p>
          <button
            className="gold"
            onClick={() => {
              setSnapshot(null);
              setJoinedRoomCode('');
              setRoomInput('');
            }}
          >
            Back to Room Code Entry
          </button>
        </div>
      )}

      {!wasKicked && snapshot?.status === 'pairing' && isHost && (
        <HostSetup
          roomCode={snapshot.roomCode}
          savedParties={savedParties}
          pausedSessions={pausedSessions}
          onConfigure={(cfg) => {
            socketRef.current?.emit(
              'host:configure',
              { roomCode: snapshot.roomCode, ...cfg },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onResumeSession={(opts) => {
            socketRef.current?.emit(
              'host:resume_session',
              { roomCode: snapshot.roomCode, ...opts },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
                else showToast('Session resumed!');
              },
            );
          }}
        />
      )}

      {snapshot?.status === 'pairing' && !isHost && (
        <div className="card" style={{ textAlign: 'center' }}>
          <strong>Waiting for Host to configure session...</strong>
        </div>
      )}

      {!wasKicked && (snapshot?.status === 'lobby' || isLateJoinCreating) && (
        <>
          {isLateJoinCreating && (
            <div className="badge gold" style={{ alignSelf: 'center', textAlign: 'center' }}>
              Joining Active Adventure — Create Your Hero to Jump In!
            </div>
          )}
          <CharacterCreator
            initialName={myChar?.name ?? session.displayName}
            initialRace={myChar?.raceId}
            initialClass={myChar?.classId}
            initialPortrait={myChar?.portraitDataUrl}
            initialLoreTrait={myChar?.loreTrait}
            initialLoreHook={myChar?.loreHook}
            isSaved={Boolean(myChar)}
            isReady={Boolean(me?.ready)}
            onSave={(data) => {
              socketRef.current?.emit(
                'lobby:save_character',
                { roomCode: snapshot.roomCode, ...data },
                (res) => {
                  if (!res.ok && res.error) showToast(res.error);
                  else showToast('Hero saved!');
                },
              );
            }}
            onToggleReady={(ready) => {
              socketRef.current?.emit(
                'lobby:set_ready',
                { roomCode: snapshot.roomCode, ready },
                (res) => {
                  if (!res.ok && res.error) showToast(res.error);
                },
              );
            }}
          />
          {snapshot.status === 'lobby' && isHost && (
            <button
              className="gold"
              disabled={!allReady}
              onClick={() => {
                socketRef.current?.emit('host:start_game', { roomCode: snapshot.roomCode }, (res) => {
                  if (!res.ok && res.error) showToast(res.error);
                });
              }}
            >
              {allReady ? 'ENTER TOWN HUB' : 'Waiting for everyone to Ready...'}
            </button>
          )}
        </>
      )}

      {!wasKicked && !isLateJoinCreating && snapshot?.status === 'loading' && (
        <div
          className="card"
          style={{
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
            padding: '28px 18px',
          }}
        >
          <div className="loading-rune-ring" aria-label="Loading dungeon" />
          <h2 style={{ margin: 0, color: 'var(--gold)' }}>Forging Your Dungeon...</h2>
          <p className="small muted" style={{ margin: 0, lineHeight: 1.45 }}>
            The AI Dungeon Master is preparing your story &amp; dungeon map — watch the TV!
          </p>
        </div>
      )}

      {!wasKicked && !isLateJoinCreating && snapshot?.status === 'origin' && (() => {
        const isPreTownOrigin = !snapshot.dungeonGraph;
        const nem = snapshot.storyState?.nemesis;
        return (
          <div className="card" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="badge gold" style={{ alignSelf: 'center' }}>
              {isPreTownOrigin ? 'OUR ORIGIN STORY' : snapshot.dungeonGraph!.title}
            </div>
            {isPreTownOrigin && nem && (
              <div className="small" style={{ color: 'var(--blood-bright)', fontWeight: 700 }}>
                Looming Threat: {nem.name} {nem.title}
              </div>
            )}
            {!isPreTownOrigin && snapshot.dungeonGraph?.questObjective && (
              <div className="small" style={{ color: 'var(--blood-bright)', fontWeight: 700 }}>
                Quest: {snapshot.dungeonGraph.questObjective}
              </div>
            )}
            {!isPreTownOrigin && snapshot.dungeonGraph?.dungeonLore && (
              <p className="small muted" style={{ margin: 0 }}>
                {snapshot.dungeonGraph.dungeonLore}
              </p>
            )}
            <p style={{ margin: 0, lineHeight: 1.45 }}>{snapshot.originStory}</p>
            {isPreTownOrigin && (
              <div className="item-detail-card small" style={{ textAlign: 'left', borderColor: 'var(--gold)' }}>
                <strong style={{ color: 'var(--gold)' }}>What To Do In Town:</strong>{' '}
                Buy supplies at the Market, talk to locals in the Tavern for clues &amp; special quests, then pick your first Quest on the Quest Board!
              </div>
            )}
            {isHost && (
              <button
                className="gold"
                onClick={() => {
                  socketRef.current?.emit(
                    'host:begin_exploration',
                    { roomCode: snapshot.roomCode },
                    (res) => {
                      if (!res.ok && res.error) showToast(res.error);
                    },
                  );
                }}
              >
                {isPreTownOrigin ? 'Enter Town Hub' : 'Enter the Dungeon'}
              </button>
            )}
          </div>
        );
      })()}

      {snapshot?.status === 'exploring' && myChar && currentRoom && (
        <ExplorationController
          character={myChar}
          partyCharacters={Object.values(snapshot.characters)}
          room={currentRoom}
          dungeonGraph={snapshot.dungeonGraph}
          biome={snapshot.dungeonGraph?.biome}
          heroPositions={snapshot.heroPositions}
          voiceState={snapshot.explorationVoice}
          activeDilemma={snapshot.activeDilemma}
          storyState={snapshot.storyState}
          originStory={snapshot.originStory}
          serverTimeOffsetMs={serverOffsetMs}
          ambushPercent={Math.round(DIFFICULTY_CONFIGS[snapshot.difficulty].ambushChance * 100)}
          onVoteDilemma={(choiceId) => {
            socketRef.current?.emit(
              'explore:dilemma_vote',
              { roomCode: snapshot.roomCode, choiceId },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
                else showToast('Vote cast!');
              },
            );
          }}
          onExploreMove={(to) => {
            socketRef.current?.emit(
              'explore:move',
              { roomCode: snapshot.roomCode, to },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onInteractProp={(propId) => {
            socketRef.current?.emit(
              'explore:interact_prop',
              { roomCode: snapshot.roomCode, propId },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onDisarmTrap={() => {
            socketRef.current?.emit(
              'explore:disarm_trap',
              { roomCode: snapshot.roomCode },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onExamineLore={() => {
            socketRef.current?.emit(
              'explore:examine_lore',
              { roomCode: snapshot.roomCode },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onStartCombat={() => {
            socketRef.current?.emit(
              'explore:start_combat',
              { roomCode: snapshot.roomCode },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onStartVoice={() => {
            socketRef.current?.emit('explore:start_voice', { roomCode: snapshot.roomCode }, (res) => {
              if (!res.ok && res.error) showToast(res.error);
            });
          }}
          onCancelVoice={() => {
            socketRef.current?.emit('explore:cancel_voice', { roomCode: snapshot.roomCode });
          }}
          onCastRune={(abilityId, targetCharacterId, secondaryTargetCharacterId) => {
            socketRef.current?.emit(
              'explore:cast_rune',
              {
                roomCode: snapshot.roomCode,
                abilityId,
                targetCharacterId,
                secondaryTargetCharacterId,
              },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
                else showToast('Rune channeled!');
              },
            );
          }}
          onSubmitVoice={(audioBase64, mimeType) => {
            socketRef.current?.emit(
              'explore:submit_voice',
              { roomCode: snapshot.roomCode, audioBase64, mimeType },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onSubmitAction={(source, text) => {
            socketRef.current?.emit(
              'explore:submit_action',
              { roomCode: snapshot.roomCode, source, text },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onEnterDoor={(targetRoomId) => {
            socketRef.current?.emit(
              'explore:enter_door',
              { roomCode: snapshot.roomCode, targetRoomId },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onReact={() => {
            socketRef.current?.emit('explore:react', { roomCode: snapshot.roomCode }, (res) => {
              if (!res.ok && res.error) showToast(res.error);
            });
          }}
          onSubmitReactVoice={(audioBase64, mimeType) => {
            socketRef.current?.emit(
              'explore:submit_react_voice',
              { roomCode: snapshot.roomCode, audioBase64, mimeType },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onSubmitReactText={(text) => {
            socketRef.current?.emit(
              'explore:submit_react_text',
              { roomCode: snapshot.roomCode, text },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onRest={() => {
            socketRef.current?.emit('explore:rest', { roomCode: snapshot.roomCode }, (res) => {
              if (!res.ok && res.error) showToast(res.error);
            });
          }}
          onEquipItem={(equipmentId) => {
            socketRef.current?.emit(
              'explore:equip_item',
              { roomCode: snapshot.roomCode, equipmentId },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
                else showToast('Equipped!');
              },
            );
          }}
          onUnequipItem={(slot) => {
            socketRef.current?.emit(
              'explore:unequip_item',
              { roomCode: snapshot.roomCode, slot },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
                else showToast('Unequipped!');
              },
            );
          }}
          onUseItem={(itemId) => {
            socketRef.current?.emit(
              'explore:use_item',
              { roomCode: snapshot.roomCode, itemId },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
        />
      )}

      {snapshot?.status === 'combat' && myChar && currentRoom && snapshot.combat && (
        <CombatController
          character={myChar}
          room={currentRoom}
          biome={snapshot.dungeonGraph?.biome}
          combat={snapshot.combat}
          characters={snapshot.characters}
          needsPerkChoice={myPendingPerkLevels.length > 0}
          pendingPerkLevel={myPendingPerkLevels[0]}
          onMove={(to) => {
            socketRef.current?.emit('combat:move', { roomCode: snapshot.roomCode, to }, (res) => {
              if (!res.ok && res.error) showToast(res.error);
            });
          }}
          onAct={(action) => {
            socketRef.current?.emit(
              'combat:act',
              { roomCode: snapshot.roomCode, ...action },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onEndTurn={() => {
            socketRef.current?.emit('combat:end_turn', { roomCode: snapshot.roomCode }, (res) => {
              if (!res.ok && res.error) showToast(res.error);
            });
          }}
          onSelectPerk={(perkId) => {
            socketRef.current?.emit(
              'combat:select_perk',
              { roomCode: snapshot.roomCode, perkId },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onContinueExploring={() => {
            socketRef.current?.emit(
              'combat:continue_exploring',
              { roomCode: snapshot.roomCode },
              () => {},
            );
          }}
        />
      )}

      {snapshot?.status === 'town' && myChar && snapshot.town && (
        <TownHub
          character={myChar}
          partyCharacters={Object.values(snapshot.characters)}
          players={snapshot.players}
          town={snapshot.town}
          storyState={snapshot.storyState}
          originStory={snapshot.originStory}
          serverTimeOffsetMs={serverOffsetMs}
          isHost={isHost}
          isReady={Boolean(me?.ready)}
          hasPendingPerks={myPendingPerkLevels.length > 0}
          onInnRest={() => {
            socketRef.current?.emit('town:inn_rest', { roomCode: snapshot.roomCode }, (res) => {
              if (!res.ok && res.error) showToast(res.error);
              else showToast('Rested at the Inn (100% HP/MP)!');
            });
          }}
          onBuyItem={(listingId) => {
            socketRef.current?.emit(
              'town:buy_item',
              { roomCode: snapshot.roomCode, listingId },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
                else showToast('Purchased!');
              },
            );
          }}
          onSellItem={(itemId) => {
            socketRef.current?.emit(
              'town:sell_item',
              { roomCode: snapshot.roomCode, itemId },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
                else showToast('Sold!');
              },
            );
          }}
          onSelectQuest={(q) => {
            socketRef.current?.emit(
              'town:select_quest',
              { roomCode: snapshot.roomCode, ...q },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onSetReady={(ready) => {
            socketRef.current?.emit(
              'town:set_ready',
              { roomCode: snapshot.roomCode, ready },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onEmbark={() => {
            socketRef.current?.emit('town:embark', { roomCode: snapshot.roomCode }, (res) => {
              if (!res.ok && res.error) showToast(res.error);
            });
          }}
          onEquipItem={(equipmentId) => {
            socketRef.current?.emit(
              'explore:equip_item',
              { roomCode: snapshot.roomCode, equipmentId },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
                else showToast('Equipped!');
              },
            );
          }}
          onNpcTalkStart={(npcId) => {
            socketRef.current?.emit('town:npc_talk_start', { roomCode: snapshot.roomCode, npcId }, (res) => {
              if (!res.ok && res.error) showToast(res.error);
            });
          }}
          onNpcTalkSubmit={(data) => {
            socketRef.current?.emit(
              'town:npc_talk_submit',
              { roomCode: snapshot.roomCode, ...data },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onNpcReactStart={() => {
            socketRef.current?.emit('town:npc_react_start', { roomCode: snapshot.roomCode }, (res) => {
              if (!res.ok && res.error) showToast(res.error);
            });
          }}
          onNpcReactSubmit={(text) => {
            socketRef.current?.emit(
              'town:npc_react_submit',
              { roomCode: snapshot.roomCode, text },
              (res) => {
                if (!res.ok && res.error) showToast(res.error);
              },
            );
          }}
          onNpcClose={() => {
            socketRef.current?.emit('town:npc_close', { roomCode: snapshot.roomCode }, () => {});
          }}
        />
      )}

      {!wasKicked && !isLateJoinCreating && snapshot?.status === 'paused' && (
        <div className="card" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="badge gold" style={{ alignSelf: 'center' }}>PAUSED &amp; SAVED</div>
          <p className="small muted" style={{ margin: 0 }}>
            Your party progress is saved!
          </p>
          {isHost ? (
            <button
              className="gold"
              onClick={() =>
                socketRef.current?.emit(
                  'host:resume_session',
                  { roomCode: snapshot.roomCode },
                  (res) => {
                    if (!res.ok && res.error) showToast(res.error);
                    else showToast('Welcome back!');
                  },
                )
              }
            >
              Resume Session (with AI Recap)
            </button>
          ) : (
            <p className="small muted" style={{ margin: 0 }}>Waiting for Host to resume...</p>
          )}
        </div>
      )}

      {(snapshot?.status === 'victory' || snapshot?.status === 'wipe' || snapshot?.status === 'ended') && (
        <div className="card" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2
            style={{
              margin: 0,
              color:
                snapshot.status === 'victory'
                  ? 'var(--gold)'
                  : snapshot.status === 'wipe'
                    ? 'var(--danger)'
                    : 'var(--blood-bright)',
            }}
          >
            {snapshot.status === 'victory'
              ? 'Dungeon Conquered!'
              : snapshot.status === 'wipe'
                ? 'Party Wiped'
                : 'Session Ended'}
          </h2>
          {snapshot.status === 'ended' ? (
            <p className="muted small" style={{ margin: 0 }}>
              Thanks for playing Rune Masters! Scan a new TV room code whenever you&apos;re ready.
            </p>
          ) : isHost ? (
            <>
              {snapshot.status === 'victory' && (
                <button
                  className="gold"
                  onClick={() =>
                    socketRef.current?.emit(
                      'host:session_action',
                      { roomCode: snapshot.roomCode, action: 'visit_town' },
                      (res) => {
                        if (!res.ok && res.error) showToast(res.error);
                      },
                    )
                  }
                >
                  Visit Town Hub (Inn, Market &amp; Quests)
                </button>
              )}
              <button
                className={snapshot.status === 'victory' ? 'primary' : 'gold'}
                onClick={() =>
                  socketRef.current?.emit(
                    'host:session_action',
                    { roomCode: snapshot.roomCode, action: 'new_crawl' },
                    (res) => {
                      if (!res.ok && res.error) showToast(res.error);
                    },
                  )
                }
              >
                Start New Crawl (Keep Party Level)
              </button>
              <button
                className="primary"
                onClick={() =>
                  socketRef.current?.emit(
                    'host:session_action',
                    { roomCode: snapshot.roomCode, action: 'retry' },
                    (res) => {
                      if (!res.ok && res.error) showToast(res.error);
                    },
                  )
                }
              >
                Retry This Dungeon
              </button>
              <button
                onClick={() =>
                  socketRef.current?.emit(
                    'host:session_action',
                    { roomCode: snapshot.roomCode, action: 'end' },
                    (res) => {
                      if (!res.ok && res.error) showToast(res.error);
                    },
                  )
                }
              >
                End Session
              </button>
            </>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              Waiting for Host to choose New Crawl, Retry, or End.
            </p>
          )}
        </div>
      )}

      {/* Queued Multi-Perk Selector Modal (lobby drop-in, town, and exploration) */}
      {myChar &&
        myPendingPerkLevels.length > 0 &&
        snapshot?.status !== 'combat' && (
          <div className="modal-backdrop">
            <div className="modal-card">
              <div className="badge gold" style={{ alignSelf: 'center' }}>
                LEVEL {myPendingPerkLevels[0]} PERK ({myPendingPerkLevels.length} remaining)
              </div>
              <h3 style={{ margin: 0, textAlign: 'center' }}>Choose Your Perk</h3>
              {CLASS_DEFS[myChar.classId].perks
                .filter((p) => p.levelRequired === myPendingPerkLevels[0])
                .map((perk) => (
                  <button
                    key={perk.id}
                    className="primary"
                    style={{ textAlign: 'left' }}
                    onClick={() =>
                      socketRef.current?.emit(
                        'lobby:select_perk',
                        { roomCode: snapshot!.roomCode, perkId: perk.id },
                        (res) => {
                          if (!res.ok && res.error) showToast(res.error);
                          else showToast(`Selected ${perk.name}!`);
                        },
                      )
                    }
                  >
                    <div><strong>{perk.name}</strong></div>
                    <div className="small">{perk.description}</div>
                  </button>
                ))}
            </div>
          </div>
        )}

      {me &&
        !wasKicked &&
        !isLateJoinCreating &&
        snapshot &&
        (snapshot.status === 'origin' ||
          snapshot.status === 'town' ||
          snapshot.status === 'exploring' ||
          snapshot.status === 'combat') && (
          <div className="reaction-bar" aria-label="Couch reactions">
            {COUCH_REACTIONS.map((r) => {
              const onCooldown = reactionCooldownUntil > nowMs;
              return (
                <button
                  key={r.id}
                  type="button"
                  title={r.label}
                  aria-label={`React ${r.label}`}
                  disabled={onCooldown}
                  className="reaction-btn"
                  onClick={() => {
                    const until = Date.now() + 1500;
                    setNowMs(Date.now());
                    setReactionCooldownUntil(until);
                    socketRef.current?.emit(
                      'player:react',
                      { roomCode: snapshot.roomCode, reactionId: r.id },
                      (res) => {
                        if (!res.ok && res.error) showToast(res.error);
                      },
                    );
                  }}
                >
                  <span>{r.emoji}</span>
                </button>
              );
            })}
          </div>
        )}

      {showStatsModal && myChar && (
        <CharacterStatsModal
          character={myChar}
          combatUnit={snapshot?.combat?.units[`hero:${myChar.id}`]}
          onClose={() => setShowStatsModal(false)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
