import { BADGES } from '../game/data';
import { saveStore, useStore } from '../game/store';
import { sfx, unlockAudio } from '../game/audio';
import { Icon } from './icons';
import type { SheetKind } from './Sheets';
import { Goals } from './Goals';

export function Menu({ onPlay, onOpen }: { onPlay: (incident: boolean) => void; onOpen: (k: SheetKind) => void }) {
  const save = useStore(saveStore);
  const play = (incident: boolean) => {
    unlockAudio();
    sfx.click();
    onPlay(incident);
  };
  return (
    <div className="menu">
      <header className="menu__brand enter" style={{ ['--i' as string]: 0 }}>
        <span className="menu__kicker">
          <span className="live-dot" /> INCIDENT #{(4041 + save.runs).toString()} · NIGHT SERVICE
        </span>
        <h1 className="title" data-text="PROD IS DOWN">
          PROD IS DOWN
        </h1>
        <p className="menu__lede">
          Three racks offline. Follow your pager through Cache Central to bring them back online in a one-minute shift.
        </p>
      </header>

      <div className="menu__actions enter" style={{ ['--i' as string]: 1 }}>
        <button className="btn btn--primary btn--xl" onClick={() => play(true)} autoFocus>
          <Icon name="play" size={22} />
          Recover Cache Central
        </button>
        <button className="btn btn--ghost endless" onClick={() => play(false)}>Endless Run →</button>
        <div className="menu__row">
          <button className="btn btn--ghost" onClick={() => onOpen('wardrobe')}>
            <Icon name="shirt" /> Wardrobe
          </button>
          <button className="btn btn--ghost" onClick={() => onOpen('badges')}>
            <Icon name="trophy" /> Badges <span className="count tabular">{save.badges.length}/{BADGES.length}</span>
          </button>
          <button className="btn btn--ghost btn--square" onClick={() => onOpen('settings')} aria-label="Settings">
            <Icon name="gear" />
          </button>
        </div>
      </div>

      <dl className="menu__stats enter" style={{ ['--i' as string]: 2 }}>
        <div>
          <dt>Best score</dt>
          <dd className="tabular">{save.best.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Best run</dt>
          <dd className="tabular">{save.bestDistance.toLocaleString()} m</dd>
        </div>
        <div>
          <dt>Coffee bank</dt>
          <dd className="tabular coffee-text">
            <Icon name="coffee" size={16} /> {save.bank.toLocaleString()}
          </dd>
        </div>
      </dl>

      <div className="enter" style={{ ['--i' as string]: 3 }}>
        <Goals />
      </div>

      <div className="controls enter" style={{ ['--i' as string]: 4 }}>
        <div className="controls__group">
          <Icon name="keyboard" size={18} />
          <span>
            <kbd>←</kbd>
            <kbd>→</kbd> lane · <kbd>↑</kbd> jump · <kbd>↓</kbd> slide · <kbd>P</kbd> pause · <kbd>M</kbd> mute
          </span>
        </div>
        <div className="controls__group">
          <Icon name="hand" size={18} />
          <span>Swipe left, right, up or down</span>
        </div>
        <a className="controls__group classic-link" href="/classic/">
          Play the 2D classic
        </a>
        <a className="controls__group classic-link" href="https://icons8.com/" target="_blank" rel="noreferrer">Icons by Icons8</a>
      </div>
    </div>
  );
}
