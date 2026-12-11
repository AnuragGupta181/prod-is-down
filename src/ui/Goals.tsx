import { goalsFor, goalState } from '../game/goals';
import { saveStore, useStore } from '../game/store';
import { Icon } from './icons';

/** Today's three on-call goals with progress. */
export function Goals() {
  useStore(saveStore); // re-render when progress changes
  const state = goalState();
  const goals = goalsFor(state.date);
  const doneCount = goals.filter((g) => state.done.includes(g.id)).length;
  return (
    <section className="goals" aria-label="Today's goals">
      <header className="goals__head">
        <span>TODAY'S ON-CALL CHECKLIST</span>
        <span className="tabular">
          {doneCount}/{goals.length}
        </span>
      </header>
      <ul>
        {goals.map((g) => {
          const done = state.done.includes(g.id);
          const v = Math.min(g.target, Math.floor(state.progress[g.id] ?? 0));
          return (
            <li key={g.id} className={done ? 'is-done' : ''}>
              <span className="goals__check">{done ? <Icon name="check" size={14} /> : null}</span>
              <span className="goals__text">
                {g.text}
                <span className="goals__bar">
                  <span style={{ transform: `scaleX(${v / g.target})` }} />
                </span>
              </span>
              <span className="goals__reward tabular">
                {done ? (
                  'Done'
                ) : (
                  <>
                    <Icon name="coffee" size={13} /> {g.reward}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
