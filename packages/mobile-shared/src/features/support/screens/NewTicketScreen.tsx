import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../ui/AppIcon';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { getApiMessage } from '../../../lib/api/helpers';
import { userService } from '../../../lib/api/user';
import {
  ActionButton,
  ChoiceChip,
  FormField,
  Panel,
  SectionLabel,
  ServicePage,
  fonts,
  radius,
  spacing,
} from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';

type Priority = 'LOW' | 'MEDIUM' | 'HIGH';
const PRIORITY_LABEL: Record<Priority, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' };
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

const priorities: Priority[] = ['LOW', 'MEDIUM', 'HIGH'];
const MAX_ATTACHMENT_COUNT = 5;
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const ALLOWED_ATTACHMENT_MIME_TYPES = new Set(['application/pdf', 'text/plain']);

function isAllowedAttachmentType(mimeType?: string | null) {
  const normalized = String(mimeType ?? '')
    .trim()
    .toLowerCase();
  if (!normalized) return false;
  if (normalized.startsWith('image/')) return true;
  return ALLOWED_ATTACHMENT_MIME_TYPES.has(normalized);
}

function isImageAttachment(item: { name?: string; content_type?: string; url?: string | null }) {
  const mime = String(item.content_type ?? '')
    .trim()
    .toLowerCase();
  if (mime.startsWith('image/')) return true;
  const source = `${item.name ?? ''} ${item.url ?? ''}`.toLowerCase();
  return /\.(png|jpe?g|webp|gif|heic|bmp)(\?|$)/.test(source);
}

function isImageFile(mimeType?: string | null, fileName?: string | null) {
  const mime = String(mimeType ?? '')
    .trim()
    .toLowerCase();
  if (mime.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|gif|heic|bmp)$/i.test(String(fileName ?? '').trim());
}

