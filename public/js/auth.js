/* ------------------------------------------------------------------
   Auth page — two-step login, registration, and friendly errors
   ------------------------------------------------------------------ */
import { getSupabase } from './supabase-client.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const els = {
  tabs: document.querySelector('.auth-tabs'),
  tabLogin: document.getElementById('tab-login'),
  tabRegister: document.getElementById('tab-register'),
  panelLogin: document.getElementById('panel-login'),
  panelRegister: document.getElementById('panel-register'),

  loginHeading: document.getElementById('loginHeading'),
  loginSub: document.getElementById('loginSub'),
  loginNotice: document.getElementById('loginNotice'),
  loginEmailForm: document.getElementById('loginEmailForm'),
  loginPasswordForm: document.getElementById('loginPasswordForm'),
  loginEmail: document.getElementById('loginEmail'),
  loginEmailField: document.getElementById('loginEmailField'),
  loginEmailError: document.getElementById('loginEmailError'),
  loginContinueBtn: document.getElementById('loginContinueBtn'),
  loginPassword: document.getElementById('loginPassword'),
  loginPasswordField: document.getElementById('loginPasswordField'),
  loginPasswordError: document.getElementById('loginPasswordError'),
  loginSubmitBtn: document.getElementById('loginSubmitBtn'),
  loginGreeting: document.getElementById('loginGreeting'),
  loginEmailDisplay: document.getElementById('loginEmailDisplay'),
  loginAvatar: document.getElementById('loginAvatar'),
  changeEmailBtn: document.getElementById('changeEmailBtn'),
  goRegister: document.getElementById('goRegister'),
  forgotPasswordBtn: document.getElementById('forgotPasswordBtn'),

  registerNotice: document.getElementById('registerNotice'),
  registerForm: document.getElementById('registerForm'),
  registerName: document.getElementById('registerName'),
  registerNameField: document.getElementById('registerNameField'),
  registerNameError: document.getElementById('registerNameError'),
  registerEmail: document.getElementById('registerEmail'),
  registerEmailField: document.getElementById('registerEmailField'),
  registerEmailError: document.getElementById('registerEmailError'),
  registerPassword: document.getElementById('registerPassword'),
  registerPasswordField: document.getElementById('registerPasswordField'),
  registerPasswordError: document.getElementById('registerPasswordError'),
  registerConfirm: document.getElementById('registerConfirm'),
  registerConfirmField: document.getElementById('registerConfirmField'),
  registerConfirmError: document.getElementById('registerConfirmError'),
  registerSubmitBtn: document.getElementById('registerSubmitBtn'),
  goLogin: document.getElementById('goLogin'),

  otpPanel: document.getElementById('otpPanel'),
  otpHeading: document.getElementById('otpHeading'),
  otpSub: document.getElementById('otpSub'),
  otpNotice: document.getElementById('otpNotice'),
  otpEmail: document.getElementById('otpEmail'),
  otpForm: document.getElementById('otpForm'),
  otpToken: document.getElementById('otpToken'),
  otpTokenField: document.getElementById('otpTokenField'),
  otpTokenError: document.getElementById('otpTokenError'),
  otpVerifyBtn: document.getElementById('otpVerifyBtn'),
  resendOtpBtn: document.getElementById('resendOtpBtn'),
  otpResendLabel: document.getElementById('otpResendLabel'),
  otpBackBtn: document.getElementById('otpBackBtn'),

  recoveryPasswordPanel: document.getElementById('recoveryPasswordPanel'),
  recoveryPasswordNotice: document.getElementById('recoveryPasswordNotice'),
  recoveryPasswordForm: document.getElementById('recoveryPasswordForm'),
  recoveryNewPassword: document.getElementById('recoveryNewPassword'),
  recoveryNewPasswordField: document.getElementById('recoveryNewPasswordField'),
  recoveryNewPasswordError: document.getElementById('recoveryNewPasswordError'),
  recoveryConfirm: document.getElementById('recoveryConfirm'),
  recoveryConfirmField: document.getElementById('recoveryConfirmField'),
  recoveryConfirmError: document.getElementById('recoveryConfirmError'),
  recoveryPasswordSubmitBtn: document.getElementById('recoveryPasswordSubmitBtn'),
  recoveryBackBtn: document.getElementById('recoveryBackBtn'),
};

