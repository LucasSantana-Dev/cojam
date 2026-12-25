'use client';

// "Ouvindo agora": the room itself, standing in front of the stage. Every member
// is a full-body character (guests have no photos) with a name plate that also
// carries the service badge, the one place a brand colour is allowed. Only the
// first ones that fit are drawn; "+N" is always in view and opens the full,
// sideways-scrolling row, so nobody is out of reach of a report or a removal.
//
// Host moderation lives here too (it used to be the header presence bar): any
// member can report another member, the host can remove one. The server
// re-checks both.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { requestWatch, useLiveBroadcaster } from '@/lib/screenShareLive';
import { useStore, useMyUserId, claimHost, kickMember, setRoomAdmin, transferHost, rpcErrorMessage } from '@/lib/realtime';
import { useDialogFocus } from './useDialogFocus';
import { useRuntimeFeatures } from '@/lib/useRuntimeFeatures';
import { memberLabel } from '@/lib/nameSuffix';
import { ServiceBadge } from '@/app/components/ServiceBadge';
import { memberCharacter } from '@/lib/characters';
import { usePlayerBottom } from '@/lib/usePlayerBottom';
import { CharacterSprite, type Pose } from './CharacterSprite';
import { useReportDialog } from '@/app/components/useReportDialog';

// Until the row is measured (server render, a hidden tab), draw this many.
const FALLBACK_VISIBLE = 6;
// Room for the "+N" button beside the row.
const MORE_PX = 52;

const PLATFORM_LABEL = { spotify: 'Spotify', youtube: 'YouTube' } as const;

interface ListenersStageProps {
  roomId: string;
  // Host moderation affordance (#181): the host or owner sees a remove control
  // per member (never on themselves) and the role menu. Admins do not.
  canModerate?: boolean;
  // Server-stamped admin ids and room owner; admins get a chip by the name.
  admins?: readonly string[];
  ownerUserId?: string;
  // Transport is playing: some of the crowd raise their arms or dance.
  running: boolean;
  // Server-stamped host id (room auth); the host gets a crown by the name.
  hostUserId?: string;
  // Pre-join preview: the row only, no report or remove controls.
  readOnly?: boolean;
}

// Who strikes a pose while the music plays: a fixed pattern, so nobody changes
// at random. The art is a still, there is no animation at rest.
function poseAt(i: number, running: boolean): Pose {
  if (!running) return 'front';
  if (i % 5 === 1) return 'up';
  return i % 5 === 4 ? 'dance' : 'front';
}

function Crown() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" />
    </svg>
  );
}

type RoleMember = { userId?: string; name: string };

