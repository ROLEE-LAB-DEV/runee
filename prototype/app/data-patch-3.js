(() => {
  const { me, newRun, stats } = window.RUNEE_DATA;
  const stageThresholds = [0, 4, 10, 20, 30];
  const stage = 3;

  Object.assign(me, {
    stage,
    stageMax: stageThresholds.length,
    stageThresholds,
    mastery: 10.2,
    nextStageAt: stageThresholds[stage]
  });
  Object.assign(newRun, {
    mastery: { from: 9.6, to: me.mastery },
    stageUp: { from: 2, to: stage }
  });
  stats.find(stat => stat.key === 'endure').value = 25;
  stats.find(stat => stat.key === 'sprint').value = 25;
})();
