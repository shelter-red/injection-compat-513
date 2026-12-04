// Native browser pinch, Ctrl/Cmd +/- and wheel zoom remain available.
(() => {
  const toolbar = document.querySelector('fieldset.zoom');
  const form = toolbar?.querySelector('form.free-scale');
  const field = form?.elements.zoom;
  const poster = document.querySelector('body > main.poster');
  if (!field || !poster) return;
  const free = toolbar.querySelector('#free-scale');
  let frame;

  function apply() {
    frame = undefined;
    const value = field.value.trim();
    const match = /^\+?(\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.exec(value);
    if (!match || !/[1-9]/.test(match[1])) {
      field.setCustomValidity('请输入大于零的百分比。');
      return;
    }
    field.setCustomValidity('');
    free.checked = true;
    const percent = value.replace(/^\+/, '');
    poster.dataset.clientZoom = '';
    poster.toggleAttribute('data-vector-zoom', Number(percent) > 200);
    poster.style.setProperty('--poster-percent', percent);
    const url = new URL(location.href);
    url.searchParams.set('zoom', percent);
    history.replaceState(history.state, '', url);
  }
  form.addEventListener('input', () => {
    field.setCustomValidity('');
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(apply);
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    apply();
    field.reportValidity();
  });
  toolbar.addEventListener('change', event => {
    if (event.target.name !== 'view') return;
    cancelAnimationFrame(frame);
    if (event.target === free) return apply();
    const url = new URL(location.href);
    url.searchParams.delete('zoom');
    if (event.target.id === 'large') url.searchParams.set('zoom','200');
    history.replaceState(history.state, '', url);
  });
})();
