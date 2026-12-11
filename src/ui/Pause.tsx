import { Icon } from './icons';
import { sfx } from '../game/audio';

export function Pause(props: { onResume: () => void; onRestart: () => void; onMenu: () => void; onSettings: () => void }) {
  const click = (fn: () => void) => () => {
    sfx.click();
    fn();
  };
  return (
    <div className="overlay">
      <div className="card card--narrow pop">
        <p className="eyebrow">PAUSED</p>
        <h2 className="card__title">Incident on hold</h2>
        <p className="muted">Production is still down. It will wait for you.</p>
        <div className="stack">
          <button className="btn btn--primary btn--lg" onClick={click(props.onResume)} autoFocus>
            <Icon name="play" /> Resume
          </button>
          <button className="btn btn--ghost" onClick={click(props.onRestart)}>
            <Icon name="restart" /> Restart run
          </button>
          <div className="menu__row">
            <button className="btn btn--ghost" onClick={click(props.onSettings)}>
              <Icon name="gear" /> Settings
            </button>
            <button className="btn btn--ghost" onClick={click(props.onMenu)}>
              <Icon name="home" /> Main menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
