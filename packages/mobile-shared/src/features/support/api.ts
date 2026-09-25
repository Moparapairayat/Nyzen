import { apiV2 } from '../../lib/api/client';
import { UI_ROUTES } from '../../lib/api/routes';
import { get, post, uploadForm, type UploadFile, type UploadOptions } from '../../lib/api/transport';

export const supportApi = {
  getFaq() {
    return get<{ faq: any[] }>(UI_ROUTES.app.faq, undefined, apiV2);
  },
  getSupportTickets() {
    return get<{ tickets: any[]; pagination?: any }>(UI_ROUTES.tickets.list, undefined, apiV2);
  },
  getSupportTicketDetails(id: string | number) {
    return get<{ ticket: any; replies: any[] }>(UI_ROUTES.tickets.view(id), undefined, apiV2);
  },
  createSupportTicket(payload: Record<string, any>) {
    return post<Record<string, any>>(UI_ROUTES.tickets.create, payload, apiV2);
  },
  uploadSupportTicketAttachment(file: UploadFile, options?: UploadOptions) {
    return uploadForm(
      apiV2,
      UI_ROUTES.tickets.upload,
      'file',
      {
        uri: file.uri,
        name: file.name ?? `attachment-${Date.now()}`,
        type: file.type ?? 'application/octet-stream',
      },
      options,
    );
  },
  replySupportTicket(id: string | number, payload: Record<string, any>) {
    return post<Record<string, any>>(UI_ROUTES.tickets.reply(id), payload, apiV2);
  },
  closeSupportTicket(id: string | number) {
    return post<Record<string, any>>(UI_ROUTES.tickets.close(id), undefined, apiV2);
  },
};
