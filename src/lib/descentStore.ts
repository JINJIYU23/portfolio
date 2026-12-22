import { useSyncExternalStore } from "react";

/**
 * 정주가 줄을 타고 내려오는 진행 상황. Climber가 쓰고, Experience 타임라인과 사원증이 읽는다.
 * 스크롤마다 React를 다시 그리지 않도록, 값이 실제로 바뀔 때만 구독자에게 알린다.
 */
export interface DescentState {
  /** 정주가 화면에서 움직이는 중인지. false면(동작 줄이기 설정 등) 각 섹션이 스스로 드러난다. */
  active: boolean;
  /** 지금까지 한 번이라도 정주가 닿은 경험의 수. 카드와 연도는 한 번 나오면 계속 남는다. */
  revealed: number;
  /** 지금 정주보다 위에 있는 경험의 수. 줄과 구슬은 정주 위쪽에만 있다. */
  passed: number;
  /** 정주가 줄 끝에 닿아 사원증을 떨어뜨렸는지 */
  dropped: boolean;
}

let state: DescentState = { active: false, revealed: 0, passed: 0, dropped: false };
const listeners = new Set<() => void>();
const catchListeners = new Set<(speed: number) => void>();

export const descent = {
  get: () => state,
  set(patch: Partial<DescentState>) {
    const keys = Object.keys(patch) as (keyof DescentState)[];
    if (keys.every((k) => state[k] === patch[k])) return;
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** 사원증 줄이 팽팽해지는 순간. speed는 그때 카드가 떨어지던 속도(px/s). */
  emitCatch(speed: number) {
    catchListeners.forEach((l) => l(speed));
  },
  onCatch(listener: (speed: number) => void) {
    catchListeners.add(listener);
    return () => {
      catchListeners.delete(listener);
    };
  },
};

/** 필요한 값만 골라 구독한다. selector는 원시값을 돌려줘야 한다. */
export function useDescent<T extends boolean | number>(selector: (s: DescentState) => T): T {
  return useSyncExternalStore(descent.subscribe, () => selector(state));
}
