// Types for the vendored demo-kit.js v0.1.0 (canonical copy: portfolio/demo-kit/demo-kit.js). The .js file sets window.DemoKit.
export {};
export type DkState = 'idle' | 'playing' | 'paused' | 'gated' | 'done';
export interface DkStep { ms?: number; label?: string; gate?: boolean }
export interface DkPlayer {
  readonly state: DkState; readonly index: number; readonly length: number;
  reducedMotion(): boolean; play(): void; pause(): void; toggle(): void; step(): void; resume(): void; reset(): void; setSpeed(x: number): void;
  _sync?: (s: DkState) => void;
}
export interface DkKit {
  version: string;
  player(o: { steps: DkStep[]; render: (i: number, s: DkStep, o: { instant: boolean }) => void; reset?: () => void; live?: HTMLElement | null; onState?: (s: DkState) => void; resetLabel?: string; speed?: number; instant?: boolean }): DkPlayer;
  bind(p: Pick<DkPlayer, 'toggle' | 'reset' | 'step'> & { _sync?: (s: DkState) => void }, b: { root?: HTMLElement | null; play?: HTMLElement | null; reset?: HTMLElement | null; step?: HTMLElement | null; playLabel?: string; pauseLabel?: string; againLabel?: string; onState?: (s: DkState) => void }): (s: DkState) => void;
}
declare global { interface Window { DemoKit?: DkKit } }
