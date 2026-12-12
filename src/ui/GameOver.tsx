import { useEffect, useState } from 'react';
import { AI_REPLIES, BADGES } from '../game/data';
import { saveStore, useStore, type HudState } from '../game/store';
import { sfx } from '../game/audio';
import { Icon } from './icons';

export function GameOver(props: {
  hud: HudState;
  reviveCost: number;
  onRevive: () => boolean;
  onRestart: () => void;
  onMenu: () => void;
}) {
  const { hud } = props;
  const save = useStore(saveStore);
  const run = hud.lastRun;
  const [reply, setReply] = useState(0);
  const [typing, setTyping] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setTyping(true);
    const t = window.setTimeout(() => setTyping(false), 900);
    return () => window.clearTimeout(t);
  }, [reply]);

  if (!run) return null;
  if (hud.incident) return <div className="overlay overlay--over"><section className="card mission-result pop">
    <p className="eyebrow">CACHE CENTRAL · INCIDENT REPORT</p>
    <h2>{hud.recovered === 3 ? 'ALL SYSTEMS GREEN' : 'Shift interrupted'}</h2>
    <p>{hud.recovered} / 3 racks online · {Math.floor(run.time)} seconds</p>
    {hud.recovered !== 3 && <p>{hud.lastCause}</p>}
    <button className="btn btn--primary" onClick={props.onRestart}>Replay mission</button>
    <button className="btn btn--ghost" onClick={props.onMenu}>Main menu</button>
  </section></div>;
  const canRevive = save.bank >= props.reviveCost;

  const regen = () => {
    sfx.click();
    setReply((r) => Math.min(r + 1, AI_REPLIES.length - 1));
  };

  const copy = async () => {
    const text = [
      'INCIDENT REPORT · Prod Is Down Runner',
      `Score: ${hud.score.toLocaleString()} · Distance: ${Math.floor(run.distance).toLocaleString()} m · Coffee: ${run.coffees}`,
      hud.lastCause,
      `AI: "${AI_REPLIES[reply]}"`,
      'Play: https://prod-is-down.vercel.app',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard can be blocked; nothing else to do */
    }
  };

  return (
    <div className="overlay overlay--over">
      <div className="card card--report pop">
        <div className="report__head">
          <p className="eyebrow eyebrow--red">
            <span className="live-dot live-dot--red" /> POSTMORTEM
          </p>
          {hud.newBest && <span className="new-best">NEW BEST</span>}
        </div>
        <h2 className="report__score tabular">{hud.score.toLocaleString()}</h2>
        <p className="report__cause">{hud.lastCause}</p>

        <dl className="report__grid">
          <div>
            <dt>Distance</dt>
            <dd className="tabular">{Math.floor(run.distance).toLocaleString()} m</dd>
          </div>
          <div>
            <dt>Coffee</dt>
            <dd className="tabular">{run.coffees}</dd>
          </div>
          <div>
            <dt>Survived</dt>
            <dd className="tabular">{Math.floor(run.time)} s</dd>
          </div>
          <div>
            <dt>Near misses</dt>
            <dd className="tabular">{run.nearMisses}</dd>
          </div>
          <div>
            <dt>Pipelines ridden</dt>
            <dd className="tabular">{run.trainsRidden}</dd>
          </div>
          <div>
            <dt>Best</dt>
            <dd className="tabular">{save.best.toLocaleString()}</dd>
          </div>
        </dl>

        <div className="chat">
          <div className="chat__msg chat__msg--me">
            <span className="chat__who">you</span>
            <p>prod is down. please fix</p>
          </div>
          <div className="chat__msg chat__msg--ai">
            <span className="chat__who">
              <Icon name="bot" size={14} /> AI assistant
            </span>
            {typing ? (
              <span className="typing" aria-label="typing">
                <i />
                <i />
                <i />
              </span>
            ) : (
              <p>{AI_REPLIES[reply]}</p>
            )}
          </div>
          <div className="chat__tools">
            <button className="link-btn" onClick={regen} disabled={typing}>
              <Icon name="refresh" size={14} /> Regenerate
            </button>
            <button className="link-btn" onClick={copy}>
              <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Copied' : 'Copy incident report'}
            </button>
          </div>
        </div>

        {hud.newGoals.length > 0 && (
          <div className="new-badges">
            {hud.newGoals.map((t) => (
              <span className="badge-chip badge-chip--goal" key={t}>
                <Icon name="check" size={14} /> {t}
              </span>
            ))}
          </div>
        )}

        {hud.newBadges.length > 0 && (
          <div className="new-badges">
            {hud.newBadges.map((id) => {
              const b = BADGES.find((x) => x.id === id);
              return b ? (
                <span className="badge-chip" key={id}>
                  <Icon name="trophy" size={14} /> {b.name}
                </span>
              ) : null;
            })}
          </div>
        )}

        <div className="stack">
          <button
            className="btn btn--amber btn--lg"
            disabled={!canRevive}
            onClick={() => {
              sfx.click();
              props.onRevive();
            }}
          >
            <Icon name="rewind" /> Roll back and keep running
            <span className="btn__cost">
              <Icon name="coffee" size={14} /> {props.reviveCost}
            </span>
          </button>
          {!canRevive && <p className="tiny muted center">You have {save.bank} coffee in the bank. Rollbacks cost {props.reviveCost}.</p>}
          <div className="menu__row">
            <button
              className="btn btn--primary"
              onClick={() => {
                sfx.click();
                props.onRestart();
              }}
              autoFocus
            >
              <Icon name="restart" /> Run again
            </button>
            <button
              className="btn btn--ghost"
              onClick={() => {
                sfx.click();
                props.onMenu();
              }}
            >
              <Icon name="home" /> Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
