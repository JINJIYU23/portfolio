import frameOne from "../assets/mascot/climb-one.webp";
import frameTwo from "../assets/mascot/climb-two.webp";
import frameWave from "../assets/mascot/climb-wave.webp";
import standing from "../assets/mascot/stand.webp";

/**
 * 줄 타는 정주. 세 컷은 같은 크롭이라 그대로 겹쳐 바꿔 끼운다.
 * 그림 속 얼굴은 지워져 있고(눈·입은 MascotFace가 그린다), 줄은 윗손부터 발끝까지만 남아 있다.
 * 값은 모두 그림 크기에 대한 비율이다 (가로는 너비, 세로는 높이 기준).
 */
export const CLIMBER = {
  /** 너비 / 높이 */
  aspect: 0.73397,
  /** 줄이 지나가는 가로 위치 */
  ropeX: 0.746,
  /** 그림 속 줄의 굵기. 페이지가 그리는 줄도 이 굵기를 따른다. */
  ropeW: 0.0259,
  /** 쉬는 자세에서 윗손 꼭대기, 발끝 */
  top: 0.1675,
  feet: 0.9798,
  /** 그림 속 줄이 끝나는 곳(발끝 바로 아래). 사원증 줄은 여기서 그대로 이어져 나온다. */
  ropeEnd: 0.988,
  /** 그림 속 줄이 수직에서 기운 정도(도). 이만큼 반대로 돌려 페이지의 줄과 한 줄로 맞춘다. */
  lean: 0.534,
  /** 얼굴: 두 눈의 가운데, 얼굴 그림 1단위의 크기(너비 대비), 머리 기울기(도) */
  face: { x: 0.5016, y: 0.326, k: 0.001672, tilt: -21.1 },
  /**
   * 줄을 잡기 전, 히어로에 서 있는 정주(정면, 줄 없음). 줄 타는 컷과 같은 상자 안에, 얼굴(두 눈의 가운데)이
   * 같은 자리에 오도록 놓는다. 그래서 줄을 잡는 순간 머리는 제자리에서 기울기만 하고 몸만 바뀐다.
   * left·top·w는 상자 대비 위치와 너비, cx·cy는 이 그림의 한가운데, scale은 서 있을 때의 크기 배율.
   */
  stand: { src: standing, w: 0.8026, left: 0.0944, top: 0.1441, cx: 0.4957, cy: 0.4711, scale: 1.15 },
  /** 컷마다 `hand` = 페이지의 줄이 윗주먹 안으로 사라지는 세로 위치 */
  frames: {
    /** 두 손으로 잡은 기본 자세 */
    one: { src: frameOne, hand: 0.1948 },
    /** 윗손을 더 높이 뻗어 잡은 자세. one과 번갈아 쓰면 손을 바꿔 잡으며 내려오는 것처럼 보인다. */
    two: { src: frameTwo, hand: 0.1164 },
    /** 한 손을 놓고 인사하는 자세 */
    wave: { src: frameWave, hand: 0.1948 },
  },
} as const;

export type ClimberFrame = keyof typeof CLIMBER.frames;
export const CLIMBER_FRAMES = Object.keys(CLIMBER.frames) as ClimberFrame[];
