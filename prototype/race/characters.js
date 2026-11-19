(() => {
  "use strict";

  // 방 A의 52주 초보 평균에 맞춰 합 210점으로 통일했다.
  // 같은 체급에서 능력치가 높은 항목 한두 개로 유형을 구분한다.
  const characters = [
    { id: "me", name: "내 캐릭터", tagline: "사진 닮은 시험", detail: "고르게 달리는 균형형",
      image: "assets/me.png", heightRatio: 1.0, stats: [42, 45, 45, 34, 44], cond: 50 },
    { id: "f20", name: "소율", tagline: "스퍼트형", detail: "막판에 속도를 올리는 데 강해요.",
      image: "assets/f20.png", heightRatio: 1.0, stats: [46, 41, 37, 51, 35], cond: 50 },
    { id: "m30", name: "태오", tagline: "지구력형", detail: "끝까지 쓸 체력이 넉넉해요.",
      image: "assets/m30.png", heightRatio: 1.0, stats: [43, 44, 56, 28, 39], cond: 50 },
    { id: "f30", name: "윤슬", tagline: "각력형", detail: "오르막에서 속도를 잘 지켜요.",
      image: "assets/f30.png", heightRatio: 1.0, stats: [39, 43, 43, 32, 53], cond: 50 },
    { id: "m40", name: "시우", tagline: "지속력형", detail: "평소 달리는 속도가 빠른 편이에요.",
      image: "assets/m40.png", heightRatio: 1.0, stats: [40, 55, 44, 31, 40], cond: 50 },
    { id: "f50", name: "유나", tagline: "심폐력형", detail: "같은 속도에서 체력을 적게 써요.",
      image: "assets/f50.png", heightRatio: 1.0, stats: [53, 42, 44, 31, 40], cond: 50 },
    { id: "m20", name: "이든", tagline: "가속형", detail: "출발과 막판에 속도를 내요.",
      image: "assets/m20.png", heightRatio: 1.0, stats: [44, 38, 37, 49, 42], cond: 50 },
  ];
  const opponentNames = ["하늘", "도윤", "서아", "지후", "나래", "민재", "유진"];
  const opponentPool = ["f20", "m30", "f30", "m40", "f50", "m20"];

  if (typeof window !== "undefined") {
    window.RUNEE_CHARACTERS = characters;
    window.RUNEE_OPPONENT_NAMES = opponentNames;
    window.RUNEE_OPPONENT_POOL = opponentPool;
  }
  if (typeof module !== "undefined") module.exports = { characters, opponentNames, opponentPool };
})();
