/* The style guide's script (design.html, #291). The security policy blocks style="…", so each sample names the token
   it shows (data-bg, data-w, data-h, data-fs, data-font, data-radius) and gets it here with el.style. The mode switch
   sets data-mode on <html>, as the app's Settings → Mode does (tokens.css): Device follows the phone. */
const PROPS = {
  bg: 'background',
  w: 'width',
  h: 'height',
  fs: 'fontSize',
  font: 'fontFamily',
  radius: 'borderRadius',
};
for (const [key, prop] of Object.entries(PROPS))
  for (const el of document.querySelectorAll(`[data-${key}]`)) el.style[prop] = `var(${el.dataset[key]})`;

const choices = [...document.querySelectorAll('#sgMode button')];
function setMode(mode) {
  if (mode) document.documentElement.dataset.mode = mode;
  else delete document.documentElement.dataset.mode;
  for (const b of choices) {
    const on = b.dataset.mode === mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  }
}
for (const b of choices) b.addEventListener('click', () => setMode(b.dataset.mode));
setMode('');
