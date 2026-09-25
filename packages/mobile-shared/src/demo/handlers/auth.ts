import {
  DEMO_CONTACTS,
  type DemoResult,
  type DemoRoutes,
  type RequestConfig,
  authData,
  clone,
  ok,
  state,
} from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.v2Auth.me) return ok({ user: clone(state.user) });
  if (path === UI_ROUTES.v2Auth.securityStatus) {
    return ok({
      has_transaction_pin: true,
      biometric_enabled: state.biometricEnabled,
      two_factor_enabled: Boolean((state.user as any)?.two_factor_enabled ?? false),
      login_alerts: Boolean((state.notificationSettings as any)?.login_alerts ?? true),
    });
  }
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.v2Auth.checkMobile) {
    // Only the demo people already "have" a number; any other one is free.
    const digits = String(payload.mobile_number ?? '').replace(/\D/g, '');
    const last10 = (value: string) => value.replace(/\D/g, '').slice(-10);
    const taken = [state.user.mobile, ...DEMO_CONTACTS.map((contact) => contact.mobile)].some(
      (mobile) => Boolean(mobile) && last10(String(mobile)) === last10(digits),
    );
    return ok({
      country_code: String(payload.country_code ?? '')
        .trim()
        .toUpperCase(),
      mobile_number: digits,
      phone: digits,
      available: !taken,
      expected_digits: null,
    });
  }
  if (path === UI_ROUTES.v2Auth.checkUsername) {
    const username = String(payload.username ?? '').trim();
    return ok({ username, available: username.toLowerCase() !== 'admin' });
  }
  if (path === UI_ROUTES.v2Auth.checkEmail || path === UI_ROUTES.v2Auth.registerDraftStatus) {
    return ok({
      email: String(payload.email ?? '')
        .trim()
        .toLowerCase(),
      available: true,
      draft_exists: false,
      draft: null,
      resume: null,
      recoverable_existing_account: false,
    });
  }
  if (path === UI_ROUTES.v2Auth.registerDraftReset)
    return ok({
      ok: true,
      email: String(payload.email ?? '')
        .trim()
        .toLowerCase(),
    });
  if (path === UI_ROUTES.v2Auth.updateRegisterDraft)
    return ok({
      ok: true,
      draft: { ...payload, step: 'security_pin', expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString() },
    });
  if (path === UI_ROUTES.v2Auth.registerOtpStart) {
    state.registerRequestId = `register-request-${Date.now()}`;
    return ok({
      request_id: state.registerRequestId,
      sent_to: {
        email: String(payload.email ?? '')
          .trim()
          .toLowerCase(),
        phone: String(payload.phone ?? payload.mobile_number ?? '').trim() || undefined,
      },
      expires_in_seconds: 300,
      resend_in_seconds: 30,
      remaining_resends: 5,
      remaining_attempts: 5,
      dev_codes: { email_otp: '123456', phone_otp: '123456' },
    });
  }
  if (path === UI_ROUTES.v2Auth.registerOtpVerify)
    return ok({
      verification_token: `register-token-${Date.now()}`,
      expires_in_seconds: 600,
      draft: { step: 'security_pin' },
    });
  if (path === UI_ROUTES.v2Auth.register) {
    state.user = {
      ...state.user,
      firstname: payload.first_name ?? state.user.firstname,
      lastname: payload.last_name ?? state.user.lastname,
      username: payload.username ?? state.user.username,
      email: payload.email ?? state.user.email,
      mobile: payload.mobile_number ?? state.user.mobile,
      kv: 0,
      profile_completeness: { ...(state.user as any).profile_completeness, next_step: 'complete_kyc' },
    };
    state.token = `demo-access-${Date.now()}`;
    state.refreshToken = `demo-refresh-${Date.now()}`;
    return ok(authData());
  }
  if (path === UI_ROUTES.v2Auth.loginStart) {
    state.loginChallengeId = `login-challenge-${Date.now()}`;
    if (payload.email) state.user = { ...state.user, email: String(payload.email).trim().toLowerCase() };
    return ok({
      challenge_id: state.loginChallengeId,
      email: state.user.email,
      expires_in_seconds: 300,
      resend_in_seconds: 30,
      remaining_resends: 5,
      remaining_attempts: 5,
      next_step: 'email_otp',
      dev_code: '123456',
    });
  }
  if (path === UI_ROUTES.v2Auth.loginVerifyEmailOtp)
    return ok({
      challenge_id: String(payload.challenge_id ?? state.loginChallengeId),
      next_step: 'pin',
      expires_in_seconds: 300,
    });
  if (path === UI_ROUTES.v2Auth.loginResendEmailOtp) {
    return ok({
      challenge_id: String(payload.challenge_id ?? state.loginChallengeId),
      email: state.user.email,
      expires_in_seconds: 300,
      resend_in_seconds: 30,
      remaining_resends: 5,
      remaining_attempts: 5,
      next_step: 'email_otp',
      dev_code: '123456',
    });
  }
  if (path === UI_ROUTES.v2Auth.login || path === UI_ROUTES.v2Auth.loginVerifyPin) {
    state.token = `demo-access-${Date.now()}`;
    state.refreshToken = `demo-refresh-${Date.now()}`;
    return ok(authData());
  }
  if (path === UI_ROUTES.v2Auth.refresh) {
    state.token = `demo-access-${Date.now()}`;
    return ok(authData());
  }
  if (path === UI_ROUTES.v2Auth.passwordResetStart || path === UI_ROUTES.v2Auth.pinResetStart) {
    return ok({
      reset_id: `${path === UI_ROUTES.v2Auth.pinResetStart ? 'pin' : 'password'}-reset-${Date.now()}`,
      sent_to: {
        email: String(payload.email ?? '')
          .trim()
          .toLowerCase(),
      },
      expires_in_seconds: 300,
      resend_in_seconds: 30,
      remaining_resends: 5,
      remaining_attempts: 5,
      dev_code: '123456',
    });
  }
  if (path === UI_ROUTES.v2Auth.passwordResetVerify || path === UI_ROUTES.v2Auth.pinResetVerify) {
    state.resetToken = `reset-token-${Date.now()}`;
    return ok({ reset_token: state.resetToken, expires_in_seconds: 600 });
  }
  if (path === UI_ROUTES.v2Auth.passwordResetConfirm || path === UI_ROUTES.v2Auth.pinResetConfirm)
    return ok({ ok: true });
  if (path === UI_ROUTES.v2Auth.authentication)
    return ok({
      sent_to: String(payload.phone ?? payload.email ?? payload.mobile_number ?? 'demo@nyzen.app'),
      channel: payload.channel ?? 'email',
    });
  if (path === UI_ROUTES.v2Auth.verifyOtp)
    return ok({
      access_token: state.token,
      refresh_token: state.refreshToken,
      token_type: 'Bearer',
      user: clone(state.user),
    });
  if (path === UI_ROUTES.v2Auth.checkToken)
    return ok({ token: String(payload.token ?? state.token), user: clone(state.user) });
  if (path === UI_ROUTES.v2Auth.securityChangePassword || path === UI_ROUTES.v2Auth.securityChangePin)
    return ok({ ok: true });
  if (path === UI_ROUTES.v2Auth.securityBiometric) {
    state.biometricEnabled = Boolean(payload.enabled);
    return ok({ biometric_enabled: state.biometricEnabled });
  }
  if (path === UI_ROUTES.v2Auth.securityTwoFactor) {
    const enabled = Boolean(payload.enabled);
    state.user = { ...state.user, two_factor_enabled: enabled };
    return ok({ two_factor_enabled: enabled });
  }
  if (path === UI_ROUTES.v2Auth.logout) return ok({ ok: true });

  return undefined;
}

export const authRoutes: DemoRoutes = { get, post };
