// Update check against GitHub Releases, the small "new version available" popup, and the
// "New version found" screen it opens. The main process watches GitHub in the background.

const Updater = {
  prompting: false,
  notified: null, // the version the popup was shown for

  // A small popup in the corner. Clicking it opens the update screen.
  notify(version) {
    if (Updater.prompting || Updater.notified === version) return;
    Updater.notified = version;
    document.getElementById('update-popup')?.remove();
    const popup = h(
      'div',
      { class: 'update-popup', id: 'update-popup', role: 'status' },
      h('button', { class: 'update-popup-main', onclick: () => { popup.remove(); Updater.check(); } }, icon('download'), h('span', null, h('b', null, `Version ${version} is available`), h('small', null, "Click to see what's new and update"))),
      h('button', { class: 'icon-btn', title: 'Not now', onclick: () => popup.remove() }, icon('x')),
    );
    document.body.append(popup);
  },

  // **bold** and `code` from the changelog, as elements (never as HTML).
  inline(text) {
    return String(text)
      .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
      .filter(Boolean)
      .map((part) => (part.startsWith('**') ? h('b', null, part.slice(2, -2)) : part.startsWith('`') ? h('code', { class: 'mono' }, part.slice(1, -1)) : part));
  },

  async check({ silent = false } = {}) {
    try {
      const info = await api('update:check');
      // Found on its own (at start): the small popup. Asked for: straight to the update screen.
      if (info.available) (silent ? Updater.notify(info.latest) : Updater.prompt(info));
      else if (!silent) toast(info.message || `You're on the latest version (v${info.current}).`, info.message ? 'info' : 'ok');
      return info;
    } catch (err) {
      if (!silent) toastError(err);
      return null;
    }
  },

  prompt(info) {
    if (Updater.prompting) return;
    Updater.prompting = true;
    document.getElementById('update-popup')?.remove();

    const bar = h('div', { style: { width: '0%' } });
    const progress = h('div', { class: 'progress hidden' }, bar);
    const status = h('div', { class: 'progress-note hidden' });
    const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;
    let laterBtn;
    let installing = false;

    const install = async () => {
      if (installing) return false;
      installing = true;
      laterBtn.disabled = true;
      progress.classList.remove('hidden');
      status.classList.remove('hidden');
      status.textContent = 'Downloading…';
      const off = onEvent('update:progress', ({ received, total, retrying }) => {
        // A try failed (GitHub hiccuped or the connection dropped); the next one starts by itself.
        if (retrying) {
          const seconds = Math.round(retrying.waitMs / 1000);
          status.textContent = `${retrying.message} Trying again in ${seconds} second${seconds === 1 ? '' : 's'} (try ${retrying.next} of ${retrying.tries})…`;
          return;
        }
        bar.style.width = total ? `${Math.min(100, (received / total) * 100)}%` : '50%';
        status.textContent = total ? `Downloading… ${mb(received)} of ${mb(total)}` : `Downloading… ${mb(received)}`;
      });
      try {
        await api('update:install');
        bar.style.width = '100%';
        status.textContent = 'Restarting into the new version…';
      } catch (err) {
        installing = false;
        laterBtn.disabled = false;
        status.textContent = err.message;
        toastError(err);
      } finally {
        off();
      }
      return false; // stay open; the app restarts once the download is in place
    };

    const cannotInstall = info.asset
      ? 'This copy isn\'t the installed app or the portable .exe, so it can\'t update itself. Download the new version from GitHub instead.'
      : 'This release doesn\'t have a matching download attached. Download it from GitHub instead.';

    // What changed since this version, from the release's version.json; older releases only have notes.
    const changes = info.changes?.length
      ? h(
          'div',
          { class: 'set-upd-notes' },
          info.changes.map((entry) =>
            h('section', { class: 'set-upd-release' }, h('div', { class: 'set-upd-release-head' }, h('span', { class: 'badge blue' }, `v${String(entry.version).replace(/^v/, '')}`), h('span', { class: 'subtle' }, "What's new")), h('ul', null, entry.changes.map((c) => h('li', null, Updater.inline(c))))),
          ),
        )
      : info.notes
        ? h('div', { class: 'set-upd-notes plain' }, info.notes)
        : null;

    openModal({
      title: 'New version found',
      body: [
        h(
          'div',
          { class: 'set-upd-head' },
          h('span', { class: 'set-upd-icon' }, icon('download')),
          h(
            'div',
            { class: 'grow' },
            h('div', { class: 'set-upd-versions' }, h('span', { class: 'num subtle' }, `v${info.current}`), icon('arrowRight'), h('span', { class: 'num' }, `v${info.latest}`)),
            h('p', { class: 'muted' }, `Version ${info.latest} is available (you have ${info.current}). ${info.canInstall ? 'Reload to update; your bots and settings carry over.' : ''}`),
          ),
        ),
        changes,
        info.canInstall ? null : h('div', { class: 'callout' }, icon('info'), h('div', null, cannotInstall)),
        h('div', { class: 'set-upd-progress' }, progress, status),
      ],
      actions: [
        { label: 'Later', kind: 'ghost', ref: (btn) => (laterBtn = btn) },
        info.canInstall
          ? { label: 'Reload to update', kind: 'primary', icon: 'refresh', onClick: install }
          : { label: 'Open download page', kind: 'primary', icon: 'external', onClick: () => openExternal(info.url) },
      ],
    }).finally(() => (Updater.prompting = false));
  },
};

// The main process noticed a new release on GitHub, or the tray asked for the update screen.
onEvent('update:available', ({ version }) => Updater.notify(version));
onEvent('update:open', () => Updater.check());
