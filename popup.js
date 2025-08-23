const MESSAGE = {
  REQUEST_SELECT: 'QUICKSHOT_REQUEST_SELECT',
  CAPTURE_VIEWPORT: 'QUICKSHOT_CAPTURE_VIEWPORT',
  CAPTURE_VIDEO: 'QUICKSHOT_CAPTURE_VIDEO'
};

document.addEventListener('DOMContentLoaded', () => {
  const byId = (id) => document.getElementById(id);
  byId('select').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: MESSAGE.REQUEST_SELECT });
    window.close();
  });
  byId('viewport').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: MESSAGE.CAPTURE_VIEWPORT });
    window.close();
  });
  byId('video').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: MESSAGE.CAPTURE_VIDEO });
    window.close();
  });
});