const state = {
  tab: 'login',
  loginStep: 'email',
  loginEmail: '',
  loginFirstName: '',
  authFlow: 'none',
  otpPurpose: '',
  otpEmail: '',
  cooldownTimer: null,
  cooldownSeconds: 0,
};

/* Helpers ----------------------------------------------------------- */

async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const error = new Error('network');
    error.network = true;
    throw error;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { ok: response.ok, status: response.status, data: data || {} };
}

function messageFor(error, fallback) {
  if (error?.network) return 'We could not reach the server. Check your connection and try again.';
  return error?.message || fallback;
}

function setNotice(element, message, type = 'info') {
  if (!message) {
    element.hidden = true;
    element.textContent = '';
    element.removeAttribute('data-type');
    return;
  }
  element.hidden = false;
  element.dataset.type = type;
  element.textContent = message;
}

function setFieldError(input, field, errorElement, message) {
  field.classList.add('has-error');
  errorElement.textContent = message;
  errorElement.hidden = false;
  input.setAttribute('aria-invalid', 'true');
}

function clearFieldError(input, field, errorElement) {
  field.classList.remove('has-error');
  errorElement.textContent = '';
  errorElement.hidden = true;
  input.removeAttribute('aria-invalid');
}

function clearErrors(scope) {
  scope.querySelectorAll('.field.has-error').forEach((field) => field.classList.remove('has-error'));
  scope.querySelectorAll('.field-error').forEach((errorElement) => {
    errorElement.textContent = '';
    errorElement.hidden = true;
  });
  scope.querySelectorAll('input[aria-invalid]').forEach((input) => input.removeAttribute('aria-invalid'));
}

function setLoading(button, loading, loadingLabel = '') {
  const spinner = button.querySelector('.spinner');
  const label = button.querySelector('.btn-label');
  if (!label.dataset.idleLabel) label.dataset.idleLabel = label.textContent;
  button.disabled = loading;
  button.classList.toggle('is-loading', loading);
  button.setAttribute('aria-busy', String(loading));
  if (spinner) spinner.hidden = !loading;
  label.textContent = loading ? loadingLabel : label.dataset.idleLabel;
}

function focusSoon(element, { select = false } = {}) {
  window.requestAnimationFrame(() => {
    if (!element) return;
    element.focus({ preventScroll: false });
    if (select && typeof element.select === 'function') element.select();
  });
}

/* Tabs & panel state ------------------------------------------------ */

function activateTab(tab, { focusTab = false } = {}) {
  state.tab = tab;
  const isLogin = tab === 'login';

  els.tabLogin.classList.toggle('is-active', isLogin);
  els.tabRegister.classList.toggle('is-active', !isLogin);
  els.tabLogin.setAttribute('aria-selected', String(isLogin));
  els.tabRegister.setAttribute('aria-selected', String(!isLogin));
  els.tabLogin.tabIndex = isLogin ? 0 : -1;
  els.tabRegister.tabIndex = isLogin ? -1 : 0;
  els.panelLogin.hidden = !isLogin;
  els.panelRegister.hidden = isLogin;

  if (focusTab) (isLogin ? els.tabLogin : els.tabRegister).focus();
}

function resetLoginToEmail({ keepNotice = true } = {}) {
  state.loginStep = 'email';
  state.loginEmail = '';
  state.loginFirstName = '';

  els.loginEmailForm.hidden = false;
  els.loginPasswordForm.hidden = true;
  els.loginPassword.value = '';
  els.loginHeading.textContent = 'Welcome back.';
  els.loginSub.textContent = "Enter your email and we'll pick up right where you left off.";
  clearErrors(els.panelLogin);
  if (!keepNotice) setNotice(els.loginNotice, '', 'info');
}

function showTabFlow() {
  els.tabs.hidden = false;
  els.otpPanel.hidden = true;
  els.recoveryPasswordPanel.hidden = true;
}

