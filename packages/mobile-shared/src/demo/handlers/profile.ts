import { type DemoResult, type DemoRoutes, type RequestConfig, clone, ok, state } from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.user.userInfo) return ok({ user: clone(state.user) });
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.user.profileSetting) {
    state.user = {
      ...state.user,
      ...payload,
      firstname: payload.firstname ?? payload.first_name ?? state.user.firstname,
      lastname: payload.lastname ?? payload.last_name ?? state.user.lastname,
    };
    return ok({ user: clone(state.user) });
  }
  if (path === UI_ROUTES.user.profileAvatarUpload) {
    const seed = Date.now();
    const mockUrl = `https://i.pravatar.cc/240?u=${seed}`;
    state.user = {
      ...state.user,
      image: mockUrl,
      avatar: mockUrl,
      image_url: mockUrl,
      profile_image: mockUrl,
      image_src: mockUrl,
    };
    return ok({
      message: 'Profile photo updated successfully.',
      avatar: {
        path: null,
        url: mockUrl,
      },
      user: clone(state.user),
    });
  }

  if (path === UI_ROUTES.user.deleteAccount) {
    return ok({ ok: true });
  }

  return undefined;
}

export const profileRoutes: DemoRoutes = { get, post };
