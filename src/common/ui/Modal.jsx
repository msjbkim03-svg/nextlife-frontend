// 선택 창 (모달): 집중 선택, 직업 선택, 이벤트 선택에 사용
// 예: <Modal open={life.needFocus} title="올해 무엇에 집중할까요?">...</Modal>
// onClose를 넘기면 바깥을 눌러 닫을 수 있음 (꼭 골라야 하는 창은 onClose 생략)
import { useEffect, useRef } from 'react';
import Panel from './Panel';
import './ui.css';

function Modal({ open, title, onClose, children }) {
  const downOnBack = useRef(false);
  useEffect(() => {
    if (!open || !onClose) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) {
    return null;
  }
  return (
    <div
      className="modal-back"
      onMouseDown={(e) => { downOnBack.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (onClose && downOnBack.current && e.target === e.currentTarget) onClose(); downOnBack.current = false; }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label={title || '안내 창'} onClick={(e) => e.stopPropagation()}>
        <Panel title={title}>{children}</Panel>
      </div>
    </div>
  );
}

export default Modal;