function showOtpPanel(purpose, email) {
  state.authFlow = purpose;
  state.otpPurpose = purpose;
  state.otpEmail = email;
  els.tabs.hidden = true;
  els.panelLogin.hidden = true;
  els.panelRegister.hidden = true;
  els.recoveryPasswordPanel.hidden = true;
  els.otpPanel.hidden = false;
  els.otpHeading.textContent =
    purpose === 'signup' ? 'Confirm your account.' : 'Reset your password.';
  els.otpSub.textContent =
    purpose === 'signup'
      ? 'Enter the 6-digit code from your sign-up email.'
      : 'Enter the 6-digit code from your recovery email.';
  els.otpEmail.textContent = email;
  els.otpToken.value = '';
  clearErrors(els.otpPanel);
  setNotice(els.otpNotice, '', 'info');
  startResendCooldown();
  focusSoon(els.otpToken);
}

function showRecoveryPasswordPanel() {
  state.authFlow = 'recovery';
  els.tabs.hidden = true;
  els.panelLogin.hidden = true;
  els.panelRegister.hidden = true;
  els.otpPanel.hidden = true;
  els.recoveryPasswordPanel.hidden = false;
  els.recoveryNewPassword.value = '';
  els.recoveryConfirm.value = '';
  clearErrors(els.recoveryPasswordPanel);
  setNotice(els.recoveryPasswordNotice, '', 'info');
  focusSoon(els.recoveryNewPassword);
}

function updateResendLabel() {
  if (state.cooldownSeconds > 0) {
    els.resendOtpBtn.disabled = true;
    els.otpResendLabel.textContent = `Resend code (${state.cooldownSeconds}s)`;
  } else {
    els.resendOtpBtn.disabled = false;
    els.otpResendLabel.textContent = 'Resend code';
  }
}

function startResendCooldown() {
  clearInterval(state.cooldownTimer);
  state.cooldownSeconds = 60;
  updateResendLabel();
  state.cooldownTimer = window.setInterval(() => {
    state.cooldownSeconds -= 1;
    updateResendLabel();
    if (state.cooldownSeconds <= 0) {
      clearInterval(state.cooldownTimer);
      state.cooldownTimer = null;
    }
  }, 1000);
}

function authErrorMessage(error, fallback) {
  const message = String(error?.message || '');
  const code = String(error?.code || '').toLowerCase();
  if (/rate.?limit|too many|over_email_send_rate_limit/i.test(`${code} ${message}`)) {
    return 'Too many email attempts. Please wait before requesting another code.';
  }
  if (/otp|token|expired|invalid/i.test(`${code} ${message}`)) {
    return 'This code is invalid or expired. Request a new code and try again.';
  }
  return message || fallback;
}

function isRecoveryUrl() {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const search = new URLSearchParams(window.location.search);
  return hash.get('type') === 'recovery' || search.get('type') === 'recovery';
}

function openLoginTab({ email, notice = '', noticeType = 'info', keepNotice = false } = {}) {
  showTabFlow();
  activateTab('login');
  setNotice(els.registerNotice, '', 'info');
  resetLoginToEmail({ keepNotice: true });
  setNotice(els.loginNotice, notice, noticeType);
  if (email !== undefined) els.loginEmail.value = email;
  if (!notice && !keepNotice) setNotice(els.loginNotice, '', 'info');
}

function openRegisterTab({ email, notice = '', noticeType = 'info', focusName = false } = {}) {
  showTabFlow();
  activateTab('register');
  setNotice(els.loginNotice, '', 'info');
  resetLoginToEmail({ keepNotice: true });
  clearErrors(els.panelRegister);
  setNotice(els.registerNotice, notice, noticeType);
  if (email !== undefined) els.registerEmail.value = email;
  if (focusName) focusSoon(els.registerName);
}

function showPasswordStep(email, firstName, { notice = '', noticeType = 'info' } = {}) {
  state.loginStep = 'password';
  state.loginEmail = email;
  state.loginFirstName = (firstName || '').trim();

  activateTab('login');
  clearErrors(els.panelLogin);
  els.loginEmailForm.hidden = true;
  els.loginPasswordForm.hidden = false;

  const first = state.loginFirstName;
  els.loginHeading.textContent = first ? `Welcome back, ${first}.` : 'Welcome back.';
  els.loginSub.textContent = 'Enter your password to open your planner.';
  els.loginGreeting.textContent = first ? `Welcome back, ${first}!` : 'Welcome back!';
  els.loginAvatar.textContent = (first || email || '?').charAt(0).toUpperCase();
  els.loginEmailDisplay.textContent = email;
  els.loginPassword.value = '';
  setNotice(els.loginNotice, notice, noticeType);
  focusSoon(els.loginPassword);
}

