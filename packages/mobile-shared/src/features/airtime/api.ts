import { apiV2 } from '../../lib/api/client';
import { UI_ROUTES } from '../../lib/api/routes';
import { ensureSuccess } from '../../lib/api/helpers';
import { get } from '../../lib/api/transport';
import type { ApiResponse } from '../../lib/api/types';

export const airtimeApi = {
  getAirtimeCountries() {
    return get<Record<string, any>>(UI_ROUTES.airtime.countries, undefined, apiV2);
  },
  getAirtimeOperatorsByCountry(countryCode: string) {
    return get<Record<string, any>>(UI_ROUTES.airtime.operatorsByCountry(countryCode), undefined, apiV2);
  },
  detectAirtimeOperator(payload: { country_code: string; phone_number: string; calling_code?: string }) {
    return get<Record<string, any>>(UI_ROUTES.airtime.detectOperator, payload, apiV2);
  },
  createAirtimeTopup(
    payload: {
      country_code: string;
      phone_number: string;
      operator_id: number;
      operator_name?: string;
      amount: number;
      pin: string;
      note?: string;
      custom_identifier?: string;
    },
    idempotencyKey?: string,
  ) {
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.airtime.store, payload, {
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getAirtimeHistory() {
    return get<Record<string, any>>(UI_ROUTES.airtime.history, { page: 1, limit: 100 }, apiV2);
  },
};
