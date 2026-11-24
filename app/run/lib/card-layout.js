const sizes = {
  story: [1080, 1920],
  feed: [1080, 1350],
  square: [1080, 1080],
};

export function cardSize(destination = 'story') {
  return [...(Object.hasOwn(sizes, destination) ? sizes[destination] : sizes.story)];
}

export function cardLayout([width, height] = cardSize(), hasRunnerType = false) {
  const ratio = height / width;
  const destination = ratio > 1.5 ? 'story' : ratio > 1.1 ? 'feed' : 'square';
  const story = destination === 'story';
  const square = destination === 'square';
  const h = height * 1080 / width;
  const inset = square ? 56 : 64;
  // 스토리: 위 약 250px·아래 약 300px은 인스타 화면 단추에 가려질 수 있어 중요한 글씨를 두지 않는다(1920 기준 1620 안쪽).
  const bottom = h * (story ? .805 : .95);
  const metricsY = bottom - (story ? 130 : hasRunnerType ? 46 : 26);
  return {
    destination, width: 1080, height: h, inset,
    // 피드·정사각은 거리 숫자를 줄인 만큼 지도 칸을 키워 빈 자리를 채운다(스토리는 안전 구역 때문에 .52)
    mapBox: [0, h * (story ? .052 : .065), 1080, h * (story ? .52 : square ? .62 : .64)],
    logo: { x: story ? 1080 - inset : inset, y: square ? 91 : 100, align: story ? 'right' : 'left' },
    dateY: square || story ? null : 152,
    // 거리 숫자는 예전의 약 60%(캐릭터가 주인공): 264/228/216 → 158/137/130
    distanceSize: story ? 158 : square ? 130 : 137,
    distanceY: h * (story ? .677 : square ? .805 : .825),
    unitSize: square ? 68 : 76,
    metricsY,
    ...(hasRunnerType && { runnerTypeY: metricsY + 33 }),
    growthY: bottom - 26,
    // 스토리의 작은 글씨는 두 줄로 묶는다: 위 줄(bottom+34) 별명·장소 + 작은 표시, 아래 줄(bottom+66) 날짜·가림 안내 + 장면 이름
    infoY: story ? bottom + 66 : null,
    noteY: story ? bottom + 34 : null,
    sceneY: story ? bottom + 66 : h - 24,
    brandY: story ? bottom + 34 : h - 24,
    runnerHeight: story ? 196 : square ? 124 : 155,
    stillRunner: story ? .42 : .30,
    bottom,
  };
}
