(() => {
  const btn = document.getElementById('copy-prompt');
  const prompt = document.getElementById('prompt-text');
  if (!btn || !prompt) return;

  const label = btn.querySelector('span');
  let timer;

  const done = () => {
    btn.classList.add('copied');
    label.textContent = 'Copied';
    clearTimeout(timer);
    timer = setTimeout(() => {
      btn.classList.remove('copied');
      label.textContent = 'Copy';
    }, 2000);
  };

  btn.addEventListener('click', async () => {
    const text = prompt.textContent.trim();
    try {
      await navigator.clipboard.writeText(text);
      done();
    } catch (err) {
      const range = document.createRange();
      range.selectNodeContents(prompt);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      try {
        document.execCommand('copy');
        done();
      } catch (e) {
        label.textContent = 'Selected — press Ctrl+C';
      }
    }
  });
})();
