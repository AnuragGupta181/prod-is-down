import { BADGES } from '../game/data';
import { saveStore, useStore } from '../game/store';
import { sfx, unlockAudio } from '../game/audio';
import { Icon } from './icons';
import type { SheetKind } from './Sheets';
import { Goals } from './Goals';

export function Menu({ onPlay, onOpen }: { onPlay: () => void; onOpen: (k: SheetKind) => void }) {
  const save = useStore(saveStore);
  const play = () => {
    unlockAudio();
    sfx.click();
    onPlay();
  };
  return (
    <div className="menu">
      <header className="menu__brand enter" style={{ ['--i' as string]: 0 }}>
        <span className="menu__kicker">
          <span className="live-dot" /> INCIDENT #{(4041 + save.runs).toString()} · SEV-3 · ONGOING
        </span>
        <h1 className="title" data-text="PROD IS DOWN">
          PROD IS DOWN
        </h1>
        <p className="menu__lede">
          The server hall is on fire. You asked the AI for help and it said <em>“You’re absolutely right!”</em>. Then it
          changed nothing. Run.
        </p>
      </header>

      <div className="menu__actions enter" style={{ ['--i' as string]: 1 }}>
        <button className="btn btn--primary btn--xl" onClick={play} autoFocus>
          <Icon name="play" size={22} />
          Start on-call shift
        </button>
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
      </div>
    </div>
  );
}
