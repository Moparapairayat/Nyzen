import { apiV2 } from '../../lib/api/client';
import { UI_ROUTES } from '../../lib/api/routes';
import { ensureSuccess } from '../../lib/api/helpers';
import { get } from '../../lib/api/transport';
import type { ApiResponse } from '../../lib/api/types';

export const rewardsApi = {
  getRewardsOverview() {
    return get<Record<string, any>>(UI_ROUTES.benefits.rewardsOverview, undefined, apiV2);
  },
  getRewardsHistory() {
    return get<Record<string, any>>(UI_ROUTES.benefits.rewardsHistory, undefined, apiV2);
  },
  getRewardsRedeemCatalog() {
    return get<Record<string, any>>(UI_ROUTES.benefits.rewardsRedeem, undefined, apiV2);
  },
  redeemRewardsPoints(
    payload: { points: number; option_id?: string; option_title?: string; note?: string },
    idempotencyKey?: string,
  ) {
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.benefits.rewardsRedeemSubmit, payload, {
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getRewardsEarnData() {
    return get<Record<string, any>>(UI_ROUTES.benefits.rewardsEarn, undefined, apiV2);
  },
};
