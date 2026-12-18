// Copyright (c) 2026 [Ayan Halder], this file is a part of GapToGrow Development. Youre not allowed to copy, modify, merge, publish, distribute or sell software

function switchTab(tab) {
    const isLogin = tab === 'login';
    const isReset = tab === 'reset';

    document.getElementById('panel-login').classList.toggle('hidden', !isLogin);
    document.getElementById('panel-register').classList.toggle('hidden', isLogin || isReset);
    document.getElementById('panel-reset').classList.toggle('hidden', !isReset);
    document.getElementById('auth-panel-title').textContent = isLogin
        ? 'Welcome back'
        : isReset ? 'Reset your password' : 'Create Your GapToGrow Profile';

    history.replaceState(null, '', isLogin ? '#login' : isReset ? '#reset' : '#register');
}

document.addEventListener('DOMContentLoaded', () => {
    const googleStatus = new URLSearchParams(window.location.search).get('google');
    const initialTab = window.location.hash.slice(1);
    switchTab(['login', 'reset'].includes(initialTab) ? initialTab : 'register');

    const showMessage = (form, message, isError = true) => {
        let status = form.querySelector('[data-auth-message]');
        if (!status) {
            status = document.createElement('p');
            status.dataset.authMessage = '';
            status.setAttribute('role', 'status');
            status.style.cssText = 'margin: 0.75rem 0; font-size: 0.875rem;';
            form.prepend(status);
        }
        status.textContent = message;
        status.style.color = isError ? '#b91c1c' : '#047857';
    };

    const sendAuth = async (form, endpoint, data) => {
        const button = form.querySelector('button[type="submit"]');
        if (button) button.disabled = true;
        try {
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
            const contentType = response.headers.get('content-type') || '';
            if (!contentType.includes('application/json')) {
                throw new Error('The request reached a web page instead of the API. Start the backend with `npm start` and open http://localhost:8080.');
            }
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Could not sign in. Please try again.');
            window.location.assign('/dashboard/dashboard.html');
        } catch (error) {
            showMessage(form, error.message);
        } finally {
            if (button) button.disabled = false;
        }
    };

    const login = document.getElementById('panel-login');
    document.getElementById('forgot-password')?.addEventListener('click', () => {
        switchTab('reset');
        document.getElementById('reset-email').value = document.getElementById('login-email').value;
    });

    document.getElementById('back-to-login')?.addEventListener('click', (event) => {
        event.preventDefault();
        switchTab('login');
    });

    const reset = document.getElementById('panel-reset');
    let resetCodeRequested = false;
    reset?.addEventListener('submit', (event) => {
        event.preventDefault();
        const completeReset = async () => {
            const endpoint = resetCodeRequested
                ? '/api/auth/password-reset/complete'
                : '/api/auth/password-reset/request';
            const payload = resetCodeRequested
                ? {
                    email: document.getElementById('reset-email').value,
                    otp: document.getElementById('reset-otp').value,
                    password: document.getElementById('reset-new-password').value,
                    confirmPassword: document.getElementById('reset-confirm-password').value,
                }
                : { email: document.getElementById('reset-email').value };
            const button = document.getElementById('reset-submit');
            button.disabled = true;
            try {
                const response = await fetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                });
                const contentType = response.headers.get('content-type') || '';
                if (!contentType.includes('application/json')) {
                    throw new Error('The reset request reached a web page instead of the API. Start the backend with `npm start` and open http://localhost:8080/register/register.html.');
                }
                const result = await response.json();
                if (!response.ok) throw new Error(result.error || 'Could not reset your password. Please try again.');

                if (!resetCodeRequested) {
                    resetCodeRequested = true;
                    document.getElementById('reset-completion').classList.remove('hidden');
                    document.getElementById('reset-email').readOnly = true;
                    ['reset-otp', 'reset-new-password', 'reset-confirm-password'].forEach((id) => {
                        document.getElementById(id).required = true;
                    });
                    button.textContent = 'Reset password';
                    showMessage(reset, `${result.message} Check your inbox and spam folder for the code.`, false);
                    document.getElementById('reset-otp').focus();
                } else {
                    switchTab('login');
                    showMessage(login, result.message, false);
                }
            } catch (error) {
                showMessage(reset, error.message);
            } finally {
                button.disabled = false;
            }
        };

        completeReset();
    });

    login?.addEventListener('submit', (event) => {
        event.preventDefault();
        sendAuth(login, '/api/auth/login', {
            email: document.getElementById('login-email').value,
            password: document.getElementById('login-password').value,
        });
    });

    const registration = document.getElementById('panel-register');
    registration?.addEventListener('submit', (event) => {
        event.preventDefault();
        sendAuth(registration, '/api/auth/register', {
            name: document.getElementById('name').value,
            email: document.getElementById('email').value,
            password: document.getElementById('password').value,
            confirmPassword: document.getElementById('confirmpassword').value,
        });
    });

    if (googleStatus) {
        switchTab('login');
        const googleMessages = {
            cancelled: 'Google sign-in was cancelled. You can try again.',
            unavailable: 'Google sign-in is not configured on this server.',
            failed: 'Google sign-in could not be completed. Please try again.',
        };
        showMessage(login, googleMessages[googleStatus] || googleMessages.failed);
    }
});
