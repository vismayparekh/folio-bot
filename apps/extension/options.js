const form = document.querySelector('form');
const status = document.querySelector('[role="status"]');

form.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const url = new URL(form.querySelector('input').value);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Enter a valid HTTPS server URL.');
    const granted = await chrome.permissions.request({ origins: [`https://${url.hostname}/*`] });
    status.textContent = granted ? `Allowed ${url.hostname}. Return to the GitHub README to chat.` : 'Permission was declined.';
  } catch (error) {
    status.textContent = error.message;
  }
});
