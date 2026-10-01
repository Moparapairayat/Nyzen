import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppIcon } from '../../../ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { getApiMessage } from '../../../lib/api/helpers';
import { supportApi } from '../api';
import { useAuth } from '../../../app/providers/AuthProvider';
import {
  ActionButton,
  DetailCard,
  EmptyState,
  FormField,
  HeaderIconButton,
  PageHeader,
  Panel,
  SectionLabel,
  ServiceNote,
  fonts,
  radius,
  spacing,
} from '../../../ui';
import { TICKET_STATUS_LABEL, ticketStatus } from '../supportData';
import { useTheme } from '../../../lib/hooks/useTheme';

type RouteParams = {
  ticketId?: string | number;
};

type UploadedAttachment = {
  key: string;
  name?: string;
  url?: string | null;
  content_type?: string;
  size?: number;
};
type AttachmentUploadFile = {
  uri: string;
  name?: string;
  type?: string;
};
type UploadQueueItem = {
  id: string;
  file: AttachmentUploadFile;
  name: string;
  isImage: boolean;
  previewUri?: string;
  status: 'queued' | 'uploading' | 'failed';
  progress: number;
  error?: string;
};
const MAX_ATTACHMENT_COUNT = 5;
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const ALLOWED_ATTACHMENT_MIME_TYPES = new Set(['application/pdf', 'text/plain']);

function normalize(value: unknown) {
  return String(value ?? '').trim().toLowerCase();
}

function isAllowedAttachmentType(mimeType?: string | null) {
  const normalized = String(mimeType ?? '').trim().toLowerCase();
  if (!normalized) return false;
  if (normalized.startsWith('image/')) return true;
  return ALLOWED_ATTACHMENT_MIME_TYPES.has(normalized);
}

function isImageAttachment(item: {
  name?: string;
  key?: string;
  url?: string | null;
  content_type?: string;
}) {
  const mime = String(item.content_type ?? '').trim().toLowerCase();
  if (mime.startsWith('image/')) return true;
  const source = `${item.name ?? ''} ${item.key ?? ''} ${item.url ?? ''}`.toLowerCase();
  return /\.(png|jpe?g|webp|gif|heic|bmp)(\?|$)/.test(source);
}

/** "HIGH" or "high" reads as "High". */
function titleCase(value: unknown) {
  const text = String(value ?? '').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1).toLowerCase() : '—';
}

function isImageFile(mimeType?: string | null, fileName?: string | null) {
  const mime = String(mimeType ?? '').trim().toLowerCase();
  if (mime.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|heic|bmp)$/i.test(String(fileName ?? '').trim());
}