function userSwitchTab(tab, { focusTab = false } = {}) {
  if (state.tab === tab) {
    if (focusTab) (tab === 'login' ? els.tabLogin : els.tabRegister).focus();
    return;
  }

  if (tab === 'login') {
    const registerEmail = els.registerEmail.value.trim().toLowerCase();
    const prefill =
      registerEmail && EMAIL_RE.test(registerEmail)
        ? registerEmail
        : state.loginEmail || els.loginEmail.value.trim().toLowerCase();
    openLoginTab({ email: prefill });
  } else {
    const registerEmail = els.registerEmail.value.trim();
    const loginEmail = els.loginEmail.value.trim().toLowerCase();
    const prefill =
      registerEmail || (loginEmail && EMAIL_RE.test(loginEmail) ? loginEmail : '');
    openRegisterTab({ email: prefill });
  }
  if (focusTab) (tab === 'login' ? els.tabLogin : els.tabRegister).focus();
}

els.tabLogin.addEventListener('click', () => userSwitchTab('login'));
els.tabRegister.addEventListener('click', () => userSwitchTab('register'));

els.tabs.addEventListener('keydown', (event) => {
  const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  event.preventDefault();
  let target;
  if (event.key === 'Home') target = 'login';
  else if (event.key === 'End') target = 'register';
  else target = state.tab === 'login' ? 'register' : 'login';
  userSwitchTab(target, { focusTab: true });
});

els.goRegister.addEventListener('click', () => {
  const typed = els.loginEmail.value.trim().toLowerCase();
  const prefill = (state.loginEmail || (EMAIL_RE.test(typed) ? typed : '')).trim();
  if (!els.registerEmail.value.trim() && prefill) els.registerEmail.value = prefill;
  activateTab('register');
  setNotice(els.loginNotice, '', 'info');
  setNotice(els.registerNotice, '', 'info');
  clearErrors(els.panelRegister);
  focusSoon(els.registerName);
});

els.goLogin.addEventListener('click', () => {
  const registerEmail = els.registerEmail.value.trim().toLowerCase();
  const prefill = registerEmail && EMAIL_RE.test(registerEmail) ? registerEmail : '';
  openLoginTab({ email: prefill });
  focusSoon(els.loginEmail);
});

els.changeEmailBtn.addEventListener('click', () => {
  const email = state.loginEmail;
  resetLoginToEmail({ keepNotice: true });
  setNotice(els.loginNotice, '', 'info');
  els.loginEmail.value = email;
  focusSoon(els.loginEmail, { select: true });
});

/* Password visibility toggles --------------------------------------- */

document.querySelectorAll('.pw-toggle').forEach((button) => {
  const target = document.getElementById(button.dataset.target);
  if (!target) return;
  const originalLabel = button.getAttribute('aria-label') || 'Show password';
  button.dataset.showLabel = originalLabel;

  button.addEventListener('click', () => {
    const show = target.type === 'password';
    target.type = show ? 'text' : 'password';
    button.classList.toggle('is-visible', show);
    button.setAttribute('aria-pressed', String(show));
    button.setAttribute('aria-label', show ? originalLabel.replace(/^Show/, 'Hide') : originalLabel);
    target.focus({ preventScroll: true });
  });
});

/* Clear field errors while typing ----------------------------------- */

document.querySelectorAll('.auth-form input').forEach((input) => {
  input.addEventListener('input', () => {
    const field = input.closest('.field');
    if (!field || !field.classList.contains('has-error')) return;
    const errorElement = field.querySelector('.field-error');
    if (errorElement) clearFieldError(input, field, errorElement);
  });
});

/* Login: step 1 — look up the email --------------------------------- */

els.loginEmailForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (els.loginContinueBtn.disabled) return;

  clearFieldError(els.loginEmail, els.loginEmailField, els.loginEmailError);
  setNotice(els.loginNotice, '', 'info');

  const email = els.loginEmail.value.trim().toLowerCase();
  if (!email) {
    setFieldError(els.loginEmail, els.loginEmailField, els.loginEmailError, 'Please enter your email address.');
    els.loginEmail.focus();
    return;
  }
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    setFieldError(
      els.loginEmail,
      els.loginEmailField,
      els.loginEmailError,
      'Enter a valid email address, like you@example.com.',
    );
    els.loginEmail.focus();
    return;
  }

  setLoading(els.loginContinueBtn, true, 'Continuing…');
  try {
    state.loginEmail = email;
    showPasswordStep(email, '');
  } catch (error) {
    setNotice(
      els.loginNotice,
      messageFor(error, 'We could not continue. Please try again.'),
      'error',
    );
  } finally {
    setLoading(els.loginContinueBtn, false);
  }
});

