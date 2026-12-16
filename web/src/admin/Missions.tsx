// Mission editor: quizzes, memory banquets and hunts.
import { useState } from 'react';
import type { Mission, QuizQuestion } from '../../../shared/types.ts';
import { Section, useGame } from './App.tsx';

export function Missions() {
  const { s, act } = useGame();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      {s.missions.map((m) => (
        <Section key={m.id} title={m.name} aside={<button className="btn small ghost" onClick={() => setOpen(open === m.id ? null : m.id)}>{open === m.id ? 'Close' : 'Edit'}</button>}>
          <p className="hint">{kindName(m)} · {m.coins} {m.coins === 1 ? "coin" : "coins"}{m.kind === "quiz" ? " a question" : m.kind === "memory" ? " an item" : ""} · {m.prize === 'none' ? 'no prize' : `wins the ${m.prize}`}{s.config.missionPlan.includes(m.id) ? ` · day ${s.config.missionPlan.indexOf(m.id) + 1}` : ''}</p>
          {open === m.id && <Editor m={m} onDone={() => setOpen(null)} />}
        </Section>
      ))}
      <button className="btn" onClick={() => act('POST', '/missions', { kind: 'quiz', name: 'New quiz', blurb: '', coins: 3, prize: 'none', seconds: 25, questions: [{ q: '', options: ['', '', '', ''], answer: 0 }] })}>
        Add a mission
      </button>
    </>
  );
}

const kindName = (m: Mission) => (m.kind === 'quiz' ? `Quiz, ${m.questions?.length ?? 0} questions` : m.kind === 'memory' ? `Memory, ${m.items?.length ?? 0} items` : 'Hunt');

function Editor({ m: start, onDone }: { m: Mission; onDone: () => void }) {
  const { act } = useGame();
  const [m, setM] = useState<Mission>(structuredClone(start));
  const set = (patch: Partial<Mission>) => setM({ ...m, ...patch });
  const setQ = (i: number, patch: Partial<QuizQuestion>) => set({ questions: m.questions!.map((q, j) => (j === i ? { ...q, ...patch } : q)) });
  const save = async () => { if (await act('PUT', `/missions/${m.id}`, m)) onDone(); };

  return (
    <div className="editor">
      <label className="field"><span>Name</span><input value={m.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label className="field"><span>Kind</span>
        <select value={m.kind} onChange={(e) => {
          const kind = e.target.value as Mission['kind'];
          set({ kind, questions: kind === 'quiz' ? (m.questions ?? [{ q: '', options: ['', '', '', ''], answer: 0 }]) : m.questions, items: kind === 'memory' ? (m.items ?? []) : m.items });
        }}>
          <option value="quiz">Quiz: the room answers together</option>
          <option value="memory">Memory: memorise a list, then write it down</option>
          <option value="hunt">Hunt: find something hidden in the room</option>
        </select>
      </label>
      <label className="field"><span>What the TV and host say</span><textarea rows={4} value={m.blurb} onChange={(e) => set({ blurb: e.target.value })} /></label>
      <div className="grid2">
        <label className="field"><span>{m.kind === 'quiz' ? 'Coins per right answer' : m.kind === 'memory' ? 'Coins per item' : 'Coins if found'}</span>
          <input type="number" min={0} value={m.coins} onChange={(e) => set({ coins: Number(e.target.value) })} /></label>
        <label className="field"><span>{m.kind === 'quiz' ? 'Seconds per question' : m.kind === 'memory' ? 'Seconds to memorise' : 'Seconds to search'}</span>
          <input type="number" min={5} value={m.seconds} onChange={(e) => set({ seconds: Number(e.target.value) })} /></label>
      </div>
      <label className="field"><span>Prize</span>
        <select value={m.prize} onChange={(e) => set({ prize: e.target.value as Mission['prize'] })}>
          <option value="none">None</option>
          <option value="shield">The Shield (safe from murder for one night)</option>
          <option value="dagger">The Dagger (double vote at the next round table)</option>
        </select>
      </label>

      {m.kind === 'quiz' && (
        <div className="questions">
          {m.questions!.map((q, i) => (
            <div key={i} className="question">
              <div className="card-head"><h3 className="sub">Question {i + 1}</h3>
                <button className="btn small ghost" onClick={() => set({ questions: m.questions!.filter((_, j) => j !== i) })}>Remove</button></div>
              <textarea rows={2} value={q.q} placeholder="The question" onChange={(e) => setQ(i, { q: e.target.value })} />
              {q.options.map((o, k) => (
                <label key={k} className="opt">
                  <input type="radio" name={`a-${i}`} checked={q.answer === k} onChange={() => setQ(i, { answer: k })} aria-label="Right answer" />
                  <input value={o} placeholder={`Answer ${'ABCD'[k]}`} onChange={(e) => setQ(i, { options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} />
                </label>
              ))}
              <p className="hint">Tick the right answer.</p>
            </div>
          ))}
          <button className="btn ghost" onClick={() => set({ questions: [...m.questions!, { q: '', options: ['', '', '', ''], answer: 0 }] })}>Add a question</button>
        </div>
      )}
      {m.kind === 'memory' && (
        <label className="field"><span>Items, one per line (up to 30; 15 fits the TV best)</span>
          <textarea rows={8} value={(m.items ?? []).join('\n')} onChange={(e) => set({ items: e.target.value.split('\n') })} /></label>
      )}
      <div className="row">
        <button className="btn primary" onClick={save}>Save</button>
        <button className="btn ghost" onClick={onDone}>Cancel</button>
        <button className="btn bad right" onClick={() => confirm(`Delete ${start.name}?`) && act('DELETE', `/missions/${m.id}`)}>Delete</button>
      </div>
    </div>
  );
}
