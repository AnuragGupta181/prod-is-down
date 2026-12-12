import { RACKS } from '../game/incident';
import { LEVELS, POWERS, type PowerKind } from '../game/data';
import { settingsStore, useStore, type HudState } from '../game/store';
import { Icon } from './icons';

export function Hud({ hud, onPause }: { hud: HudState; onPause: () => void }) {
  const level = LEVELS[hud.levelIndex];
  const powers = Object.entries(hud.powers) as [PowerKind, number][];
  const settings = useStore(settingsStore);
  return (
    <div className="hud" style={{ ['--sev' as string]: level.color }}>
      <div className="hud__top">
        <div className="hud__score">
          <span className="hud__label">SCORE</span>
          <span className="hud__value tabular">{hud.score.toLocaleString()}</span>
          <span className="hud__sub tabular">{hud.distance.toLocaleString()} m</span>
        </div>

        <div className="hud__center">
          <span className="sev-chip">
            <span className="sev-chip__dot" />
            {level.name}
          </span>
          <span className="hud__status">{hud.status}</span>
        </div>

        <div className="hud__right">
          <div className="pill pill--coffee">
            <Icon name="coffee" size={18} />
            <span className="tabular">{hud.coffees}</span>
          </div>
          <div className={`pill pill--mult ${hud.multiplier > 1 ? 'is-hot' : ''}`}>
            x<span className="tabular">{hud.multiplier}</span>
          </div>
          <button
            className="icon-btn"
            onClick={() => settingsStore.set({ muted: !settings.muted })}
            aria-label={settings.muted ? 'Unmute' : 'Mute'}
            aria-pressed={settings.muted}
          >
            <Icon name={settings.muted ? 'mute' : 'volume'} size={18} />
          </button>
          <button className="icon-btn" onClick={onPause} aria-label="Pause">
            <Icon name="pause" size={18} />
          </button>
        </div>
      </div>

      {hud.incident && RACKS[hud.recovered] && <div className="pager-panel">
        <span className="pager-face" aria-hidden="true">{hud.pagerFace}</span>
        <div><b>PAGER · {hud.recovered}/3 ONLINE</b>{RACKS[hud.recovered].cue} · {Math.max(0,RACKS[hud.recovered].distance-hud.distance)} m</div>
      </div>}
      {hud.combo > 1 && (
        <div className="combo" key={hud.combo}>
          COFFEE STREAK <b>x{hud.combo}</b>
        </div>
      )}

      <div className="powers">
        {powers.map(([k, left]) => {
          const info = POWERS[k];
          return (
            <div className="power" key={k} style={{ ['--c' as string]: info.color }}>
              <span className="power__name">{info.short}</span>
              <span className="power__bar">
                <span style={{ transform: `scaleX(${Math.max(0, left / info.duration)})` }} />
              </span>
            </div>
          );
        })}
      </div>

      <div className="toasts" aria-live="polite">
        {hud.toasts.map((t) => (
          <div className={`toast toast--${t.kind}`} key={t.id}>
            {t.text}
          </div>
        ))}
      </div>

      {hud.stumbled && hud.phase === 'playing' && <div className="danger-tag">FIRE CLOSE BEHIND · DON'T TRIP AGAIN</div>}

      {hud.hint && hud.phase === 'playing' && (
        <div className="hint" key={hud.hint}>
          {hud.hint}
        </div>
      )}

      {hud.phase === 'countdown' && hud.countdown > 0 && (
        <div className="countdown" key={hud.countdown}>
          {hud.countdown}
        </div>
      )}
    </div>
  );
}
