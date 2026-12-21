import { COUNTRIES } from "../../engine/village/villageData";
import s from "./MemorialRoom.module.css";

// 나라 국기 (12/21) — 진행·결과 화면과 같은 flagcdn 그림
// 예: <MemorialFlag cc="CHN" /> → 중국 국기, 코드를 모르면 아무것도 안 그림
function MemorialFlag({ cc }) {
  const code = COUNTRIES[cc]?.[0];
  if (!code) return null;
  return <img className={s.flag} src={`https://flagcdn.com/w40/${code}.png`} alt="" width="18" height="12" />;
}

export default MemorialFlag;
