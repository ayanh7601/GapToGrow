// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

(() => {
    const shell = document.getElementById('dashboard-shell');
    const toggle = document.getElementById('theme-toggle-button');
    const icon = document.getElementById('theme-toggle-icon');

    const setTheme = (theme) => {
        const isDark = theme === 'dark';
        if (shell) shell.classList.toggle('theme-dark', isDark);
        if (toggle) {
            toggle.setAttribute('aria-pressed', String(isDark));
            toggle.setAttribute('aria-label', `Switch to ${isDark ? 'light' : 'dark'} mode`);
        }
        if (icon) {
            icon.classList.toggle('lucide-moon', !isDark);
            icon.classList.toggle('lucide-sun', isDark);
            icon.innerHTML = isDark
            ? '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"></path>'
            : '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"></path>';
        }
        localStorage.setItem('dashboard-theme', isDark ? 'dark' : 'light');
    };

    setTheme(localStorage.getItem('dashboard-theme') || 'light');
    toggle?.addEventListener('click', () => {
        setTheme(shell?.classList.contains('theme-dark') ? 'light' : 'dark');
    });

    // Static version: no server or login, so there is nothing to log out of.
    document.getElementById('logout-button')?.classList.add('hidden');
});