/* Login: step 2 — password ------------------------------------------ */

els.loginPasswordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (els.loginSubmitBtn.disabled) return;

  clearFieldError(els.loginPassword, els.loginPasswordField, els.loginPasswordError);
  const email = state.loginEmail;
  const password = els.loginPassword.value;

  if (!password) {
    setFieldError(els.loginPassword, els.loginPasswordField, els.loginPasswordError, 'Please enter your password.');
    els.loginPassword.focus();
    return;
  }

  setLoading(els.loginSubmitBtn, true, 'Logging in…');
  let succeeded = false;
  try {
    const supabase = await getSupabase();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (data.session) {
      succeeded = true;
      window.location.assign('/app');
      return;
    }

    if (error) {
      setFieldError(
        els.loginPassword,
        els.loginPasswordField,
        els.loginPasswordError,
        error.code === 'invalid_credentials'
          ? 'Incorrect password. Please try again.'
          : error.message || 'We could not log you in. Please try again.',
      );
      els.loginPassword.focus();
      els.loginPassword.select();
      return;
    }

  } catch (error) {
    setNotice(
      els.loginNotice,
      messageFor(error, 'We could not log you in. Please try again.'),
      'error',
    );
  } finally {
    if (!succeeded) setLoading(els.loginSubmitBtn, false);
  }
});