// Confirm dialog for handing the host role to someone else. The owner (or the
// new host) can take it back, so the copy says it is recoverable.
function TransferDialog({ target, onCancel, onConfirm, busy }: { target: RoleMember; onCancel: () => void; onConfirm: () => void; busy: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(true, onCancel, ref);
  usePlayerBottom(true);
  return (
    <div className="r4-ls__scrim">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="r4-transfer-h" className="r4-ls__dialog">
        <h3 id="r4-transfer-h" className="r4-h2">Passar o anfitrião para {target.name}?</h3>
        <p className="r4-ls__dialog-text">
          {target.name} passa a ser o anfitrião da sala. O dono da sala pode retomar o posto a qualquer momento.
        </p>
        <div className="r4-ls__dialog-actions">
          <button type="button" className="r4-ghost r4-ls__dialog-btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="btn-primary r4-ls__dialog-btn" onClick={onConfirm} disabled={busy}>
            Passar anfitrião
          </button>
        </div>
      </div>
    </div>
  );
}

export function ListenersStage({ roomId, canModerate = false, running, hostUserId, admins, ownerUserId, readOnly = false }: ListenersStageProps) {
  const canControl = canModerate;
  const myUserId = useMyUserId();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [transferTo, setTransferTo] = useState<RoleMember | null>(null);
  const [busy, setBusy] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [kickError, setKickError] = useState<string | null>(null);
  const f = useRuntimeFeatures();
  const report = useReportDialog();
  const members = useStore((s) => s.members);
  const nameSuffixes = useStore((s) => s.nameSuffixes);
  const myClientId = useStore((s) => s.clientId);
  const liveId = useLiveBroadcaster();
  const sectionRef = useRef<HTMLElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const claimRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [menuX, setMenuX] = useState(0);

  // Presence entries are per connection (#165): no name dedupe.
  const [expanded, setExpanded] = useState(false);
  const [capacity, setCapacity] = useState(FALLBACK_VISIBLE);
  const total = members.length;
  const rendered = f.presence && total > 0;
  const canClaim = Boolean(myUserId && ownerUserId === myUserId && hostUserId && hostUserId !== myUserId);

  // How many people fit side by side: the section's width over the narrowest
  // place the CSS allows (min-width of an item). The section is measured, not
  // the row, because the row shrinks when "+N" shows up.
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section || !rendered || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const item = section.querySelector<HTMLElement>('.r4-ls__item');
      const min = item ? parseFloat(getComputedStyle(item).minWidth) : 0;
      const box = getComputedStyle(section);
      const width =
        section.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight) - (claimRef.current?.offsetWidth ?? 0);
      if (!(min > 0) || width <= 0) return;
      const all = Math.floor(width / min);
      setCapacity(total <= all ? total : Math.max(1, Math.floor((width - MORE_PX) / min)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(section);
    return () => ro.disconnect();
  }, [rendered, total, canClaim]);

  // The menu takes focus when it opens and gives it back on Escape.
  useEffect(() => {
    if (!menuFor) return;
    menuRef.current?.querySelector('button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuFor(null);
      menuTriggerRef.current?.focus();
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !menuTriggerRef.current?.contains(t)) setMenuFor(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [menuFor]);

  const isMine = (m: { clientId: string; clientIds?: string[] }) => (m.clientIds ?? [m.clientId]).includes(myClientId);
  const hiddenCount = Math.max(0, total - capacity);
  const open = expanded && hiddenCount > 0;
  // You are always among the ones drawn, whatever order you arrived in.
  let visible = open ? members : members.slice(0, capacity);
  const me = members.find(isMine);
  if (me && !visible.includes(me)) visible = [...visible.slice(0, -1), me];
  const alone = total < 2;

  // Nothing to show when presence is disabled or nobody is connected
  if (!f.presence || members.length === 0) return null;

  const handleKick = (member: { clientId: string; clientIds?: string[]; name: string }) => {
    // One person can hold several connections; room.kick takes one clientId.
    // A ghost connection answers "not in this room": tell the host only if every
    // call failed. Shown at the panel level: the kick button lives outside the
    // role menu, and guests have no menu at all.
    setKickError(null);
    Promise.allSettled((member.clientIds ?? [member.clientId]).map((id) => kickMember(roomId, id))).then((results) => {
      const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (failed.length === results.length) {
        setKickError(rpcErrorMessage(failed[0].reason, 'Não foi possível remover da sala.'));
      }
    });
  };

  const runRole = async (fn: () => Promise<void>) => {
    setBusy(true);
    setRoleError(null);
    try {
      await fn();
      setMenuFor(null);
      setTransferTo(null);
    } catch (e) {
      setRoleError(rpcErrorMessage(e, 'Não foi possível mudar o papel.'));
    } finally {
      setBusy(false);
    }
  };

  // "em sintonia" sits by this client's own character: drift correction is what
  // keeps this client in step with the room (no per-member sync data exists).
  const tuned = running && !alone;
  const menuMember = menuFor ? members.find((m) => (m.userId ?? m.clientId) === menuFor) : undefined;
  const menuLabel = menuMember ? memberLabel(menuMember, nameSuffixes) : '';
  const menuIsAdmin = Boolean(menuMember?.userId && admins?.includes(menuMember.userId));

  return (
    <section ref={sectionRef} className="r4-listeners" aria-labelledby="r4-listeners-h">
      <h2 id="r4-listeners-h" className="sr-only">Ouvindo agora</h2>
      <span className="sr-only">{total === 1 ? '1 ouvindo' : `${total} ouvindo`}</span>
      {canClaim && (
        <button
          ref={claimRef}
          type="button"
          className="r4-ghost r4-ls__claim"
          disabled={busy}
          onClick={() => runRole(() => claimHost(roomId))}
        >
          Retomar anfitrião
        </button>
      )}
      {kickError && (
        <p role="alert" className="r4-ls__menu-err r4-ls__alert">
          {kickError}
        </p>
      )}

      <div ref={boxRef} className={`r4-ls${running ? ' is-running' : ''}${open ? ' is-open' : ''}`} role="group" aria-label="Quem está ouvindo">
        {visible.map((member, i) => {
          const label = memberLabel(member, nameSuffixes);
          const isHost = Boolean(hostUserId && member.userId && member.userId === hostUserId);
          const mine = isMine(member);
          const isAdmin = Boolean(member.userId && admins?.includes(member.userId));
          const isOwner = Boolean(ownerUserId && member.userId === ownerUserId);
          const manageable = !readOnly && canControl && !mine && Boolean(member.userId) && !isOwner && member.userId !== myUserId;
          const menuKey = member.userId ?? member.clientId;
          const isLive = Boolean(liveId && (member.clientIds ?? [member.clientId]).includes(liveId));
          const characterId = memberCharacter(member);
          return (
            <div key={menuKey} className="r4-ls__item">
              <div className="r4-ls__member" data-me={mine || undefined} data-character={characterId}>
                <div className="r4-ls__tag">
                  <div className="r4-ls__name">
                    {isHost && (
                      <span className="r4-ls__crown" role="img" aria-label="Anfitrião">
                        <Crown />
                      </span>
                    )}
                    <span className="r4-ls__name-text" title={label} tabIndex={0}>
                      {mine ? (
                        <>
                          <span aria-hidden="true">Você</span>
                          <span className="sr-only">{label} (você)</span>
                        </>
                      ) : (
                        label
                      )}
                    </span>
                  </div>
                  {member.platform && (
                    <span className="r4-ls__badge">
                      <ServiceBadge source={member.platform} size="md" />
                      <span className="sr-only">({PLATFORM_LABEL[member.platform]})</span>
                    </span>
                  )}
                  <span className="r4-ls__full" aria-hidden="true">{label}</span>
                </div>
                {/* A tap on the person focuses their name, which shows their actions on touch. */}
                <div
                  className="r4-ls__body"
                  onClick={(e) => e.currentTarget.parentElement?.querySelector<HTMLElement>('.r4-ls__name-text')?.focus()}
                >
                  <CharacterSprite characterId={characterId} pose={poseAt(i, running)} initial={member.name.charAt(0).toUpperCase()} />
                  <div className="r4-ls__plates">
                    {isLive &&
                      (mine || readOnly ? (
                        <span className="r4-ls__plate r4-ls__live" data-testid="listener-live">
                          ao vivo
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="r4-ls__plate r4-ls__live"
                          data-testid="listener-live"
                          aria-label={`${label} está ao vivo: ver a tela`}
                          title="Assistir a tela"
                          onClick={requestWatch}
                        >
                          ao vivo
                        </button>
                      ))}
                    {isAdmin && <span className="r4-ls__plate r4-ls__admin">admin</span>}
                    {tuned && (me ? mine : i === 0) && (
                      <span className="r4-ls__plate r4-ls__tuned" aria-hidden="true">
                        em sintonia
                      </span>
                    )}
                  </div>
                </div>
                {!readOnly && !mine && (
                  <div className="r4-ls__tools">
                    {manageable && (
                      <button
                        type="button"
                        className="r4-ls__roles-btn"
                        aria-expanded={menuFor === menuKey}
                        aria-label={`Papéis de ${label}`}
                        onClick={(e) => {
                          const btn = e.currentTarget.getBoundingClientRect();
                          menuTriggerRef.current = e.currentTarget;
                          setMenuX(btn.left + btn.width / 2 - (sectionRef.current?.getBoundingClientRect().left ?? 0));
                          setRoleError(null);
                          setMenuFor((cur) => (cur === menuKey ? null : menuKey));
                        }}
                      >
                        Papéis
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        report.open({ roomId, kind: 'member', subjectId: member.clientId, subjectLabel: label })
                      }
                      aria-label={`Denunciar ${label}`}
                      className="report-user-btn"
                    >
                      <span aria-hidden="true">⚑</span>
                    </button>
                    {canControl && !isOwner && (
                      <button
                        type="button"
                        onClick={() => handleKick(member)}
                        title={`Remover ${label} da sala`}
                        aria-label={`Remover ${label} da sala`}
                        className="r4-ls__kick"
                      >
                        <span aria-hidden="true">×</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => {
            setExpanded((e) => !e);
            boxRef.current?.scrollTo?.({ left: 0 });
          }}
          className="r4-ls__more"
          title={open ? 'Mostrar menos gente' : 'Mostrar todo mundo'}
          aria-expanded={open}
        >
          {open ? '−' : `+${hiddenCount}`}
          <span className="sr-only">{open ? ' mostrar menos gente' : ' pessoas, mostrar todo mundo'}</span>
        </button>
      )}
      {menuMember && (
        <div ref={menuRef} className="r4-ls__menu" role="group" aria-label={`Ações para ${menuLabel}`} style={{ ['--x' as string]: `${Math.round(menuX)}px` }}>
          <p className="r4-ls__menu-who" aria-hidden="true">{menuLabel}</p>
          <button
            type="button"
            className="r4-ghost r4-ls__menu-btn"
            disabled={busy}
            onClick={() => runRole(() => setRoomAdmin(roomId, menuMember.userId!, !menuIsAdmin))}
          >
            {menuIsAdmin ? 'Remover admin' : 'Tornar admin'}
          </button>
          <button
            type="button"
            className="r4-ghost r4-ls__menu-btn"
            disabled={busy || menuMember.userId === hostUserId}
            onClick={() => {
              setMenuFor(null);
              setTransferTo({ userId: menuMember.userId, name: menuLabel });
            }}
          >
            Passar anfitrião
          </button>
          {roleError && (
            <p role="alert" className="r4-ls__menu-err">
              {roleError}
            </p>
          )}
        </div>
      )}
      {report.dialog}
      {transferTo && (
        <TransferDialog
          target={transferTo}
          busy={busy}
          onCancel={() => setTransferTo(null)}
          onConfirm={() => runRole(() => transferHost(roomId, transferTo.userId!))}
        />
      )}
    </section>
  );
}
