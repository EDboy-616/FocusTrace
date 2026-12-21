// The existing quick.js draws the complete card. Match the quick.ready event in Electron.
window.quickView = {
  getSummary: async () => ({ ok: true, data: {
    sample: true, view: 'd', theme: 'light', skin: 'auto', motion: 'normal',
    font: 'normal', material: 'solid', summary: window.demoSummary,
  }}),
  listen: () => () => {},
  close: () => chrome.webview.postMessage('cancel'),
};
window.addEventListener('quick-rendered', () => {
  chrome.webview.postMessage('show');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const ok = document.querySelector('#amount').textContent &&
      !document.querySelector('#content').hidden &&
      document.querySelector('#plot svg') && document.querySelectorAll('#apps button').length === 3;
    chrome.webview.postMessage(ok ? 'ready' : 'empty');
  }));
}, { once: true });
