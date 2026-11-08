// The avatar picker (the lobby's profile corner): the portraits unlocked by play, one tap picks (saved on this device
// only when it changed). Locked ones are not listed; a line says how to unlock more.
import { avatarHtml, avatarName, chooseAvatar, chosenAvatar, unlockedAvatars } from './avatar';
import { t, td } from '../i18n';

export function pickAvatar(changed: () => void) {
  const list = unlockedAvatars();
  const cur = chosenAvatar();
  const modal = document.createElement('div');
  modal.className = 'modal avatarmodal';
  const tiles = list.map((id) => `<button class="tile avtile ${id === cur ? 'on' : ''}" data-id="${id}" title="${td(avatarName(id))}">${avatarHtml(id, 64)}<span>${td(avatarName(id))}</span></button>`).join('');
  modal.innerHTML = `<div class="win hanji"><div class="winhead wood"><b>${t('아바타')}</b><button class="icon">✕</button></div><div class="winbody">
    <p class="dim small">${t('게임에서 필드에 세운 장수와 쓰러뜨린 보스가 여기에 열려요.')}</p>
    ${list.length ? `<div class="avgrid">${tiles}</div>` : `<p class="dim">${t('아직 열린 아바타가 없어요. 한 판 해 보세요!')}</p>`}</div></div>`;
  const close = () => modal.remove();
  modal.querySelector<HTMLButtonElement>('.winhead button')!.onclick = close;
  modal.onclick = (e) => {
    if (e.target === modal) close();
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.avtile');
    if (!b) return;
    chooseAvatar(b.dataset.id!);
    changed();
    close();
  };
  document.body.append(modal);
}