els.forgotPasswordBtn.addEventListener('click', async () => {
  if (els.forgotPasswordBtn.disabled) return;
  const email = state.loginEmail;
  els.forgotPasswordBtn.disabled = true;
  els.forgotPasswordBtn.textContent = 'Sending code…';
  try {
    const supabase = await getSupabase();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/`,
    });
    if (error) {
      setNotice(
        els.loginNotice,
        authErrorMessage(error, 'We could not send a recovery code. Please try again.'),
        'error',
      );
      return;
    }
    showOtpPanel('recovery', email);
  } catch (error) {
    setNotice(
      els.loginNotice,
      messageFor(error, 'We could not send a recovery code. Please try again.'),
      'error',
    );
  } finally {
    els.forgotPasswordBtn.disabled = false;
    els.forgotPasswordBtn.textContent = 'Forgot password?';
  }
});

/* Register ---------------------------------------------------------- */

async function redirectExistingAccountToLogin(email) {
  openLoginTab({
    email,
    notice: 'That email already has an account. Log in with your password instead.',
    noticeType: 'info',
  });
  focusSoon(els.loginContinueBtn);
}

els.registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (els.registerSubmitBtn.disabled) return;

  clearErrors(els.panelRegister);
  setNotice(els.registerNotice, '', 'info');

  const name = els.registerName.value.trim().replace(/\s+/g, ' ');
  const email = els.registerEmail.value.trim().toLowerCase();
  const password = els.registerPassword.value;
  const confirm = els.registerConfirm.value;

  let firstInvalid = null;
  const markInvalid = (input, field, errorElement, message) => {
    setFieldError(input, field, errorElement, message);
    if (!firstInvalid) firstInvalid = input;
  };

  if (!name) {
    markInvalid(els.registerName, els.registerNameField, els.registerNameError, 'Please enter your full name.');
  } else if (name.length > 60) {
    markInvalid(els.registerName, els.registerNameField, els.registerNameError, 'Name must be 60 characters or fewer.');
  }

  if (!email) {
    markInvalid(els.registerEmail, els.registerEmailField, els.registerEmailError, 'Please enter your email address.');
  } else if (email.length > 254 || !EMAIL_RE.test(email)) {
    markInvalid(
      els.registerEmail,
      els.registerEmailField,
      els.registerEmailError,
      'Enter a valid email address, like you@example.com.',
    );
  }

  if (!password) {
    markInvalid(els.registerPassword, els.registerPasswordField, els.registerPasswordError, 'Please create a password.');
  } else if (password.length < 8) {
    markInvalid(
      els.registerPassword,
      els.registerPasswordField,
      els.registerPasswordError,
      'Password must be at least 8 characters.',
    );
  } else if (password.length > 128) {
    markInvalid(
      els.registerPassword,
      els.registerPasswordField,
      els.registerPasswordError,
      'Password must be 128 characters or fewer.',
    );
  }

  if (!confirm) {
    markInvalid(els.registerConfirm, els.registerConfirmField, els.registerConfirmError, 'Please re-enter your password.');
  } else if (confirm !== password) {
    markInvalid(
      els.registerConfirm,
      els.registerConfirmField,
      els.registerConfirmError,
      'Passwords do not match. Please try again.',
    );
  }

  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  setLoading(els.registerSubmitBtn, true, 'Creating account…');
  let succeeded = false;
  try {
    const supabase = await getSupabase();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name },
      },
    });

    if (data.session) {
      succeeded = true;
      window.location.assign('/app');
      return;
    }

    if (data.user && !data.session) {
      succeeded = true;
      setLoading(els.registerSubmitBtn, false);
      showOtpPanel('signup', email);
      return;
    }

    if (error?.code === 'user_already_exists' || /already registered|already exists/i.test(error?.message || '')) {
      setLoading(els.registerSubmitBtn, false);
      await redirectExistingAccountToLogin(email);
      return;
    }

    setNotice(
      els.registerNotice,
      error?.message || 'We could not create your account. Please try again.',
      'error',
    );
  } catch (error) {
    setNotice(
      els.registerNotice,
      messageFor(error, 'We could not create your account. Please try again.'),
      'error',
    );
  } finally {
    if (!succeeded) setLoading(els.registerSubmitBtn, false);
  }
});

els.otpForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (els.otpVerifyBtn.disabled) return;

  clearFieldError(els.otpToken, els.otpTokenField, els.otpTokenError);
  const token = els.otpToken.value.replace(/\D/g, '');
  if (!/^\d{6}$/.test(token)) {
    setFieldError(
      els.otpToken,
      els.otpTokenField,
      els.otpTokenError,
      'Enter the 6-digit code from your email.',
    );
    els.otpToken.focus();
    return;
  }

  setLoading(els.otpVerifyBtn, true, 'Verifying…');
  let succeeded = false;
  try {
    const supabase = await getSupabase();
    const type = state.otpPurpose === 'signup' ? 'signup' : 'recovery';
    const { data, error } = await supabase.auth.verifyOtp({
      email: state.otpEmail,
      token,
      type,
    });
    if (error) {
      setNotice(
        els.otpNotice,
        authErrorMessage(error, 'We could not verify that code. Please try again.'),
        'error',
      );
      return;
    }
    if (type === 'signup') {
      succeeded = true;
      window.location.assign('/app');
      return;
    }
    if (data.session) {
      succeeded = true;
      showRecoveryPasswordPanel();
      return;
    }
    setNotice(els.otpNotice, 'Verification succeeded, but no session was created. Please try again.', 'error');
  } catch (error) {
    setNotice(
      els.otpNotice,
      messageFor(error, 'We could not verify that code. Please try again.'),
      'error',
    );
  } finally {
    if (!succeeded) setLoading(els.otpVerifyBtn, false);
  }
});

els.resendOtpBtn.addEventListener('click', async () => {
  if (els.resendOtpBtn.disabled) return;
  els.resendOtpBtn.disabled = true;
  els.otpResendLabel.textContent = 'Sending…';
  try {
    const supabase = await getSupabase();
    let error;
    if (state.otpPurpose === 'signup') {
      ({ error } = await supabase.auth.resend({
        type: 'signup',
        email: state.otpEmail,
      }));
    } else {
      ({ error } = await supabase.auth.resetPasswordForEmail(state.otpEmail, {
        redirectTo: `${window.location.origin}/`,
      }));
    }
    if (error) {
      setNotice(
        els.otpNotice,
        authErrorMessage(error, 'We could not resend the code. Please try again.'),
        'error',
      );
      return;
    }
    setNotice(els.otpNotice, 'A new code has been sent to your email.', 'success');
    startResendCooldown();
  } catch (error) {
    setNotice(
      els.otpNotice,
      messageFor(error, 'We could not resend the code. Please try again.'),
      'error',
    );
  } finally {
    if (state.cooldownSeconds <= 0) updateResendLabel();
  }
});

els.otpBackBtn.addEventListener('click', () => {
  const email = state.otpEmail;
  const purpose = state.otpPurpose;
  state.authFlow = 'none';
  state.otpPurpose = '';
  clearInterval(state.cooldownTimer);
  state.cooldownTimer = null;
  if (purpose === 'signup') {
    openRegisterTab({ email });
    focusSoon(els.registerName);
  } else {
    openLoginTab({ email });
    focusSoon(els.loginEmail);
  }
});

els.recoveryPasswordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (els.recoveryPasswordSubmitBtn.disabled) return;

  clearErrors(els.recoveryPasswordPanel);
  const password = els.recoveryNewPassword.value;
  const confirm = els.recoveryConfirm.value;
  let firstInvalid = null;
  const markInvalid = (input, field, errorElement, message) => {
    setFieldError(input, field, errorElement, message);
    if (!firstInvalid) firstInvalid = input;
  };
  if (password.length < 8) {
    markInvalid(
      els.recoveryNewPassword,
      els.recoveryNewPasswordField,
      els.recoveryNewPasswordError,
      'Password must be at least 8 characters.',
    );
  } else if (password.length > 128) {
    markInvalid(
      els.recoveryNewPassword,
      els.recoveryNewPasswordField,
      els.recoveryNewPasswordError,
      'Password must be 128 characters or fewer.',
    );
  }
  if (!confirm) {
    markInvalid(
      els.recoveryConfirm,
      els.recoveryConfirmField,
      els.recoveryConfirmError,
      'Please re-enter your new password.',
    );
  } else if (confirm !== password) {
    markInvalid(
      els.recoveryConfirm,
      els.recoveryConfirmField,
      els.recoveryConfirmError,
      'Passwords do not match. Please try again.',
    );
  }
  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  setLoading(els.recoveryPasswordSubmitBtn, true, 'Updating…');
  let succeeded = false;
  try {
    const supabase = await getSupabase();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setNotice(
        els.recoveryPasswordNotice,
        authErrorMessage(error, 'We could not update your password. Please try again.'),
        'error',
      );
      return;
    }
    succeeded = true;
    state.authFlow = 'none';
    setNotice(els.recoveryPasswordNotice, 'Password updated. Opening your planner…', 'success');
    window.setTimeout(() => window.location.assign('/app'), 900);
  } catch (error) {
    setNotice(
      els.recoveryPasswordNotice,
      messageFor(error, 'We could not update your password. Please try again.'),
      'error',
    );
  } finally {
    if (!succeeded) setLoading(els.recoveryPasswordSubmitBtn, false);
  }
});

els.recoveryBackBtn.addEventListener('click', async () => {
  const email = state.otpEmail;
  state.authFlow = 'none';
  let signOutError = '';
  try {
    const supabase = await getSupabase();
    await supabase.auth.signOut();
  } catch (error) {
    signOutError = messageFor(error, 'We could not sign out. You can still log in again.');
  }
  openLoginTab({
    email,
    notice: signOutError,
    noticeType: signOutError ? 'error' : 'info',
  });
  focusSoon(els.loginEmail);
});

/* Initial state ----------------------------------------------------- */

const params = new URLSearchParams(window.location.search);
if (params.get('expired') === '1') {
  setNotice(els.loginNotice, 'Your session has ended. Please log in again to continue.', 'info');
}

getSupabase()
  .then((supabase) => {
    supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session) {
        state.authFlow = 'recovery';
        showRecoveryPasswordPanel();
        window.history.replaceState({}, '', '/');
        return;
      }
      if (
        session &&
        state.authFlow !== 'recovery' &&
        !isRecoveryUrl()
      ) {
        window.location.assign('/app');
      }
    });
    return supabase.auth.getSession();
  })
  .then(({ data }) => {
    if (
      data.session &&
      state.authFlow !== 'recovery' &&
      !isRecoveryUrl()
    ) {
      window.location.assign('/app');
    }
  })
  .catch((error) => {
    setNotice(els.loginNotice, error?.message || 'Authentication is unavailable.', 'error');
  });