export function NewTicketScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // A screen can open this with the subject and message already written, e.g. about a transaction.
  const [subject, setSubject] = useState(() => String(route.params?.subject ?? ''));
  const [message, setMessage] = useState(() => String(route.params?.message ?? ''));
  const [priority, setPriority] = useState<Priority>('MEDIUM');
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [formError, setFormError] = useState('');
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const queueRef = useRef<UploadQueueItem[]>([]);
  const processingQueueRef = useRef(false);
  const uploadControllersRef = useRef<Record<string, AbortController>>({});
  const canceledUploadsRef = useRef<Set<string>>(new Set());

  const createMutation = useMutation({
    mutationFn: async () =>
      userService.createSupportTicket({
        subject: subject.trim(),
        message: message.trim(),
        priority,
        attachments: attachments.map((item) => item.key),
      }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      const ticketId = data?.ticket?.ticket ?? data?.ticket?.id;
      if (ticketId) {
        navigation.replace('TicketDetailsScreen', { ticketId });
      } else {
        if (navigation.canGoBack()) navigation.goBack();
      }
    },
    onError: (error: any) => {
      const messageText =
        getApiMessage(error?.response?.message) ??
        getApiMessage(error?.response?.data?.message) ??
        error?.message ??
        'Failed to create ticket.';
      setFormError(messageText);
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
      setQueueState((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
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
          const data = await userService.uploadSupportTicketAttachment(next.file, {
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
          const messageText =
            getApiMessage(error?.response?.message) ??
            getApiMessage(error?.response?.data?.message) ??
            error?.message ??
            'Failed to upload attachment.';
          updateQueueItem(next.id, {
            status: 'failed',
            progress: 0,
            error: messageText,
          });
        } finally {
          delete uploadControllersRef.current[next.id];
        }
      }
    } finally {
      processingQueueRef.current = false;
    }
  }, [removeQueueItem, updateQueueItem]);

  const handleAddAttachment = async () => {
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

  const handleSubmit = () => {
    if (!subject.trim()) {
      setFormError('Subject is required.');
      return;
    }
    if (!message.trim()) {
      setFormError('Message is required.');
      return;
    }
    setFormError('');
    createMutation.mutate();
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

  const hasActiveUploads = uploadQueue.some((item) => item.status === 'queued' || item.status === 'uploading');
  const usedAttachmentSlots = attachments.length + uploadQueue.length;

  return (
    <ServicePage
      title="New ticket"
      onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      footer={
        <>
          {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
          <ActionButton
            label={hasActiveUploads ? 'Waiting for uploads…' : 'Send to support'}
            loading={createMutation.isPending}
            loadingLabel="Sending…"
            onPress={handleSubmit}
            disabled={hasActiveUploads}
          />
        </>
      }
    >
        <Text style={styles.lead}>Tell us what happened. Our team replies in your tickets, usually within a few hours.</Text>
        <FormField
          label="Subject"
          placeholder="e.g. Transfer hasn't arrived"
          value={subject}
          onChangeText={setSubject}
          maxLength={160}
        />
        <FormField
          label="Message"
          placeholder="Describe the issue, with dates and amounts if you have them"
          value={message}
          onChangeText={setMessage}
          maxLength={4000}
          autoCapitalize="sentences"
          autoCorrect
          multiline
          style={styles.messageInput}
          hint={`${message.length}/4000`}
        />

        <SectionLabel style={styles.firstLabel}>How urgent is it?</SectionLabel>
        <View style={styles.priorityRow}>
          {priorities.map((item) => (
            <ChoiceChip
              key={item}
              label={PRIORITY_LABEL[item]}
              selected={priority === item}
              onPress={() => setPriority(item)}
            />
          ))}
        </View>

        <Panel style={styles.attachPanel}>

          <View style={styles.attachHeader}>
            <Text style={styles.sectionLabel}>
              Attachments ({usedAttachmentSlots}/{MAX_ATTACHMENT_COUNT})
            </Text>
            <Pressable
              style={[styles.attachButton, usedAttachmentSlots >= MAX_ATTACHMENT_COUNT && styles.attachButtonDisabled]}
              onPress={handleAddAttachment}
              disabled={usedAttachmentSlots >= MAX_ATTACHMENT_COUNT}
            >
              <AppIcon ionicon="attach-outline" size={16} color={colors.primary} />
              <Text style={styles.attachButtonText}>Add File</Text>
            </Pressable>
          </View>

          {attachments.length > 0 ? (
            <View style={styles.attachmentList}>
              {attachments.map((item) => (
                <View key={item.key} style={styles.attachmentRow}>
                  {isImageAttachment(item) && item.url ? (
                    <Pressable onPress={() => setPreviewUri(item.url ?? null)}>
                      <Image source={{ uri: item.url }} style={styles.attachmentPreview} />
                    </Pressable>
                  ) : (
                    <AppIcon ionicon="document-text-outline" size={16} color={colors.primary} />
                  )}
                  <Text style={styles.attachmentName} numberOfLines={1}>
                    {item.name ?? item.key.split('/').pop() ?? 'Attachment'}
                  </Text>
                  <Pressable onPress={() => handleRemoveAttachment(item.key)} style={styles.removeAttachmentButton}>
                    <AppIcon ionicon="close" size={16} color={colors.danger} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.helperText}>Optional. You can attach image/pdf files up to 8MB each.</Text>
          )}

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
                          ? (item.error ?? 'Upload failed')
                          : 'Waiting in queue'}
                    </Text>
                    {item.status === 'uploading' ? (
                      <View style={styles.queueProgressTrack}>
                        <View style={[styles.queueProgressFill, { width: `${item.progress}%` }]} />
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.queueItemActions}>
                    {item.status === 'failed' ? (
                      <Pressable onPress={() => handleRetryQueuedAttachment(item.id)} style={styles.queueActionButton}>
                        <AppIcon ionicon="refresh-outline" size={14} color={colors.primary} />
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() =>
                        item.status === 'uploading' ? cancelQueueItem(item.id) : removeQueueItem(item.id)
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
        </Panel>

      <Modal visible={Boolean(previewUri)} transparent animationType="fade" onRequestClose={() => setPreviewUri(null)}>
        <View style={styles.previewBackdrop}>
          <Pressable style={styles.previewCloseButton} onPress={() => setPreviewUri(null)}>
            <AppIcon ionicon="close" size={22} color={colors.text} />
          </Pressable>
          {previewUri ? <Image source={{ uri: previewUri }} style={styles.previewImage} resizeMode="contain" /> : null}
        </View>
      </Modal>
    </ServicePage>
  );
}

const createStyles = (colors: typeof import('../../../ui/theme').lightColors) =>
  StyleSheet.create({
    lead: {
      marginTop: spacing.s,
      marginBottom: spacing.l,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.body,
    },
    messageInput: {
      minHeight: 132,
      paddingTop: spacing.s + 4,
      textAlignVertical: 'top',
    },
    firstLabel: {
      marginTop: spacing.s,
    },
    attachPanel: {
      marginTop: spacing.l,
    },
    sectionLabel: {
      fontFamily: fonts.bold,
      fontSize: 12,
      color: colors.text,
      marginBottom: spacing.xs,
    },
    priorityRow: {
      flexDirection: 'row',
      gap: spacing.s,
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
      marginTop: spacing.xs,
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
    helperText: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.muted,
    },
    uploadQueueWrap: {
      marginTop: spacing.s,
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
    errorText: {
      marginBottom: spacing.s,
      textAlign: 'center',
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
  });
