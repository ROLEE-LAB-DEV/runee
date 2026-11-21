import { BackupError, readBackup } from '../core/backup.js';
import * as native from '../core/native.js';

export const BACKUP_WARNING = '백업 파일에는 달린 기록이 들어 있어요. 다른 사람에게 보내지 마세요.';

/** 설정과 처음 설정이 함께 쓰는 파일 선택·확인 창. */
export function backupImporter(ctx, buttonStyle) {
  const { h, button, errorBox, sheet } = ctx.ui;
  let disposed = false;
  let closeSheet;
  const status = h('div');
  const input = h('input', { type: 'file', accept: native.isNative() ? '*/*' : '.json,application/json', hidden: true });
  const pick = () => input.click();
  const trigger = button('백업 불러오기', pick, buttonStyle);

  function showError(what, next = '다른 파일 고르기', action = pick) {
    status.replaceChildren(errorBox(what, button(next, action)));
  }

  function confirm(backup) {
    const { data, createdAt } = backup;
    const runner = data.character?.name ? `캐릭터 ${data.character.name}` : '처음 설정 전';
    const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long' }).format(new Date(createdAt));
    status.replaceChildren();
    closeSheet = sheet({
      title: '백업을 불러올까요?',
      body: [
        h('p', {}, `${runner}, 기록 ${data.runs.length}개, 만든 날 ${date}`),
        h('p', {}, '지금 이 기기의 자료는 이 백업으로 바뀌어요.'),
      ],
      actions: [
        { label: '취소' },
        { label: '바꾸기', cls: 'primary', onclick: () => {
          try {
            ctx.restoreBackup(backup);
          } catch (error) {
            showError(error instanceof BackupError ? error.message : '자료를 바꾸지 못했어요',
              '다시 시도', () => confirm(backup));
            return;
          }
          ctx.navigate(data.app.onboarded ? 'home' : 'onboarding');
          ctx.toast('백업을 불러왔어요');
        } },
      ],
    });
  }

  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    trigger.disabled = true;
    try {
      const backup = readBackup(await file.text());
      if (!disposed && trigger.isConnected) confirm(backup);
    } catch (error) {
      if (!disposed && trigger.isConnected) {
        showError(error instanceof BackupError ? error.message : '이 파일은 읽지 못했어요');
      }
    } finally {
      trigger.disabled = false;
    }
  });

  return {
    element: h('div', { class: 'rn-stack' }, trigger, input, status),
    dispose() { disposed = true; closeSheet?.(); },
  };
}
