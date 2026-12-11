import { useEffect, useState } from 'react';
import { BADGES } from '../game/data';
import { resetSave, saveStore, settingsStore, useStore, type Settings } from '../game/store';
import { SKINS } from '../game/skins';
import { sfx } from '../game/audio';
import { Icon } from './icons';

export type SheetKind = 'settings' | 'badges' | 'wardrobe';

const TITLES: Record<SheetKind, string> = { settings: 'Settings', badges: 'Badges', wardrobe: 'Wardrobe' };

export function Sheet({ kind, onClose, onSkin }: { kind: SheetKind; onClose: () => void; onSkin: (color: string) => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div className="overlay overlay--sheet" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="sheet slide-up" role="dialog" aria-modal="true" aria-label={TITLES[kind]}>
        <header className="sheet__head">
          <h2>{TITLES[kind]}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close" autoFocus>
            <Icon name="close" />
          </button>
        </header>
        <div className="sheet__body">
          {kind === 'settings' && <SettingsPanel />}
          {kind === 'badges' && <BadgesPanel />}
          {kind === 'wardrobe' && <WardrobePanel onSkin={onSkin} />}
        </div>
      </section>
    </div>
  );
}

function SettingsPanel() {
  const s = useStore(settingsStore);
  const [armed, setArmed] = useState(false);
  const set = (patch: Partial<Settings>) => settingsStore.set(patch);
  return (
    <div className="form">
      <label className="field">
        <span>Music</span>
        <input type="range" min={0} max={1} step={0.05} value={s.music} onChange={(e) => set({ music: Number(e.target.value) })} />
        <output className="tabular">{Math.round(s.music * 100)}</output>
      </label>
      <label className="field">
        <span>Sound effects</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={s.sfx}
          onChange={(e) => set({ sfx: Number(e.target.value) })}
          onPointerUp={() => sfx.coffee(3)}
        />
        <output className="tabular">{Math.round(s.sfx * 100)}</output>
      </label>
      <div className="field">
        <span>Graphics</span>
        <div className="segmented" role="radiogroup" aria-label="Graphics quality">
          {(['auto', 'high', 'low'] as const).map((q) => (
            <button key={q} role="radio" aria-checked={s.quality === q} className={s.quality === q ? 'is-on' : ''} onClick={() => set({ quality: q })}>
              {q === 'auto' ? 'Auto' : q === 'high' ? 'High (glow)' : 'Fast'}
            </button>
          ))}
        </div>
      </div>
      <label className="field field--toggle">
        <span>Screen shake and vibration</span>
        <input type="checkbox" className="toggle" checked={s.shake} onChange={(e) => set({ shake: e.target.checked })} />
      </label>
      <hr />
      <button
        className={`btn ${armed ? 'btn--danger' : 'btn--ghost'}`}
        onClick={() => {
          if (!armed) {
            setArmed(true);
            window.setTimeout(() => setArmed(false), 3000);
            return;
          }
          resetSave();
          setArmed(false);
        }}
      >
        {armed ? 'Tap again to reset best score and badges' : 'Reset best score and badges'}
      </button>
      <p className="tiny muted">Your coffee bank and wardrobe are kept.</p>
    </div>
  );
}

function BadgesPanel() {
  const save = useStore(saveStore);
  const have = new Set(save.badges);
  return (
    <>
      <p className="muted">
        {have.size} of {BADGES.length} unlocked. Badges are saved in this browser.
      </p>
      <ul className="badge-grid">
        {BADGES.map((b) => {
          const on = have.has(b.id);
          return (
            <li key={b.id} className={`badge-card ${on ? 'is-on' : ''}`}>
              <span className="badge-card__icon">
                <Icon name={on ? 'trophy' : 'lock'} size={20} />
              </span>
              <span>
                <b>{b.name}</b>
                <small>{b.desc}</small>
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function WardrobePanel({ onSkin }: { onSkin: (color: string) => void }) {
  const save = useStore(saveStore);
  const choose = (id: string) => {
    const skin = SKINS.find((s) => s.id === id)!;
    const owned = save.ownedSkins.includes(id);
    if (!owned) {
      if (save.bank < skin.cost) return;
      saveStore.set({ bank: save.bank - skin.cost, ownedSkins: [...save.ownedSkins, id], skin: id });
      sfx.power();
    } else {
      saveStore.set({ skin: id });
      sfx.click();
    }
    onSkin(skin.color);
  };
  return (
    <>
      <p className="muted coffee-text">
        <Icon name="coffee" size={16} /> {save.bank.toLocaleString()} coffee in the bank. Earn more by running.
      </p>
      <ul className="skin-grid">
        {SKINS.map((s) => {
          const owned = save.ownedSkins.includes(s.id);
          const active = save.skin === s.id;
          const afford = save.bank >= s.cost;
          return (
            <li key={s.id}>
              <button
                className={`skin ${active ? 'is-active' : ''} ${!owned && !afford ? 'is-locked' : ''}`}
                onClick={() => choose(s.id)}
                disabled={!owned && !afford}
                aria-pressed={active}
              >
                <span className="skin__swatch" style={{ background: s.color }}>
                  <span className="skin__hood" />
                </span>
                <span className="skin__name">{s.name}</span>
                <span className="skin__meta">
                  {active ? (
                    <>
                      <Icon name="check" size={14} /> Wearing
                    </>
                  ) : owned ? (
                    'Owned'
                  ) : (
                    <>
                      <Icon name="coffee" size={14} /> {s.cost.toLocaleString()}
                    </>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
