import { useEffect, useRef, useState } from 'react';
import { Engine } from '../game/engine';
import { hudStore, saveStore, settingsStore, useStore } from '../game/store';
import { sfx, unlockAudio } from '../game/audio';
import { Hud } from './Hud';
import { Menu } from './Menu';
import { GameOver } from './GameOver';
import { Pause } from './Pause';
import { Sheet, type SheetKind } from './Sheets';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const hud = useStore(hudStore);
  const [startupError, setStartupError] = useState('');

  useEffect(() => {
    if (!canvasRef.current) return;
    let e: Engine;
    try {
      e = new Engine(canvasRef.current);
    } catch (err) {
      console.error(err);
      setEngine(null);
      setStartupError(err instanceof Error && /creating WebGL context/i.test(err.message)
        ? 'The browser could not start WebGL 2. Check your graphics acceleration setting, then reload.'
        : 'The 3D scene could not start. Reload to try again.');
      return;
    }
    setStartupError('');
    setEngine(e);
    if (import.meta.env.DEV) (window as unknown as { __engine: Engine }).__engine = e;
    return () => e.dispose();
  }, []);

  const open = (k: SheetKind) => {
    unlockAudio();
    sfx.click();
    setSheet(k);
  };

  return (
    <div className={`app phase-${hud.phase}`}>
      <div className="stage">
        <canvas ref={canvasRef} className="stage__canvas" />
        <div className={`vignette ${hud.stumbled && hud.phase === 'playing' ? 'is-danger' : ''}`} aria-hidden="true" />
      </div>

      {startupError && !engine && (
        <div className="fatal">
          <h1>3D runner unavailable</h1>
          <p>{startupError}</p>
          <a href="/classic/">Play the 2D classic</a>
        </div>
      )}

      {engine && (
        <>
          {(hud.phase === 'playing' || hud.phase === 'countdown') && <Hud hud={hud} onPause={() => engine.pause()} />}
          {hud.phase === 'menu' && <Menu onPlay={(incident) => engine.start(incident)} onOpen={open} />}
          {hud.phase === 'paused' && (
            <Pause
              onResume={() => engine.resume()}
              onRestart={() => engine.start()}
              onMenu={() => engine.toMenu()}
              onSettings={() => open('settings')}
            />
          )}
          {hud.phase === 'over' && (
            <GameOver
              hud={hud}
              reviveCost={engine.reviveCost()}
              onRevive={() => engine.revive()}
              onRestart={() => engine.start()}
              onMenu={() => engine.toMenu()}
            />
          )}
          {sheet && (
            <Sheet
              kind={sheet}
              onClose={() => setSheet(null)}
              onSkin={(color) => engine.setSkin(color)}
            />
          )}
        </>
      )}
      <SettingsSync />
    </div>
  );
}

/** Keeps a couple of document-level flags in sync with settings. */
function SettingsSync() {
  const settings = useStore(settingsStore);
  const save = useStore(saveStore);
  useEffect(() => {
    document.documentElement.dataset.shake = settings.shake ? 'on' : 'off';
  }, [settings.shake]);
  useEffect(() => {
    document.title = save.best > 0 ? `Prod Is Down Runner · Best ${save.best.toLocaleString()}` : 'Prod Is Down Runner';
  }, [save.best]);
  return null;
}
