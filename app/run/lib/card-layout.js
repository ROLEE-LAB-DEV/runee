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
  const bottom = h * (story ? .865 : .95);
  const metricsY = bottom - (story ? 130 : hasRunnerType ? 46 : 26);
  return {
    destination, width: 1080, height: h, inset,
    mapBox: [0, h * (story ? .052 : .065), 1080, h * (story ? .568 : .555)],
    logo: { x: story ? 1080 - inset : inset, y: square ? 91 : 100, align: story ? 'right' : 'left' },
    dateY: square ? null : story ? 100 : 152,
    distanceSize: story ? 264 : square ? 216 : 228,
    distanceY: h * (story ? .737 : square ? .805 : .825),
    unitSize: square ? 68 : 76,
    metricsY,
    ...(hasRunnerType && { runnerTypeY: metricsY + 33 }),
    growthY: bottom - 26,
    sceneY: story ? bottom + 64 : h - 24,
    runnerHeight: story ? 196 : square ? 124 : 155,
    stillRunner: story ? .42 : .30,
    bottom,
  };
}