export function TicketDetailsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [message, setMessage] = useState('');
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [formError, setFormError] = useState('');
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const queueRef = useRef<UploadQueueItem[]>([]);
  const processingQueueRef = useRef(false);
  const uploadControllersRef = useRef<Record<string, AbortController>>({});
  const canceledUploadsRef = useRef<Set<string>>(new Set());

  const params = (route.params ?? {}) as RouteParams;
  const ticketId = String(params.ticketId ?? '').trim();

  const query = useQuery({
    queryKey: ['support-ticket-details', ticketId],
    queryFn: () => supportApi.getSupportTicketDetails(ticketId),
    enabled: Boolean(ticketId),
  });

  const ticket = query.data?.ticket;
  const replies = Array.isArray(query.data?.replies) ? query.data.replies : [];
  const isClosed = normalize(ticket?.status) === 'closed';

  const replyMutation = useMutation({
    mutationFn: async (payload: { message: string; attachments?: string[] }) => {
      return supportApi.replySupportTicket(ticketId, payload);
    },
    onSuccess: async () => {
      setMessage('');
      setAttachments([]);
      setUploadQueue([]);
      queueRef.current = [];
      setFormError('');
      await queryClient.invalidateQueries({ queryKey: ['support-ticket-details', ticketId] });
      await queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
    },
    onError: (error: any) => {
      const apiMessage =
        getApiMessage(error?.response?.message) ??
        getApiMessage(error?.response?.data?.message) ??
        error?.message ??
        'Failed to send reply.';
      setFormError(apiMessage);
    },
  });

  const setQueueState = useCallback((updater: (prev: UploadQueueItem[]) => UploadQueueItem[]) => {
    setUploadQueue((prev) => {
      const next = updater(prev);
      queueRef.current = next;
      return next;
    });
  }, []);

  const updateQueueItem = useCallback(
    (id: string, patch: Partial<UploadQueueItem>) => {
      setQueueState((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    },
    [setQueueState],
  );

  const removeQueueItem = useCallback(
    (id: string) => {
      delete uploadControllersRef.current[id];
      canceledUploadsRef.current.delete(id);
      setQueueState((prev) => prev.filter((item) => item.id !== id));
    },
    [setQueueState],
  );

  const cancelQueueItem = useCallback(
    (id: string) => {
      const controller = uploadControllersRef.current[id];
      if (controller) {
        canceledUploadsRef.current.add(id);
        controller.abort();
      }
      removeQueueItem(id);
    },
    [removeQueueItem],
  );

  const processQueue = useCallback(async () => {
    if (processingQueueRef.current) return;
    processingQueueRef.current = true;

    try {
      while (true) {
        const next = queueRef.current.find((item) => item.status === 'queued');
        if (!next) break;

        updateQueueItem(next.id, { status: 'uploading', progress: 0, error: undefined });

        const controller = new AbortController();
        uploadControllersRef.current[next.id] = controller;

        try {
          const data = await supportApi.uploadSupportTicketAttachment(next.file, {
            onProgress: (percent) => {
              updateQueueItem(next.id, { progress: percent });
            },
            signal: controller.signal,
          });
          const attachment = data?.attachment as UploadedAttachment | undefined;
          if (!attachment?.key) {
            throw new Error('Invalid attachment response.');
          }

          setAttachments((prev) => {
            if (prev.some((item) => item.key === attachment.key)) return prev;
            return [...prev, attachment].slice(0, MAX_ATTACHMENT_COUNT);
          });
          removeQueueItem(next.id);
        } catch (error: any) {
          if (canceledUploadsRef.current.has(next.id)) {
            canceledUploadsRef.current.delete(next.id);
            removeQueueItem(next.id);
            continue;
          }
          const apiMessage =
            getApiMessage(error?.response?.message) ??
            getApiMessage(error?.response?.data?.message) ??
            error?.message ??
            'Failed to upload attachment.';
          updateQueueItem(next.id, {
            status: 'failed',
            progress: 0,
            error: apiMessage,
          });
        } finally {
          delete uploadControllersRef.current[next.id];
        }
      }
    } finally {
      processingQueueRef.current = false;
    }
  }, [removeQueueItem, updateQueueItem]);

  const closeMutation = useMutation({
    mutationFn: async () => supportApi.closeSupportTicket(ticketId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['support-ticket-details', ticketId] });
      await queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
    },
  });

  const handleReply = () => {
    const trimmed = message.trim();
    if (!trimmed) {
      setFormError('Reply message is required.');
      return;
    }
    if (!ticketId) {
      setFormError('Invalid ticket.');
      return;
    }
    setFormError('');
    replyMutation.mutate({
      message: trimmed,
      attachments: attachments.map((item) => item.key),
    });
  };

  const handleClose = () => {
    if (!ticketId || isClosed || closeMutation.isPending) return;
    Alert.alert('Close Ticket', 'Are you sure you want to close this ticket?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Close', style: 'destructive', onPress: () => closeMutation.mutate() },
    ]);
  };

  const handleAddAttachment = async () => {
    if (isClosed) return;
    const usedSlots = attachments.length + uploadQueue.length;
    if (usedSlots >= MAX_ATTACHMENT_COUNT) {
      Alert.alert('Limit Reached', `You can attach up to ${MAX_ATTACHMENT_COUNT} files.`);
      return;
    }
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['image/*', 'application/pdf', 'text/plain'],
      copyToCacheDirectory: true,
      multiple: true,
    });
    if (picked.canceled || !picked.assets?.length) return;

    const availableSlots = Math.max(0, MAX_ATTACHMENT_COUNT - usedSlots);
    const filesToQueue = picked.assets.slice(0, availableSlots);
    const rejectedMessages: string[] = [];
    const queueItems: UploadQueueItem[] = [];

    filesToQueue.forEach((file, index) => {
      const displayName = file.name || `attachment-${Date.now()}-${index + 1}`;
      if (!isAllowedAttachmentType(file.mimeType)) {
        rejectedMessages.push(`${displayName}: unsupported type`);
        return;
      }
      const size = Number(file.size ?? 0);
      if (size > MAX_ATTACHMENT_BYTES) {
        rejectedMessages.push(`${displayName}: larger than 8MB`);
        return;
      }

      queueItems.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${index}`,
        file: {
          uri: file.uri,
          name: file.name,
          type: file.mimeType ?? 'application/octet-stream',
        },
        name: displayName,
        isImage: isImageFile(file.mimeType, file.name),
        previewUri: file.uri,
        status: 'queued',
        progress: 0,
      });
    });

    if (queueItems.length > 0) {
      setQueueState((prev) => [...prev, ...queueItems]);
      void processQueue();
    }

    if (picked.assets.length > filesToQueue.length) {
      rejectedMessages.push(`Only ${availableSlots} more file(s) can be added right now.`);
    }
    if (rejectedMessages.length > 0) {
      Alert.alert('Some Files Were Skipped', rejectedMessages.slice(0, 4).join('\n'));
    }
  };

  const handleRemoveAttachment = (key: string) => {
    setAttachments((prev) => prev.filter((item) => item.key !== key));
  };

  const openAttachment = async (url?: string | null) => {
    if (!url) {
      Alert.alert('Attachment Unavailable', 'Attachment link is unavailable. Pull to refresh and retry.');
      return;
    }

    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Couldn’t open the attachment', 'Try again in a moment.');
    }
  };

  const handleRetryQueuedAttachment = (id: string) => {
    setQueueState((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              status: 'queued',
              progress: 0,
              error: undefined,
            }
          : item,
      ),
    );
    void processQueue();
  };

  const hasActiveUploads = uploadQueue.some(
    (item) => item.status === 'queued' || item.status === 'uploading',
  );
  const usedAttachmentSlots = attachments.length + uploadQueue.length;

  const myUser = session?.user as Record<string, any> | undefined;
  const myId = normalize(myUser?.id);
  const myEmail = normalize(myUser?.email);
  const myUsername = normalize(myUser?.username);

  const isMyReply = (item: any) => {
    const sender = item?.sender ?? {};
    const senderId = normalize(sender.id);
    if (myId && senderId && myId === senderId) return true;
    const senderEmail = normalize(sender.email);
    if (myEmail && senderEmail && myEmail === senderEmail) return true;
    const senderUsername = normalize(sender.username);
    if (myUsername && senderUsername && myUsername === senderUsername) return true;
    return false;
  };

  return (
    <SafeAreaView style={styles.safe}>
      <PageHeader
        title={ticket?.ticket ? `Ticket #${ticket.ticket}` : 'Ticket'}
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
        right={
          <HeaderIconButton icon="refresh" label="Refresh" onPress={() => void query.refetch()} busy={query.isRefetching} />
        }
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl colors={[colors.primary]} progressBackgroundColor={colors.surface} refreshing={query.isFetching} onRefresh={query.refetch} tintColor={colors.primary} />}
      >
        {!ticketId ? (
          <ServiceNote tone="danger">This ticket link is incomplete. Open it again from My tickets.</ServiceNote>
        ) : null}

        {query.isLoading ? <ActivityIndicator style={styles.loader} color={colors.primary} /> : null}

        {!query.isLoading && ticket ? (
          <>
            <View style={styles.summary}>
              <Text style={styles.subject}>{ticket.subject ?? 'Support request'}</Text>
              <View style={[styles.statusPill, isClosed && styles.statusPillClosed]}>
                <Text style={[styles.statusPillText, isClosed && styles.statusPillTextClosed]}>
                  {TICKET_STATUS_LABEL[ticketStatus(ticket.status_text ?? ticket.status)]}
                </Text>
              </View>
            </View>
            <DetailCard
              rows={[
                { label: 'Priority', value: titleCase(ticket.priority_text ?? ticket.priority) },
                { label: 'Opened', value: String(ticket.created_at_diff ?? ticket.created_at ?? '—') },
                { label: 'Last update', value: String(ticket.last_reply ?? ticket.last_reply_at ?? '—') },
              ]}
            />

            <SectionLabel>Conversation</SectionLabel>
            <Panel>
              {replies.length === 0 ? (
                <EmptyState icon="chat" title="No replies yet" subtitle="The answer from our team will appear here." />
              ) : (
                replies.map((item: any) => {
                  const mine = isMyReply(item);
                  const replyAttachments = Array.isArray(item.attachments) ? item.attachments : [];
                  return (
                    <View key={item.id ?? `${item.created_at}-${item.message}`} style={[styles.replyRow, mine ? styles.replyRowMine : styles.replyRowOther]}>
                      <View style={styles.replyHeader}>
                        <Text style={styles.replySender}>
                          {mine ? 'You' : item?.sender?.name ?? item?.sender?.username ?? 'Support'}
                        </Text>
                        <Text style={styles.replyTime}>{item.created_at_diff ?? item.created_at ?? ''}</Text>
                      </View>
                      <Text style={styles.replyMessage}>{item.message ?? ''}</Text>

                      {replyAttachments.length > 0 ? (
                        <View style={styles.replyAttachmentList}>
                          {replyAttachments.map((attachment: any) => {
                            const key = typeof attachment === 'string' ? attachment : String(attachment?.key ?? attachment?.url ?? '');
                            const url = typeof attachment === 'string' ? undefined : (attachment?.url as string | undefined);
                            const name =
                              typeof attachment === 'string'
                                ? attachment.split('/').pop() ?? 'Attachment'
                                : attachment?.name ?? key.split('/').pop() ?? 'Attachment';
                            const imageLike = isImageAttachment({
                              key,
                              url,
                              name,
                              content_type: typeof attachment === 'string' ? undefined : attachment?.content_type,
                            });
                            return (
                              <Pressable
                                key={key || name}
                                style={styles.replyAttachment}
                                onPress={() =>
                                  imageLike && url ? setPreviewUri(url) : openAttachment(url)
                                }
                              >
                                {imageLike && url ? (
                                  <Image source={{ uri: url }} style={styles.replyAttachmentPreview} />
                                ) : (
                                  <AppIcon ionicon="document-outline" size={14} color={colors.primary} />
                                )}
                                <Text style={styles.replyAttachmentName} numberOfLines={1}>
                                  {name}
                                </Text>
                                {url ? <AppIcon ionicon="open-outline" size={13} color={colors.primary} /> : null}
                              </Pressable>
                            );
                          })}
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}
            </Panel>

            <SectionLabel>{isClosed ? 'Ticket closed' : 'Reply'}</SectionLabel>
            <Panel>
              {isClosed ? (
                <Text style={styles.helperText}>This ticket is closed. You can open a new ticket for further support.</Text>
              ) : (
                <>
                  <FormField
                    label="Message"
                    placeholder="Write your reply"
                    value={message}
                    onChangeText={setMessage}
                    autoCapitalize="sentences"
                    autoCorrect
                    multiline
                    style={styles.messageInput}
                  />

                  <View style={styles.attachHeader}>
                    <Text style={styles.sectionLabel}>
                      Attachments ({usedAttachmentSlots}/{MAX_ATTACHMENT_COUNT})
                    </Text>
                    <Pressable
                      style={[
                        styles.attachButton,
                        usedAttachmentSlots >= MAX_ATTACHMENT_COUNT && styles.attachButtonDisabled,
                      ]}
                      onPress={handleAddAttachment}
                      disabled={usedAttachmentSlots >= MAX_ATTACHMENT_COUNT}
                    >
                      <AppIcon ionicon="attach-outline" size={16} color={colors.primary} />
                      <Text style={styles.attachButtonText}>Add File</Text>
                    </Pressable>
                  </View>

                  {attachments.length > 0 ? (
                    <View style={styles.attachmentList}>
                      {attachments.map((attachment) => (
                        <View key={attachment.key} style={styles.attachmentRow}>
                          {isImageAttachment(attachment) && attachment.url ? (
                            <Pressable onPress={() => setPreviewUri(attachment.url ?? null)}>
                              <Image source={{ uri: attachment.url }} style={styles.attachmentPreview} />
                            </Pressable>
                          ) : (
                            <AppIcon ionicon="document-text-outline" size={16} color={colors.primary} />
                          )}
                          <Text style={styles.attachmentName} numberOfLines={1}>
                            {attachment.name ?? attachment.key.split('/').pop() ?? 'Attachment'}
                          </Text>
                          <Pressable
                            onPress={() => handleRemoveAttachment(attachment.key)}
                            style={styles.removeAttachmentButton}
                          >
                            <AppIcon ionicon="close" size={16} color={colors.danger} />
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {uploadQueue.length > 0 ? (
                    <View style={styles.uploadQueueWrap}>
                      <Text style={styles.uploadQueueTitle}>Upload Queue</Text>
                      {uploadQueue.map((item) => (
                        <View key={item.id} style={styles.queueItemRow}>
                          {item.isImage && item.previewUri ? (
                            <Pressable onPress={() => setPreviewUri(item.previewUri ?? null)}>
                              <Image source={{ uri: item.previewUri }} style={styles.queuePreview} />
                            </Pressable>
                          ) : (
                            <View style={styles.queuePreviewFallback}>
                              <AppIcon ionicon="document-outline" size={14} color={colors.primary} />
                            </View>
                          )}
                          <View style={styles.queueItemMeta}>
                            <Text style={styles.queueItemName} numberOfLines={1}>
                              {item.name}
                            </Text>
                            <Text style={styles.queueItemStatus}>
                              {item.status === 'uploading'
                                ? `Uploading ${item.progress}%`
                                : item.status === 'failed'
                                  ? item.error ?? 'Upload failed'
                                  : 'Waiting in queue'}
                            </Text>
                            {item.status === 'uploading' ? (
                              <View style={styles.queueProgressTrack}>
                                <View
                                  style={[styles.queueProgressFill, { width: `${item.progress}%` }]}
                                />
                              </View>
                            ) : null}
                          </View>
                          <View style={styles.queueItemActions}>
                            {item.status === 'failed' ? (
                              <Pressable
                                onPress={() => handleRetryQueuedAttachment(item.id)}
                                style={styles.queueActionButton}
                              >
                                <AppIcon ionicon="refresh-outline" size={14} color={colors.primary} />
                              </Pressable>
                            ) : null}
                            <Pressable
                              onPress={() =>
                                item.status === 'uploading'
                                  ? cancelQueueItem(item.id)
                                  : removeQueueItem(item.id)
                              }
                              style={styles.queueActionButton}
                            >
                              <AppIcon
                                ionicon={item.status === 'uploading' ? 'stop-circle-outline' : 'close'}
                                size={14}
                                color={colors.danger}
                              />
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  <View style={styles.actions}>
                    <ActionButton
                      label={hasActiveUploads ? 'Waiting for uploads…' : 'Send reply'}
                      loading={replyMutation.isPending}
                      loadingLabel="Sending…"
                      onPress={handleReply}
                      disabled={hasActiveUploads}
                    />
                    <ActionButton
                      label="Close ticket"
                      tone="secondary"
                      loading={closeMutation.isPending}
                      loadingLabel="Closing…"
                      onPress={handleClose}
                    />
                  </View>
                </>
              )}

              {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
            </Panel>
            {isClosed ? (
              <View style={styles.actions}>
                <ActionButton label="Open a new ticket" onPress={() => navigation.navigate('NewTicketScreen')} />
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <Modal
        visible={Boolean(previewUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewUri(null)}
      >
        <View style={styles.previewBackdrop}>
          <Pressable style={styles.previewCloseButton} onPress={() => setPreviewUri(null)}>
            <AppIcon ionicon="close" size={22} color={colors.text} />
          </Pressable>
          {previewUri ? <Image source={{ uri: previewUri }} style={styles.previewImage} resizeMode="contain" /> : null}
          <Pressable style={styles.previewOpenButton} onPress={() => openAttachment(previewUri)}>
            <AppIcon ionicon="open-outline" size={15} color={colors.primary} />
            <Text style={styles.previewOpenButtonText}>Open Original</Text>
          </Pressable>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: spacing.m,
      paddingBottom: spacing.xxl,
    },
    loader: {
      marginTop: spacing.xl,
    },
    summary: {
      marginTop: spacing.s,
      marginBottom: spacing.m,
      alignItems: 'flex-start',
      gap: spacing.s,
    },
    subject: {
      fontSize: 22,
      lineHeight: 28,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    statusPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.max,
      backgroundColor: colors.primarySoft,
    },
    statusPillClosed: {
      backgroundColor: colors.surfaceAlt,
    },
    statusPillText: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    statusPillTextClosed: {
      color: colors.muted,
    },
    messageInput: {
      minHeight: 96,
      paddingTop: spacing.s + 4,
      textAlignVertical: 'top',
    },
    actions: {
      marginTop: spacing.m,
      gap: spacing.s,
    },
    replyRow: {
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: radius.l,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.s,
      marginBottom: spacing.s,
      backgroundColor: colors.surfaceAlt,
    },
    replyRowMine: {
      borderColor: colors.primarySoft,
      backgroundColor: colors.primarySoft,
    },
    replyRowOther: {
      borderColor: colors.borderLight,
    },
    replyHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.s,
      marginBottom: spacing.xs,
    },
    replySender: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    replyTime: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    replyMessage: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
      lineHeight: 20,
    },
    replyAttachmentList: {
      marginTop: spacing.xs,
      gap: spacing.xs,
    },
    replyAttachment: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.l,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs,
    },
    replyAttachmentPreview: {
      width: 36,
      height: 36,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    replyAttachmentName: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.text,
    },
    sectionLabel: {
      marginBottom: spacing.xs,
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    attachHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.xs,
    },
    attachButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radius.max,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 2,
    },
    attachButtonDisabled: {
      opacity: 0.6,
    },
    attachButtonText: {
      fontFamily: fonts.bold,
      fontSize: 11,
      color: colors.primary,
    },
    attachmentList: {
      gap: spacing.xs,
      marginBottom: spacing.s,
    },
    attachmentRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.l,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 2,
    },
    attachmentPreview: {
      width: 34,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    attachmentName: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.text,
    },
    removeAttachmentButton: {
      width: 22,
      height: 22,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.surface,
    },
    uploadQueueWrap: {
      marginBottom: spacing.s,
      gap: spacing.xs,
    },
    uploadQueueTitle: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
    },
    queueItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: radius.l,
      backgroundColor: colors.surfaceAlt,
      paddingHorizontal: spacing.s,
      paddingVertical: spacing.xs + 2,
    },
    queuePreview: {
      width: 30,
      height: 30,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
    },
    queuePreviewFallback: {
      width: 30,
      height: 30,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    queueItemMeta: {
      flex: 1,
      gap: 2,
    },
    queueItemName: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.text,
    },
    queueItemStatus: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.muted,
    },
    queueProgressTrack: {
      marginTop: 4,
      height: 4,
      borderRadius: 999,
      backgroundColor: colors.borderLight,
      overflow: 'hidden',
    },
    queueProgressFill: {
      height: '100%',
      borderRadius: 999,
      backgroundColor: colors.primary,
    },
    queueItemActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    queueActionButton: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    helperText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.body,
      lineHeight: 20,
    },
    errorText: {
      marginTop: spacing.s,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.danger,
    },
    previewBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.86)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.m,
    },
    previewImage: {
      width: '100%',
      height: '78%',
      borderRadius: radius.l,
      backgroundColor: 'rgba(255,255,255,0.05)',
    },
    previewCloseButton: {
      position: 'absolute',
      top: spacing.xl,
      right: spacing.m,
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      zIndex: 3,
    },
    previewOpenButton: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: radius.max,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    previewOpenButtonText: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.primary,
    },
  });
