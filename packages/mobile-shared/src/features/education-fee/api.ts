import { apiV2 } from '../../lib/api/client';
import { UI_ROUTES } from '../../lib/api/routes';
import { ensureSuccess } from '../../lib/api/helpers';
import { get } from '../../lib/api/transport';
import type { ApiResponse } from '../../lib/api/types';

export const educationFeeApi = {
  getEducationFeeCatalog() {
    return get<Record<string, any>>(UI_ROUTES.education.create, undefined, apiV2);
  },
  getEducationFeePreview(params: {
    institution_id?: string;
    institution_name?: string;
    fee_type: string;
    student_id: string;
    student_name?: string;
    program?: string;
    academic_session?: string;
    amount: number;
    currency?: string;
  }) {
    return get<Record<string, any>>(UI_ROUTES.education.preview, params, apiV2);
  },
  createEducationFee(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `education-fee:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.education.store, payload, {
        headers: { 'Idempotency-Key': key },
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
};
