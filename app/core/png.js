// 캔버스를 PNG 파일(Blob)로 만드는 한 곳 (본기지, 2026-11-29).
//
// 왜 따로 두는가: 안드로이드 웹뷰(크롬)의 canvas.toBlob · OffscreenCanvas.convertToBlob 은 압축을 "화면을 새로 그리는
// 사이의 빈틈"에 맡긴다. 화면이 가만히 있으면(새로 그릴 것이 없으면) 그 빈틈이 오지 않아 기다리다가 뒤늦게 시작한다.
// 실기기(안드로이드 16, 2026-11-29): 가만히 있는 화면에서 toBlob 4.06~4.08초(크기와 무관, 세 번 모두),
// 인증 화면에서 convertToBlob 13초. 같은 그림을 화면이 움직이는 동안에는 0.06~0.1초, toDataURL 은 늘 0.05초.
// 공유·저장 단추는 대개 가만히 있는 화면에서 누르므로 늘 느린 쪽에 걸린다.
// canvas.toDataURL 은 부르는 자리에서 바로 압축하므로 쓸 수 있으면 그쪽으로 만들고, 안 되면 전처럼 한다.
// 인증 그림·대결 공유 그림·도전 카드·캐릭터 그림 내보내기가 모두 여기를 쓴다.

function dataUrlToBlob(url) {
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: 'image/png' });
}

/** 바로 압축해 만든 PNG Blob. 그 길이 없거나 실패하면 null */
export function pngNow(canvas, { document = globalThis.document } = {}) {
  try {
    let el = canvas;
    // OffscreenCanvas 에는 toDataURL 이 없다: 화면 캔버스에 옮겨 그린 뒤 만든다
    if (typeof el.toDataURL !== 'function' && typeof el.convertToBlob === 'function' && typeof document?.createElement === 'function') {
      el = document.createElement('canvas');
      el.width = canvas.width;
      el.height = canvas.height;
      el.getContext('2d').drawImage(canvas, 0, 0);
    }
    if (typeof el.toDataURL !== 'function') return null;
    const url = el.toDataURL('image/png');
    return typeof url === 'string' && url.startsWith('data:image/png;base64,') && url.length > 64 ? dataUrlToBlob(url) : null;
  } catch {
    return null;   // 더럽혀진 캔버스(SecurityError) 등: 아래 옛 길이 같은 까닭으로 알린다
  }
}

/** PNG Blob 을 만든다. 못 만들면 null 로 끝난다(옛 toBlob 과 같은 약속) */
export function pngBlob(canvas, opts) {
  const now = pngNow(canvas, opts);
  if (now) return Promise.resolve(now);
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({ type: 'image/png' });
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}
