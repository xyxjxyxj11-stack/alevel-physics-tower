// 微信开放数据域（好友排行榜渲染器）
const sharedCanvas = wx.getSharedCanvas();
const ctx = sharedCanvas.getContext('2d');

function drawFriendRank(list, key) {
  if (!ctx) return;
  const w = sharedCanvas.width || 360;
  const h = sharedCanvas.height || 480;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#FAF6EC';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1E293B';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('微信好友物理爬塔榜', 16, 28);

  list.slice(0, 8).forEach((item, idx) => {
    const y = 60 + idx * 46;
    let score = 0;
    try {
      const kv = (item.KVDataList || []).find((k) => k.key === key);
      if (kv) score = JSON.parse(kv.value).wxgame.score || 0;
    } catch (e) {}
    ctx.fillStyle = '#1E293B';
    ctx.font = '14px sans-serif';
    ctx.fillText('#' + (idx + 1) + '  ' + (item.nickname || '同学'), 16, y);
    ctx.fillStyle = '#1D4ED8';
    ctx.fillText(score + ' 分', w - 90, y);
  });
}

wx.onMessage((data) => {
  if (data && data.key && (data.type === 'SHOW_FRIEND_RANK' || data.type === 'UPDATE_SCORE')) {
    wx.getFriendCloudStorage({
      keyList: [data.key],
      success: (res) => {
        const sorted = (res.data || []).sort((a, b) => {
          const sa = Number((a.KVDataList?.[0]?.value && JSON.parse(a.KVDataList[0].value)?.wxgame?.score) || 0);
          const sb = Number((b.KVDataList?.[0]?.value && JSON.parse(b.KVDataList[0].value)?.wxgame?.score) || 0);
          return sb - sa;
        });
        drawFriendRank(sorted, data.key);
      }
    });
  }
});
