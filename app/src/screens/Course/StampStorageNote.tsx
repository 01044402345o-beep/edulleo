/**
 * 스탬프 저장 안내 (T6.24, 계획 R1 M-06): 이 브라우저에만 저장·데이터 삭제/데모 초기화로 사라짐·
 * 내려받은 이미지는 남음. 저장소를 못 쓰면(메모리 저장) 앱을 닫으면 사라질 수 있다는 경고를 더합니다.
 * 스탬프북과 완주 화면이 함께 씁니다.
 */
import { useT } from '../../i18n';
import { appStorage } from '../../store/useAppStore';
import './StampStorageNote.css';

export function StampStorageNote({
  storageMode = appStorage.mode,
  testId = 'stamp-storage',
}: {
  storageMode?: 'local' | 'memory';
  testId?: string;
}) {
  const t = useT();
  return (
    <>
      <p className="stamp-storage__note" data-testid={[testId, 'note'].join('-')}>
        {t('stamp.storageNote')}
      </p>
      {storageMode === 'memory' && (
        <p className="stamp-storage__warn" role="note" data-testid={[testId, 'memory'].join('-')}>
          {t('stamp.storageMemory')}
        </p>
      )}
    </>
  );
}
