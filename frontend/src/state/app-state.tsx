import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { guideFromPlan, LESSONS, models, type Guide as GuideScript, type GuidePlan } from '@lcd/core';
import { api, type Me, type Quota } from '../api';
import { setUi } from './ui';
import { bring, holdLayout, releaseLayout } from './layout';
import { Simulator, type SimulatorState } from './simulator';

const MODEL_KEY = 'lcd-lab-model';
const savedModel = () => { try { return localStorage.getItem(MODEL_KEY) ?? ''; } catch { return ''; } };
const simulator = new Simulator(models.has(savedModel()) ? savedModel() : '16x2');

export function chooseModel(id: string): void {
  simulator.setModel(id);
  try { localStorage.setItem(MODEL_KEY, id); } catch { /* fine without it */ }
}

/** The simulator, and the parts of its state you name. Only a change to those redraws the caller. */
export function useSimulator<K extends keyof SimulatorState = never>(...keys: K[]): { sim: Simulator } & Pick<SimulatorState, K> {
  const last = useRef<Pick<SimulatorState, K> | null>(null);
  const read = () => {
    const state = simulator.getState();
    if (!last.current || keys.some((k) => last.current![k] !== state[k])) last.current = Object.fromEntries(keys.map((k) => [k, state[k]])) as Pick<SimulatorState, K>;
    return last.current;
  };
  return { sim: simulator, ...useSyncExternalStore(simulator.subscribe, read) };
}

// ---- Who is here, and their quota ----

interface Session { me: Me | null; offline: boolean; refresh(): Promise<void>; setQuota(quota: Quota): void }
const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [offline, setOffline] = useState(false);
  const refresh = useCallback(async () => {
    try { setMe(await api.me()); setOffline(false); } catch { setOffline(true); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const value = useMemo<Session>(() => ({ me, offline, refresh, setQuota: (quota) => setMe((m) => m && { ...m, quota }) }), [me, offline, refresh]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = use(SessionContext);
  if (!session) throw new Error('useSession needs SessionProvider');
  return session;
}

// ---- The lesson in progress ----

const DONE_KEY = 'lcd-lab-lessons';
const loadDone = (): string[] => { try { return JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]') as string[]; } catch { return []; } };

interface Guide {
  guide: GuideScript | null;
  stepIndex: number;
  /** The current step's goal has been met. */
  passed: boolean;
  completed: string[];
  /** A built-in lesson by id, or one the assistant wrote. */
  start(what: string | GuidePlan): void;
  /** The control the step asked for has been pressed. */
  pass(): void;
  next(): void;
  quit(): void;
}
const GuideContext = createContext<Guide | null>(null);

export function GuideProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<{ lesson: GuideScript; index: number; since: number } | null>(null);
  const [passed, setPassed] = useState(false);
  const [completed, setCompleted] = useState(loadDone);
  const { view, history } = useSimulator('view', 'history');

  // A guide may open or move panels. They go back where they were afterwards.
  useEffect(() => { if (!active) releaseLayout(); }, [active]);

  useEffect(() => {
    if (!active || passed) return;
    const latest = history[0];
    // Only what happened after this step appeared counts.
    if (active.lesson.steps[active.index]!.done?.(view, latest && latest.id > active.since ? latest : undefined)) setPassed(true);
  }, [view, history, active, passed]);

  const value = useMemo<Guide>(() => {
    const at = (lesson: GuideScript, index: number) => { setActive({ lesson, index, since: simulator.getState().history[0]?.id ?? 0 }); setPassed(false); };
    return {
      guide: active?.lesson ?? null, stepIndex: active?.index ?? 0, passed, completed,
      start(what) {
        // Show the explanations beside the pins, and give the pins their full room.
        setUi({ left: 'decode', logsOpen: false, slot: null, chat: false });
        holdLayout();
        bring('pins', 'explain');
        if (typeof what !== 'string') return at(guideFromPlan(what), 0);
        const lesson = LESSONS.find((l) => l.id === what);
        if (!lesson) return;
        if (simulator.getState().model.id !== '16x2') chooseModel('16x2');
        simulator.reset();
        if (lesson.setup) simulator.act(lesson.setup);
        simulator.setPins({ data: 0, rs: false, rw: false });
        at(lesson, 0);
      },
      pass: () => setPassed(true),
      next() {
        if (!active) return;
        if (active.index + 1 < active.lesson.steps.length) return at(active.lesson, active.index + 1);
        setActive(null);
        if (!LESSONS.some((l) => l.id === active.lesson.id)) return;
        setCompleted((before) => {
          const after = [...new Set([...before, active.lesson.id])];
          try { localStorage.setItem(DONE_KEY, JSON.stringify(after)); } catch { /* progress lasts for this visit */ }
          return after;
        });
      },
      quit: () => setActive(null),
    };
  }, [active, passed, completed]);
  return <GuideContext value={value}>{children}</GuideContext>;
}

export function useGuide(): Guide {
  const guide = use(GuideContext);
  if (!guide) throw new Error('useGuide needs GuideProvider');
  return guide;
}
